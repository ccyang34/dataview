#!/usr/bin/env node
/**
 * 棕榈油外资席位（摩根大通 / 高盛）持仓与价格关系研究 —— 数据更新与复算脚本
 *
 * 数据源：
 *   - 日线行情：新浪期货 InnerFuturesNewService.getDailyKLine（P 全部月份合约，用于识别主力）
 *   - 席位持仓：新浪财经同步的大商所前 20 名会员持仓页 vFutures_Positions_cjcc.php
 *     （只抓 P 的 01 / 05 / 09 三个交割月，解析摩根大通、高盛（乾坤）、瑞银、中粮的多单/空单及前 20 合计）
 *
 * 维护的原始数据（基线 + 每交易日增量追加）：
 *   - src/data/palm-seat/daily.csv  contract,date,open,high,low,close,volume,hold
 *   - src/data/palm-seat/pos.csv    contract,date,flag,jpm_l,jpm_s,gs_l,gs_s,ubs_l,ubs_s,cofco_l,cofco_s,tl,ts
 *
 * 输出：
 *   - src/data/palm-foreign-seat-research.json（报告页 / 首页卡片 / 研究报告中心 / 研究数据库共用）
 *
 * 统计口径：
 *   - 席位识别：名称去掉「（代客）」后前缀匹配。摩根大通包含曾用名「摩根大通期货」，
 *     高盛包含曾用名「乾坤期货」（2026-04-15 起页面显示为「高盛期货」）。
 *   - 每个交易日把各 01/05/09 合约上的席位多/空单加总；当日不在前 20 名的合约按 0 计入。
 *   - 净空 = 空单 − 多单（正数 = 净空，负数 = 净多）。
 *   - 主力连续价：当日成交量最大合约的收盘价；日收益用同一合约前一个交易日的收盘价。
 *   - d1 / d5 / d20：净空的 1 / 5 / 20 个交易日变化（正 = 加空 / 减多）。
 *   - 同期 20 日涨跌 p20、未来 20 日涨跌 f20，均为对数收益累乘回普通收益。
 *   - 五分组：按 d20 从小到大等分成 5 组（第 1 组 = 减空最多，第 5 组 = 加空最多）。
 *   - 水位 lvl：净空规模在过去 250 个有效交易日（至少 60 个）中的分位。
 *
 * 由 .github/workflows/palm-foreign-seat-research-update.yml 定时/手动调用。
 * 本地调试：node scripts/update-palm-foreign-seat-research.mjs --no-fetch  （只用已有原始数据复算）
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "src", "data", "palm-seat");
const DAILY_CSV = path.join(DATA_DIR, "daily.csv");
const POS_CSV = path.join(DATA_DIR, "pos.csv");
const OUT_FILE = path.join(ROOT, "src", "data", "palm-foreign-seat-research.json");
const NO_FETCH = process.argv.includes("--no-fetch");

const WINDOW_START = "2021-12-01";
const SEAT_MONTHS = new Set(["01", "05", "09"]);
const MEMBERS = {
  jpm: { name: "摩根大通", aliases: ["摩根大通", "摩根大通期货"] },
  gs: { name: "高盛", aliases: ["乾坤期货", "高盛期货"] },
  ubs: { name: "瑞银", aliases: ["瑞银期货"] },
  cofco: { name: "中粮", aliases: ["中粮期货"] },
};
const MEMBER_KEYS = Object.keys(MEMBERS);

const round = (v, n = 2) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** n) / 10 ** n);
const numOrNull = (s) => (s === "" || s == null ? null : Number(s));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const stdev = (a) => {
  if (a.length < 2) return null;
  const mu = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - mu) ** 2, 0) / (a.length - 1));
};
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const fmtWan = (v, digits = 2) => (v == null ? null : round(v / 10000, digits));

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Pearson 相关：只取双方都非空的样本 */
function pearson(xs, ys) {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  const len = Math.min(xs.length, ys.length);
  for (let i = 0; i < len; i++) {
    const x = xs[i], y = ys[i];
    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    n++;
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
  }
  if (n < 3) return { corr: null, n };
  const cov = sxy - (sx * sy) / n;
  const vx = sxx - (sx * sx) / n;
  const vy = syy - (sy * sy) / n;
  return { corr: vx > 0 && vy > 0 ? cov / Math.sqrt(vx * vy) : null, n };
}

/** Spearman 秩相关（只用双方都非空的样本；用于偏离度这种非线性/厚尾关系） */
function spearman(xs, ys) {
  const p = [];
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    const x = xs[i], y = ys[i];
    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    p.push([x, y]);
  }
  if (p.length < 5) return null;
  const ranks = (idx) => {
    const sorted = [...p].map((row, i) => [row[idx], i]).sort((a, b) => a[0] - b[0]);
    const r = new Array(p.length);
    for (let a = 0; a < sorted.length; ) {
      let b = a;
      while (b + 1 < sorted.length && sorted[b + 1][0] === sorted[a][0]) b++;
      const avg = (a + b) / 2;
      for (let k = a; k <= b; k++) r[sorted[k][1]] = avg;
      a = b + 1;
    }
    return r;
  };
  const rx = ranks(0), ry = ranks(1);
  const mx = mean(rx), my = mean(ry);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < rx.length; i++) {
    sxy += (rx[i] - mx) * (ry[i] - my);
    sxx += (rx[i] - mx) ** 2;
    syy += (ry[i] - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

/* ============================ CSV 读写 ============================ */
function parseCsv(text) {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim() !== "");
  const header = lines[0].split(",");
  return {
    header,
    rows: lines.slice(1).map((raw) => {
      const cells = raw.split(",");
      const o = { __raw: raw };
      header.forEach((h, i) => (o[h] = cells[i] ?? ""));
      return o;
    }),
  };
}

function loadData() {
  const dailyCsv = parseCsv(fs.readFileSync(DAILY_CSV, "utf-8"));
  const posCsv = parseCsv(fs.readFileSync(POS_CSV, "utf-8"));
  return {
    dailyHeader: dailyCsv.header,
    dailyRows: dailyCsv.rows.map((r) => ({
      contract: r.contract,
      date: r.date,
      open: numOrNull(r.open),
      high: numOrNull(r.high),
      low: numOrNull(r.low),
      close: numOrNull(r.close),
      volume: numOrNull(r.volume),
      hold: numOrNull(r.hold),
      __raw: r.__raw,
    })),
    posHeader: posCsv.header,
    posRows: posCsv.rows.map((r) => ({
      contract: r.contract,
      date: r.date,
      flag: r.flag,
      jpm_l: numOrNull(r.jpm_l),
      jpm_s: numOrNull(r.jpm_s),
      gs_l: numOrNull(r.gs_l),
      gs_s: numOrNull(r.gs_s),
      ubs_l: numOrNull(r.ubs_l),
      ubs_s: numOrNull(r.ubs_s),
      cofco_l: numOrNull(r.cofco_l),
      cofco_s: numOrNull(r.cofco_s),
      tl: numOrNull(r.tl),
      ts: numOrNull(r.ts),
      __raw: r.__raw,
    })),
  };
}

const fmtInt = (v) => (v == null || !Number.isFinite(v) ? "" : String(Math.round(v)));
const fmtPrice = (v) => (v == null || !Number.isFinite(v) ? "" : String(round(v, 2)));

function writeRaw(daily, pos) {
  const dailyLines = [...daily.rows]
    .sort((a, b) => (a.date === b.date ? (a.contract < b.contract ? -1 : 1) : a.date < b.date ? -1 : 1))
    .map(
      (r) =>
        r.__raw ??
        [r.contract, r.date, fmtPrice(r.open), fmtPrice(r.high), fmtPrice(r.low), fmtPrice(r.close), fmtInt(r.volume), fmtInt(r.hold)].join(",")
    );
  fs.writeFileSync(DAILY_CSV, [daily.header.join(","), ...dailyLines].join("\n") + "\n");

  const posLines = [...pos.rows]
    .sort((a, b) => (a.date === b.date ? (a.contract < b.contract ? -1 : 1) : a.date < b.date ? -1 : 1))
    .map(
      (r) =>
        r.__raw ??
        [
          r.contract,
          r.date,
          r.flag,
          ...[...MEMBER_KEYS.flatMap((k) => [r[`${k}_l`], r[`${k}_s`]])].map(fmtInt),
          fmtInt(r.tl),
          fmtInt(r.ts),
        ].join(",")
    );
  fs.writeFileSync(POS_CSV, [pos.header.join(","), ...posLines].join("\n") + "\n");
}

/* ============================ 网络抓取 ============================ */
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function contractUniverse() {
  const out = [];
  const nowYear = new Date().getFullYear() + 2;
  for (let y = 22; y <= nowYear - 2000; y++) {
    for (let m = 1; m <= 12; m++) out.push(`P${y}${String(m).padStart(2, "0")}`);
  }
  return out;
}

async function fetchDailyKline(sym) {
  const url = `https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_${sym}=/InnerFuturesNewService.getDailyKLine?symbol=${sym}&_=${Date.now()}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Referer: "https://finance.sina.com.cn/", Accept: "*/*" },
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  const m = text.match(/=\s*\((\[[\s\S]*?\])\)/);
  if (!m) return []; // 尚未上市的远月合约：新浪返回空内容，不算失败
  const arr = JSON.parse(m[1]);
  return arr
    .map((it) => ({
      date: String(it.d),
      open: parseFloat(it.o),
      high: parseFloat(it.h),
      low: parseFloat(it.l),
      close: parseFloat(it.c),
      volume: parseFloat(it.v),
      hold: parseFloat(it.p),
    }))
    .filter((x) => x.date && Number.isFinite(x.close));
}

function decodeHtml(s) {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const normName = (s) => String(s).replace(/（代客）|\(代客\)/g, "").replace(/\s+/g, "").trim();

function matchMember(name) {
  const nm = normName(name);
  for (const [key, cfg] of Object.entries(MEMBERS)) {
    if (cfg.aliases.some((a) => nm.startsWith(a))) return key;
  }
  return null;
}

function parseSeatHtml(text) {
  const tables = [...text.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map((m) => m[1]);
  const parseTable = (html) => {
    const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((rm) =>
      [...rm[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cm) => decodeHtml(cm[1]))
    );
    return rows.filter((r) => r.length >= 3);
  };
  const parsed = tables.map(parseTable);
  const findTable = (key) => parsed.find((rows) => rows.length && rows[0].some((c) => c.includes(key)));
  const longTab = findTable("多单持仓");
  const shortTab = findTable("空单持仓");
  if (!longTab || !shortTab) return { empty: true };

  const oneSide = (tab) => {
    const named = Object.fromEntries(MEMBER_KEYS.map((k) => [k, 0]));
    let sum = 0, cnt = 0;
    for (const r of tab.slice(1)) {
      if (!/^\d+$/.test(String(r[0]).trim())) continue;
      const v = parseFloat(String(r[2]).replace(/,/g, ""));
      if (!Number.isFinite(v)) continue;
      sum += v;
      cnt++;
      const k = matchMember(r[1]);
      if (k) named[k] += v;
    }
    return { named, total: cnt ? sum : null };
  };
  const l = oneSide(longTab);
  const s = oneSide(shortTab);
  if (l.total == null && s.total == null) return { empty: true };
  const out = { empty: false, tl: l.total, ts: s.total };
  for (const k of MEMBER_KEYS) {
    out[`${k}_l`] = round(l.named[k], 2);
    out[`${k}_s`] = round(s.named[k], 2);
  }
  return out;
}

async function fetchSeat(contract, isoDate) {
  const url = `https://vip.stock.finance.sina.com.cn/q/view/vFutures_Positions_cjcc.php?t_breed=${contract}&t_date=${isoDate}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Referer: "https://vip.stock.finance.sina.com.cn/" },
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  const text = new TextDecoder("gbk").decode(buf);
  return parseSeatHtml(text);
}

async function pool(items, limit, worker) {
  const out = new Array(items.length);
  let idx = 0;
  const run = async () => {
    while (idx < items.length) {
      const i = idx++;
      out[i] = await worker(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

async function updateFromNetwork(daily, pos) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const universe = contractUniverse();
  const dailyExisting = new Map(daily.rows.map((r) => [`${r.contract}|${r.date}`, r]));
  console.log(`[fetch] 新浪日线 ${universe.length} 个合约...`);
  let dailyAdded = 0, dailyFailed = 0;
  const fetched = await pool(universe, 6, async (sym) => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return { sym, bars: await fetchDailyKline(sym) };
      } catch (e) {
        if (attempt === 2) {
          console.warn(`  ${sym} 日线失败: ${e.message}`);
          return { sym, bars: null };
        }
        await sleep(500);
      }
    }
  });
  for (const { sym, bars } of fetched) {
    if (!bars) {
      dailyFailed++;
      continue;
    }
    for (const b of bars) {
      if (b.date < WINDOW_START || b.date > todayIso) continue;
      const key = `${sym}|${b.date}`;
      if (dailyExisting.has(key)) continue;
      const row = {
        contract: sym,
        date: b.date,
        open: Number.isFinite(b.open) ? b.open : null,
        high: Number.isFinite(b.high) ? b.high : null,
        low: Number.isFinite(b.low) ? b.low : null,
        close: b.close,
        volume: Number.isFinite(b.volume) ? b.volume : null,
        hold: Number.isFinite(b.hold) ? b.hold : null,
        __raw: null,
      };
      daily.rows.push(row);
      dailyExisting.set(key, row);
      dailyAdded++;
    }
  }
  console.log(`[fetch] 日线新增 ${dailyAdded} 行（失败合约 ${dailyFailed}）`);

  // 待抓席位：01/05/09 合约、窗口内、当日成交量>0，且 (合约, 日期) 尚无记录
  const posKeys = new Set(pos.rows.map((r) => `${r.contract}|${r.date}`));
  const tasks = [];
  for (const r of daily.rows) {
    if (!SEAT_MONTHS.has(r.contract.slice(3, 5))) continue;
    if (r.date < WINDOW_START || r.date > todayIso) continue;
    if (!(r.volume > 0)) continue;
    const key = `${r.contract}|${r.date}`;
    if (posKeys.has(key)) continue;
    tasks.push({ contract: r.contract, date: r.date, key });
  }
  tasks.sort((a, b) => (a.date === b.date ? (a.contract < b.contract ? -1 : 1) : a.date < b.date ? -1 : 1));
  console.log(`[fetch] 席位持仓待抓 ${tasks.length} 个 合约-交易日`);
  let posAdded = 0, posFailed = 0;
  if (tasks.length) {
    const results = await pool(tasks, 4, async (t) => {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const r = await fetchSeat(t.contract, t.date);
          return { ...t, ...r };
        } catch (e) {
          if (attempt === 3) {
            console.warn(`  ${t.contract} ${t.date} 席位抓取失败: ${e.message}`);
            return { ...t, failed: true };
          }
          await sleep(700 * attempt + Math.random() * 400);
        }
      }
    });
    for (const r of results) {
      if (r.failed) {
        posFailed++;
        continue;
      }
      if (r.empty) {
        pos.rows.push({ contract: r.contract, date: r.date, flag: "empty", __raw: null });
      } else {
        const row = { contract: r.contract, date: r.date, flag: "ok", tl: r.tl, ts: r.ts, __raw: null };
        for (const k of MEMBER_KEYS) {
          row[`${k}_l`] = r[`${k}_l`];
          row[`${k}_s`] = r[`${k}_s`];
        }
        pos.rows.push(row);
      }
      posAdded++;
    }
  }
  console.log(`[fetch] 席位持仓新增 ${posAdded} 行（失败 ${posFailed}）`);
  return { dailyAdded, posAdded, dailyFailed, posFailed };
}

/* ============================ 复算 ============================ */
const addDays = (iso, n) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
function blanks(n) {
  return new Array(n).fill(null);
}

function buildAnalytics(daily, pos) {
  const okPos = pos.rows.filter((r) => r.flag === "ok" && r.date >= WINDOW_START);

  /* ---- 交易日与主力连续价（同期收益用同一合约计算，避免换月跳空） ---- */
  const byDateDaily = new Map();
  for (const r of daily.rows) {
    if (r.date < WINDOW_START) continue;
    if (!(r.volume > 0) || r.close == null) continue;
    if (!byDateDaily.has(r.date)) byDateDaily.set(r.date, []);
    byDateDaily.get(r.date).push(r);
  }
  const allDates = [...byDateDaily.keys()].sort();
  const priceByContractDate = new Map();
  for (const r of daily.rows) {
    if (r.close == null) continue;
    priceByContractDate.set(`${r.contract}|${r.date}`, r.close);
  }
  const main = allDates.map((d) => {
    const rows = byDateDaily.get(d);
    let best = rows[0];
    for (const r of rows) if (r.volume > best.volume) best = r;
    return { date: d, contract: best.contract, close: best.close, oi: best.hold ?? null };
  });
  const ret1 = main.map((m, i) => {
    if (i === 0) return null;
    const prev = priceByContractDate.get(`${m.contract}|${allDates[i - 1]}`);
    return prev != null && prev > 0 ? m.close / prev - 1 : null;
  });
  const logr = ret1.map((r) => (r == null ? null : Math.log1p(r)));
  const rollProd = (start, end) => {
    if (start < 0 || end >= logr.length) return null;
    let s = 0;
    for (let k = start; k <= end; k++) {
      if (logr[k] == null) return null;
      s += logr[k];
    }
    return Math.exp(s) - 1;
  };
  const N = main.length;
  const p5 = blanks(N), p20 = blanks(N), f5 = blanks(N), f20 = blanks(N);
  for (let i = 0; i < N; i++) {
    p5[i] = rollProd(i - 4, i);
    p20[i] = rollProd(i - 19, i);
    f5[i] = rollProd(i + 1, i + 5);
    f20[i] = rollProd(i + 1, i + 20);
  }

  /* ---- 持仓按日加总 ---- */
  const aggByDate = new Map();
  for (const r of okPos) {
    if (!aggByDate.has(r.date)) {
      const a = { tl: 0, ts: 0, n: 0 };
      for (const k of MEMBER_KEYS) {
        a[`${k}_l`] = 0;
        a[`${k}_s`] = 0;
      }
      aggByDate.set(r.date, a);
    }
    const a = aggByDate.get(r.date);
    a.tl += r.tl ?? 0;
    a.ts += r.ts ?? 0;
    a.n += 1;
    for (const k of MEMBER_KEYS) {
      a[`${k}_l`] += r[`${k}_l`] ?? 0;
      a[`${k}_s`] += r[`${k}_s`] ?? 0;
    }
  }

  /* ---- 合并（行情 ∩ 席位） ---- */
  const rows = [];
  const mainIdxByDate = new Map(main.map((m, i) => [m.date, i]));
  for (const [d, a] of [...aggByDate.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    const mi = mainIdxByDate.get(d);
    if (mi == null) continue;
    const row = {
      date: d,
      main: main[mi].contract,
      close: main[mi].close,
      oi: main[mi].oi,
      ret1: ret1[mi],
      p5: p5[mi],
      p20: p20[mi],
      f5: f5[mi],
      f20: f20[mi],
      tl: a.tl,
      ts: a.ts,
      n: a.n,
    };
    for (const k of MEMBER_KEYS) {
      row[`${k}_l`] = a[`${k}_l`];
      row[`${k}_s`] = a[`${k}_s`];
      row[`${k}_net`] = a[`${k}_s`] - a[`${k}_l`]; // 正 = 净空
      row[`${k}_share_s`] = a.ts > 0 ? round((a[`${k}_s`] / a.ts) * 100, 3) : null;
      row[`${k}_share_l`] = a.tl > 0 ? round((a[`${k}_l`] / a.tl) * 100, 3) : null;
    }
    rows.push(row);
  }
  const m = rows.length;
  const dates = rows.map((r) => r.date);

  // 变化 d1/d5/d20（净空 = 空单 − 多单）
  for (const k of MEMBER_KEYS) {
    for (const h of [1, 5, 20]) {
      rows.forEach((r, i) => {
        r[`${k}_d${h}`] = i >= h ? r[`${k}_net`] - rows[i - h][`${k}_net`] : null;
      });
    }
  }
  // 单边空单（剔除多单）的变化 sd1/sd5/sd20：仅用于「只算空单」口径的补充对照
  for (const k of MEMBER_KEYS) {
    for (const h of [1, 5, 20]) {
      rows.forEach((r, i) => {
        r[`${k}_sd${h}`] = i >= h ? r[`${k}_s`] - rows[i - h][`${k}_s`] : null;
      });
    }
  }

  /* ---- 相关性 ---- */
  const col = (key) => rows.map((r) => r[key]);
  const pctVal = (v, d = 2) => (v == null ? null : round(v * 100, d));
  const correlations = {};
  for (const k of ["jpm", "gs", "cofco"]) {
    const c = (a, b) => pearson(col(a), col(b));
    const leadLag = [];
    for (let lag = -5; lag <= 5; lag++) {
      const shifted = rows.map((_, i) => (i + lag >= 0 && i + lag < m ? rows[i + lag].ret1 : null));
      const r = pearson(col(`${k}_d20`), shifted);
      leadLag.push({ lag, corr: round(r.corr, 3), n: r.n });
    }
    correlations[k] = {
      levelPrice: round(c(`${k}_net`, "close").corr, 3),
      levelP20: round(c(`${k}_net`, "p20").corr, 3),
      levelF20: round(c(`${k}_net`, "f20").corr, 3),
      d1Ret1: round(c(`${k}_d1`, "ret1").corr, 3),
      d5P5: round(c(`${k}_d5`, "p5").corr, 3),
      d5F5: round(c(`${k}_d5`, "f5").corr, 3),
      d20P20: round(c(`${k}_d20`, "p20").corr, 3),
      d20F20: round(c(`${k}_d20`, "f20").corr, 3),
      n: { d20P20: c(`${k}_d20`, "p20").n, d20F20: c(`${k}_d20`, "f20").n },
      // 补充口径：只看单边空单（不扣多单）——变化与水平分别与价格配对
      short: {
        levelP20: round(c(`${k}_s`, "p20").corr, 3),
        levelF20: round(c(`${k}_s`, "f20").corr, 3),
        d5P5: round(c(`${k}_sd5`, "p5").corr, 3),
        d20P20: round(c(`${k}_sd20`, "p20").corr, 3),
        d20F20: round(c(`${k}_sd20`, "f20").corr, 3),
        n: { d5P5: c(`${k}_sd5`, "p5").n, d20P20: c(`${k}_sd20`, "p20").n },
      },
      leadLag,
    };
  }

  /* ---- 滚动 250 日相关：d20（净空变化） vs 同期 p20 ---- */
  const rollCorr = (k) => {
    const out = blanks(m);
    for (let i = 0; i < m; i++) {
      const xs = [], ys = [];
      for (let j = Math.max(0, i - 249); j <= i; j++) {
        const x = rows[j][`${k}_d20`], y = rows[j].p20;
        if (x == null || y == null) continue;
        xs.push(x); ys.push(y);
      }
      if (xs.length >= 150) out[i] = round(pearson(xs, ys).corr, 3);
    }
    return out;
  };
  const rolling = { dates, jpm: rollCorr("jpm"), gs: rollCorr("gs"), cofco: rollCorr("cofco") };

  /* ---- 分年度相关 ---- */
  const years = [...new Set(dates.map((d) => d.slice(0, 4)))].sort();
  const yearly = years.map((y) => {
    const idx = rows.map((r, i) => (r.date.slice(0, 4) === y ? i : -1)).filter((i) => i >= 0);
    const out = { year: y };
    for (const k of ["jpm", "gs", "cofco"]) {
      const rp = pearson(idx.map((i) => rows[i][`${k}_d20`]), idx.map((i) => rows[i].p20));
      const rf = pearson(idx.map((i) => rows[i][`${k}_d20`]), idx.map((i) => rows[i].f20));
      out[k] = { p20: round(rp.corr, 3), f20: round(rf.corr, 3), n: rp.n };
    }
    return out;
  });

  /* ---- 五分组（按 d20 从小到大：第 1 组 = 减空最多，第 5 组 = 加空最多） ---- */
  const groupDefs = [
    "第 1 组（减空/加多最多）",
    "第 2 组",
    "第 3 组",
    "第 4 组",
    "第 5 组（加空/减多最多）",
  ];
  const groups = {};
  for (const k of ["jpm", "gs", "cofco"]) {
    const valid = rows.filter((r) => r[`${k}_d20`] != null && r.p20 != null && r.f20 != null);
    const sorted = valid.map((r) => r[`${k}_d20`]).sort((a, b) => a - b);
    const cuts = [0.2, 0.4, 0.6, 0.8].map((q) => quantile(sorted, q));
    const buckets = Array.from({ length: 5 }, () => ({ n: 0, past: [], future: [], d20: [] }));
    for (const r of valid) {
      let g = 4;
      for (let b = 0; b < 4; b++) {
        if (r[`${k}_d20`] <= cuts[b]) {
          g = b;
          break;
        }
      }
      const bk = buckets[g];
      bk.n++;
      bk.past.push(r.p20);
      bk.future.push(r.f20);
      bk.d20.push(r[`${k}_d20`]);
    }
    groups[k] = buckets.map((b, i) => ({
      key: i + 1,
      label: groupDefs[i],
      n: b.n,
      past20: pctVal(mean(b.past), 2),
      future20: pctVal(mean(b.future), 2),
      winRate: b.future.length ? round((b.future.filter((v) => v > 0).length / b.future.length) * 100, 1) : null,
      avgD20Wan: fmtWan(mean(b.d20), 2),
      cutUpper: i < 4 ? round(fmtWan(cuts[i], 2), 2) : null,
    }));
  }

  /* ================= 偏离度（z-score）与未来趋势 =================
   * 未来 20 日绝对涨跌 |f20| 与趋势效率 ER20 = |Σlog(1+ret1)| / Σ|log(1+ret1)|
   * 都按主力连续日线日历（main）向前取 t+1..t+h；t 为席位面板交易日。
   * z：过去 250 个席位交易日滚动标准化（至少 60 个有效值）；
   * 同步残差 z：过去 250 日净空对主力收盘价 OLS 回归的残差再标准化（至少 120 个点）。
   * 分档：|z| <0.5 / 0.5–1 / 1–1.5 / 1.5–2 / ≥2；符号分档见 signed。
   * 稳健性：20 日块自助法（2000 次）与 20 个 20 日步长子样本。
   */
  const DEV_HORIZONS = [5, 10, 20, 40];
  const fwdByH = {};
  for (const h of DEV_HORIZONS) {
    const arr = blanks(m);
    for (let i = 0; i < m; i++) {
      const mi = mainIdxByDate.get(rows[i].date);
      if (mi == null || mi + h >= N) continue;
      let s = 0, sa = 0, ok = true;
      for (let k = mi + 1; k <= mi + h; k++) {
        if (logr[k] == null) { ok = false; break; }
        s += logr[k];
        sa += Math.abs(logr[k]);
      }
      if (!ok) continue;
      let norm = null;
      if (h === 20) {
        const pre = [];
        for (let k = Math.max(0, mi - 19); k <= mi; k++) if (logr[k] != null) pre.push(logr[k]);
        if (pre.length >= 15) {
          const sd = stdev(pre);
          if (sd && sd > 0) norm = Math.abs(s) / (sd * Math.sqrt(20));
        }
      }
      arr[i] = { f: Math.expm1(s) * 100, abs: Math.abs(Math.expm1(s)) * 100, er: sa > 0 ? Math.abs(s) / sa : null, norm };
    }
    fwdByH[h] = arr;
  }

  const rollingZDev = (arr, win = 250, min = 60) => {
    const out = blanks(m);
    for (let i = min - 1; i < m; i++) {
      const w = [];
      for (let j = Math.max(0, i - win + 1); j <= i; j++) {
        const v = arr[j];
        if (v != null && Number.isFinite(v)) w.push(v);
      }
      if (w.length < min || arr[i] == null) continue;
      const sd = stdev(w);
      if (sd && sd > 0) out[i] = (arr[i] - mean(w)) / sd;
    }
    return out;
  };
  const residZDev = (netArr) => {
    const out = blanks(m);
    for (let i = 249; i < m; i++) {
      const xs = [], ys = [];
      for (let j = i - 249; j <= i; j++) {
        if (netArr[j] == null || rows[j].close == null) continue;
        xs.push(rows[j].close);
        ys.push(netArr[j]);
      }
      if (xs.length < 120 || netArr[i] == null) continue;
      const mx = mean(xs), my = mean(ys);
      let sxx = 0, sxy = 0;
      for (let q = 0; q < xs.length; q++) {
        sxx += (xs[q] - mx) ** 2;
        sxy += (xs[q] - mx) * (ys[q] - my);
      }
      if (sxx <= 0) continue;
      const beta = sxy / sxx, alpha = my - beta * mx;
      const res = xs.map((x, q) => ys[q] - (alpha + beta * x));
      const sd = stdev(res);
      if (sd && sd > 0) out[i] = (netArr[i] - (alpha + beta * rows[i].close)) / sd;
    }
    return out;
  };

  const devTierDefs = [
    { key: "calm", label: "常态 |z|<0.5", lo: 0, hi: 0.5 },
    { key: "mild", label: "0.5–1σ", lo: 0.5, hi: 1 },
    { key: "elev", label: "1–1.5σ", lo: 1, hi: 1.5 },
    { key: "high", label: "1.5–2σ", lo: 1.5, hi: 2 },
    { key: "ext", label: "极端 ≥2σ", lo: 2, hi: Infinity },
  ];
  const devSignedDefs = [
    { key: "le-2", label: "z ≤ −2", test: (z) => z <= -2 },
    { key: "-2~-1", label: "−2 ~ −1", test: (z) => z > -2 && z <= -1 },
    { key: "-1~1", label: "−1 ~ +1", test: (z) => z > -1 && z < 1 },
    { key: "1~2", label: "1 ~ 2", test: (z) => z >= 1 && z < 2 },
    { key: "ge2", label: "z ≥ +2", test: (z) => z >= 2 },
  ];
  const hStatDev = (idxs, h) => {
    const ok = idxs.filter((i) => fwdByH[h][i] != null);
    if (!ok.length) return { n: 0, avgF: null, absF: null, er: null, winRate: null };
    const f = ok.map((i) => fwdByH[h][i].f);
    const a = ok.map((i) => fwdByH[h][i].abs);
    const e = ok.map((i) => fwdByH[h][i].er);
    return {
      n: ok.length,
      avgF: round(mean(f), 2),
      absF: round(mean(a), 2),
      er: round(mean(e), 3),
      winRate: round((f.filter((v) => v > 0).length / f.length) * 100, 1),
    };
  };
  const tierStatDev = (idxs) => {
    const ok = idxs.filter((i) => fwdByH[20][i] != null);
    if (!ok.length) return { n: 0, avgF20: null, absF20: null, medAbsF20: null, er20: null, normAbs20: null, big2Pct: null, winRate: null };
    const f = ok.map((i) => fwdByH[20][i].f);
    const a = ok.map((i) => fwdByH[20][i].abs);
    const e = ok.map((i) => fwdByH[20][i].er);
    const nr = ok.map((i) => fwdByH[20][i].norm).filter((v) => v != null);
    return {
      n: ok.length,
      avgF20: round(mean(f), 2),
      absF20: round(mean(a), 2),
      medAbsF20: round(median(a), 2),
      er20: round(mean(e), 3),
      normAbs20: nr.length ? round(mean(nr), 2) : null,
      big2Pct: round((a.filter((v) => v >= 2).length / a.length) * 100, 1),
      winRate: round((f.filter((v) => v > 0).length / f.length) * 100, 1),
    };
  };
  const devIdx = (z, pred) => {
    const out = [];
    for (let i = 0; i < m; i++) if (z[i] != null && pred(z[i])) out.push(i);
    return out;
  };
  const devEpisodes = (z, thr) => {
    let days = 0, episodes = 0, inEp = false;
    for (let i = 0; i < m; i++) {
      const hit = z[i] != null && Math.abs(z[i]) >= thr;
      if (hit) {
        days++;
        if (!inEp) {
          episodes++;
          inEp = true;
        }
      } else if (z[i] != null) inEp = false;
    }
    return { days, episodes };
  };
  const lcgDev = (seed) => {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };
  const bootDiffDev = (z, metricKey, digits) => {
    const block = 20, B = 2000, nBlocks = Math.ceil(m / block);
    const val = (i) => {
      const rec = fwdByH[20][i];
      if (!rec) return null;
      return metricKey === "abs" ? rec.abs : rec.er;
    };
    const hiVals = [], loVals = [];
    for (let i = 0; i < m; i++) {
      const y = val(i);
      if (y == null || z[i] == null) continue;
      if (Math.abs(z[i]) >= 2) hiVals.push(y);
      if (Math.abs(z[i]) < 0.5) loVals.push(y);
    }
    const diff = hiVals.length && loVals.length ? round(mean(hiVals) - mean(loVals), digits) : null;
    const rnd = lcgDev(20261216);
    const boots = [];
    for (let b = 0; b < B; b++) {
      let sh = 0, nh = 0, sl = 0, nl = 0;
      for (let k = 0; k < nBlocks; k++) {
        const blk = Math.floor(rnd() * nBlocks);
        const start = blk * block, end = Math.min(m, start + block);
        for (let i = start; i < end; i++) {
          const y = val(i);
          if (y == null || z[i] == null) continue;
          if (Math.abs(z[i]) >= 2) { sh += y; nh++; }
          if (Math.abs(z[i]) < 0.5) { sl += y; nl++; }
        }
      }
      if (nh > 0 && nl > 0) boots.push(sh / nh - sl / nl);
    }
    boots.sort((a, b) => a - b);
    const q = (p) => boots[Math.min(boots.length - 1, Math.max(0, Math.floor((boots.length - 1) * p)))];
    return { diff, ciLow: round(q(0.025), digits), ciHigh: round(q(0.975), digits), nExtreme: hiVals.length, nCalm: loVals.length };
  };
  const offsetCheckDev = (z) => {
    let usable = 0, absHigher = 0, erHigher = 0;
    for (let off = 0; off < 20; off++) {
      const hi = [], lo = [];
      for (let i = off; i < m; i += 20) {
        const rec = fwdByH[20][i];
        if (!rec || z[i] == null) continue;
        if (Math.abs(z[i]) >= 2) hi.push(rec);
        if (Math.abs(z[i]) < 0.5) lo.push(rec);
      }
      if (hi.length >= 3 && lo.length >= 3) {
        usable++;
        if (mean(hi.map((x) => x.abs)) > mean(lo.map((x) => x.abs))) absHigher++;
        if (mean(hi.map((x) => x.er)) > mean(lo.map((x) => x.er))) erHigher++;
      }
    }
    return { usable, absHigher, erHigher };
  };

  const devNet = {
    jpm: rows.map((r) => r.jpm_net),
    gs: rows.map((r) => r.gs_net),
    comb: rows.map((r) => r.jpm_net + r.gs_net),
  };
  const devD20 = {
    jpm: rows.map((r) => r.jpm_d20),
    gs: rows.map((r) => r.gs_d20),
    comb: rows.map((r) => (r.jpm_d20 == null || r.gs_d20 == null ? null : r.jpm_d20 + r.gs_d20)),
  };
  const devD5 = {
    jpm: rows.map((r) => r.jpm_d5),
    gs: rows.map((r) => r.gs_d5),
    comb: rows.map((r) => (r.jpm_d5 == null || r.gs_d5 == null ? null : r.jpm_d5 + r.gs_d5)),
  };
  const devKindDefs = [
    { kind: "level", label: "净空水平", src: devNet },
    { kind: "d20", label: "20日变化", src: devD20 },
    { kind: "d5", label: "5日变化", src: devD5 },
    { kind: "resid", label: "同步残差", src: devNet },
  ];
  const devMemberNames = { jpm: "摩根大通", gs: "高盛", comb: "摩根+高盛" };
  const deviationSignals = {};
  const devSeries = { dates };
  for (const member of ["jpm", "gs", "comb"]) {
    for (const def of devKindDefs) {
      const key = `${member}_${def.kind}`;
      const arr = def.src[member];
      const z = def.kind === "resid" ? residZDev(arr) : rollingZDev(arr);
      const tiers = devTierDefs.map((td) => ({
        key: td.key,
        label: td.label,
        ...tierStatDev(devIdx(z, (v) => Math.abs(v) >= td.lo && Math.abs(v) < td.hi)),
      }));
      const signed = devSignedDefs.map((sd) => {
        const hs = hStatDev(devIdx(z, sd.test), 20);
        const ok = devIdx(z, sd.test).filter((i) => fwdByH[20][i] != null);
        const a = ok.map((i) => fwdByH[20][i].abs);
        const e = ok.map((i) => fwdByH[20][i].er);
        return {
          key: sd.key,
          label: sd.label,
          n: hs.n,
          avgF20: hs.avgF,
          winRate: hs.winRate,
          absF20: a.length ? round(mean(a), 2) : null,
          er20: e.length ? round(mean(e), 3) : null,
          big2Pct: a.length ? round((a.filter((v) => v >= 2).length / a.length) * 100, 1) : null,
        };
      });
      const horizons = DEV_HORIZONS.map((h) => {
        const ext = hStatDev(devIdx(z, (v) => Math.abs(v) >= 2), h);
        const calm = hStatDev(devIdx(z, (v) => Math.abs(v) < 0.5), h);
        return {
          h,
          extreme: ext,
          calm,
          diffAbs: ext.absF != null && calm.absF != null ? round(ext.absF - calm.absF, 2) : null,
          diffEr: ext.er != null && calm.er != null ? round(ext.er - calm.er, 3) : null,
        };
      });
      const pairs = [];
      for (let i = 0; i < m; i++) if (z[i] != null && fwdByH[20][i] != null) pairs.push(i);
      const absZ = pairs.map((i) => Math.abs(z[i]));
      const absF = pairs.map((i) => fwdByH[20][i].abs);
      const erF = pairs.map((i) => fwdByH[20][i].er);
      const zz = pairs.map((i) => z[i]);
      const ff = pairs.map((i) => fwdByH[20][i].f);
      deviationSignals[key] = {
        key,
        member,
        memberName: devMemberNames[member],
        kind: def.kind,
        kindLabel: def.label,
        label: `${devMemberNames[member]} · ${def.label}`,
        latestZ: round(z[m - 1], 2),
        latestDate: dates[m - 1],
        tiers,
        signed,
        horizons,
        spearman: {
          absZ_absF: round(spearman(absZ, absF), 3),
          absZ_er: round(spearman(absZ, erF), 3),
          z_absF: round(spearman(zz, absF), 3),
          z_er: round(spearman(zz, erF), 3),
          z_f20: round(spearman(zz, ff), 3),
        },
        bootstrap: {
          abs: bootDiffDev(z, "abs", 2),
          er: bootDiffDev(z, "er", 3),
        },
        offsets: offsetCheckDev(z),
        episodes: {
          high15: devEpisodes(z, 1.5),
          extreme2: devEpisodes(z, 2),
        },
      };
      devSeries[key] = z.map((v) => round(v, 2));
    }
  }
  devSeries.fwdAbs20 = fwdByH[20].map((x) => (x ? round(x.abs, 2) : null));
  devSeries.er20 = fwdByH[20].map((x) => (x ? round(x.er, 3) : null));
  const deviation = {
    window: 250,
    minPeriods: 60,
    horizon: 20,
    horizons: DEV_HORIZONS,
    blockLen: 20,
    bootstrapB: 2000,
    baseline: tierStatDev([...Array(m).keys()].map((i) => i)),
    signals: deviationSignals,
    series: devSeries,
    latest: Object.fromEntries(Object.entries(deviationSignals).map(([k, s]) => [k, s.latestZ])),
  };

  /* ---- 净空水位与未来 20 日 ---- */
  const levelZones = {};
  for (const k of ["jpm", "gs", "cofco"]) {
    const lvl = blanks(m);
    for (let i = 59; i < m; i++) {
      const start = Math.max(0, i - 249);
      const cur = rows[i][`${k}_net`];
      let le = 0, cnt = 0;
      for (let j = start; j <= i; j++) {
        cnt++;
        if (rows[j][`${k}_net`] <= cur) le++;
      }
      lvl[i] = cnt ? le / cnt : null;
    }
    const fvals = rows.map((r) => r.f20);
    const hi = [], lo = [], base = [];
    for (let i = 0; i < m; i++) {
      if (fvals[i] == null) continue;
      base.push(fvals[i]);
      if (lvl[i] == null) continue;
      if (lvl[i] >= 0.8) hi.push(fvals[i]);
      if (lvl[i] < 0.3) lo.push(fvals[i]);
    }
    const stat = (a) => ({
      days: a.length,
      avgFuture20: pctVal(mean(a), 2),
      winRate: a.length ? round((a.filter((v) => v > 0).length / a.length) * 100, 1) : null,
    });
    levelZones[k] = { high: stat(hi), low: stat(lo), baseline: stat(base), lvl };
  }

  /* ---- 当前读数 ---- */
  const last = rows[m - 1];
  const current = { date: last.date, main: last.main, price: last.close, oi: last.oi, ret1: round(last.ret1, 5), p5: round(last.p5, 5), p20: round(last.p20, 5), members: {} };
  const summary = { members: {}, combined: {} };
  for (const k of MEMBER_KEYS) {
    const netSeries = rows.map((r) => r[`${k}_net`]);
    let peakI = 0;
    for (let i = 1; i < m; i++) if (netSeries[i] > netSeries[peakI]) peakI = i;
    let maxShortI = 0;
    for (let i = 1; i < m; i++) if (rows[i][`${k}_s`] > rows[maxShortI][`${k}_s`]) maxShortI = i;
    const tail250 = netSeries.slice(-250);
    const le250 = tail250.filter((v) => v <= last[`${k}_net`]).length;
    const leFull = netSeries.filter((v) => v <= last[`${k}_net`]).length;
    const d20tail = rows.map((r) => r[`${k}_d20`]).filter((v) => v != null).slice(-120);
    const cur = {
      long: Math.round(last[`${k}_l`]),
      short: Math.round(last[`${k}_s`]),
      netShort: Math.round(last[`${k}_net`]),
      netShortWan: fmtWan(last[`${k}_net`], 2),
      d1: Math.round(last[`${k}_d1`]),
      d5: Math.round(last[`${k}_d5`]),
      d20: Math.round(last[`${k}_d20`]),
      d1Wan: fmtWan(last[`${k}_d1`], 2),
      d5Wan: fmtWan(last[`${k}_d5`], 2),
      d20Wan: fmtWan(last[`${k}_d20`], 2),
      lvlPct: levelZones[k]?.lvl ? round((levelZones[k].lvl[m - 1] ?? 0) * 100, 1) : null,
      lvlPctFull: round((leFull / m) * 100, 1),
      d20Pct120: d20tail.length ? round((d20tail.filter((v) => v <= last[`${k}_d20`]).length / d20tail.length) * 100, 1) : null,
      shareShortPct: round(last[`${k}_share_s`], 2),
      shareLongPct: round(last[`${k}_share_l`], 2),
      longWan: fmtWan(last[`${k}_l`], 2),
      shortWan: fmtWan(last[`${k}_s`], 2),
    };
    current.members[k] = cur;
    const firstActive = rows.find((r) => r[`${k}_l`] > 0 || r[`${k}_s`] > 0);
    summary.members[k] = {
      peakNetShort: Math.round(netSeries[peakI]),
      peakNetShortWan: fmtWan(netSeries[peakI], 2),
      peakNetShortDate: dates[peakI],
      peakShort: Math.round(rows[maxShortI][`${k}_s`]),
      peakShortWan: fmtWan(rows[maxShortI][`${k}_s`], 2),
      peakShortDate: dates[maxShortI],
      avgNetShortWan: fmtWan(mean(netSeries), 2),
      activeDays: rows.filter((r) => r[`${k}_l`] > 0 || r[`${k}_s`] > 0).length,
      firstDate: firstActive ? firstActive.date : null,
    };
  }
  // 两家合计
  const combinedNet = rows.map((r) => r.jpm_net + r.gs_net);
  const combinedLen = combinedNet.length;
  summary.combined = {
    latestNetShortWan: fmtWan(combinedNet[combinedLen - 1], 2),
    latestShareShortPct: round(((last.jpm_s + last.gs_s) / last.ts) * 100, 2),
    peakNetShortWan: fmtWan(Math.max(...combinedNet), 2),
    peakNetShortDate: dates[combinedNet.indexOf(Math.max(...combinedNet))],
  };

  /* ---- 最新交易日分合约明细 ---- */
  const lastDate = dates[m - 1];
  const latestContracts = okPos
    .filter((r) => r.date === lastDate)
    .map((r) => ({
      contract: r.contract,
      date: r.date,
      jpm_long: Math.round(r.jpm_l ?? 0),
      jpm_short: Math.round(r.jpm_s ?? 0),
      gs_long: Math.round(r.gs_l ?? 0),
      gs_short: Math.round(r.gs_s ?? 0),
      cofco_long: Math.round(r.cofco_l ?? 0),
      cofco_short: Math.round(r.cofco_s ?? 0),
      top20_long: Math.round(r.tl ?? 0),
      top20_short: Math.round(r.ts ?? 0),
      jpm_short_share_pct: r.ts > 0 ? round(((r.jpm_s ?? 0) / r.ts) * 100, 2) : null,
      gs_short_share_pct: r.ts > 0 ? round(((r.gs_s ?? 0) / r.ts) * 100, 2) : null,
    }))
    .sort((a, b) => b.top20_short - a.top20_short);

  /* ---- 样本与覆盖率 ---- */
  const okContracts = [...new Set(okPos.map((r) => r.contract))].sort();
  const coverage = { oiShareLatest: null, oiShareAvg: null, volShareLatest: null };
  {
    const dailyByDate = new Map();
    for (const r of daily.rows) {
      if (r.date < WINDOW_START) continue;
      if (!(r.volume > 0)) continue;
      if (!dailyByDate.has(r.date)) dailyByDate.set(r.date, { oiAll: 0, oiSel: 0, vAll: 0, vSel: 0 });
      const o = dailyByDate.get(r.date);
      o.oiAll += r.hold ?? 0;
      o.vAll += r.volume ?? 0;
      if (SEAT_MONTHS.has(r.contract.slice(3, 5))) {
        o.oiSel += r.hold ?? 0;
        o.vSel += r.volume ?? 0;
      }
    }
    const shares = [];
    for (const d of dates) {
      const o = dailyByDate.get(d);
      if (!o || o.oiAll <= 0) continue;
      shares.push((o.oiSel / o.oiAll) * 100);
      if (d === lastDate) {
        coverage.oiShareLatest = round((o.oiSel / o.oiAll) * 100, 1);
        coverage.volShareLatest = round((o.vSel / o.vAll) * 100, 1);
      }
    }
    coverage.oiShareAvg = shares.length ? round(mean(shares), 1) : null;
  }
  const sample = {
    start: dates[0],
    end: dates[m - 1],
    contracts: okContracts.length,
    contractDays: okPos.length,
    posRowsTotal: pos.rows.filter((r) => r.date >= WINDOW_START).length,
    tradingDays: m,
    daysWithAll3: rows.filter((r) => r.n >= 3).length,
    oiCoverageLatestPct: coverage.oiShareLatest,
    oiCoverageAvgPct: coverage.oiShareAvg,
    volCoverageLatestPct: coverage.volShareLatest,
  };

  /* ---- 逐日序列（图表与数据库共用） ---- */
  const tw = (arr) => arr.map((v) => fmtWan(v, 2));
  const history = {
    dates,
    main: rows.map((r) => r.main),
    price: rows.map((r) => r.close),
    oi: rows.map((r) => r.oi),
    ret1: rows.map((r) => round(r.ret1, 5)),
    p20: rows.map((r) => round(r.p20, 5)),
    f20: rows.map((r) => round(r.f20, 5)),
  };
  for (const k of MEMBER_KEYS) {
    history[k] = {
      long: rows.map((r) => Math.round(r[`${k}_l`])),
      short: rows.map((r) => Math.round(r[`${k}_s`])),
      net: rows.map((r) => Math.round(r[`${k}_net`])),
      netWan: tw(rows.map((r) => r[`${k}_net`])),
      d1: rows.map((r) => (r[`${k}_d1`] == null ? null : Math.round(r[`${k}_d1`]))),
      d5: rows.map((r) => (r[`${k}_d5`] == null ? null : Math.round(r[`${k}_d5`]))),
      d20: rows.map((r) => (r[`${k}_d20`] == null ? null : Math.round(r[`${k}_d20`]))),
      d20Wan: tw(rows.map((r) => r[`${k}_d20`])),
      shareS: rows.map((r) => r[`${k}_share_s`]),
    };
  }

  /* ---- 分月（年末/月末）结构：每年平均净空 ---- */
  const yearAvg = years.map((y) => {
    const idx = rows.map((r, i) => (r.date.slice(0, 4) === y ? i : -1)).filter((i) => i >= 0);
    const a = { year: y, n: idx.length, price: round(mean(idx.map((i) => rows[i].close)), 0) };
    for (const k of ["jpm", "gs", "cofco"]) a[`${k}_netWan`] = fmtWan(mean(idx.map((i) => rows[i][`${k}_net`])), 2);
    return a;
  });

  const highlight = {
    date: lastDate,
    jpmNetShortWan: current.members.jpm.netShortWan,
    gsNetShortWan: current.members.gs.netShortWan,
    combinedNetShortWan: summary.combined.latestNetShortWan,
    combinedShareShortPct: summary.combined.latestShareShortPct,
    jpmLvlPct: current.members.jpm.lvlPct,
    gsLvlPct: current.members.gs.lvlPct,
  };

  return {
    fetch_date: lastDate,
    updated_at: new Date().toISOString(),
    source: "大商所前20名会员持仓（新浪财经同步）+ 新浪期货日线",
    members: MEMBERS,
    sample,
    highlight,
    summary,
    current,
    correlations,
    rolling,
    yearly,
    groups,
    deviation,
    levelZones: Object.fromEntries(
      Object.entries(levelZones).map(([k, v]) => [k, { high: v.high, low: v.low, baseline: v.baseline }])
    ),
    latestContracts,
    yearAvg,
    history,
    renameNotes: [
      { member: "jpm", text: "页面名称「摩根大通期货」→「摩根大通」，约 2024-06 起" },
      { member: "gs", text: "页面名称「乾坤期货」→「高盛期货」，2026-04-15 起（本报告已合并识别）" },
      { member: "ubs", text: "瑞银期货持仓零星，仅作参照，不纳入结论" }
    ],
  };
}

/* ============================ 主流程 ============================ */
async function main() {
  const data = loadData();
  const dailyWrap = { header: data.dailyHeader, rows: data.dailyRows };
  const posWrap = { header: data.posHeader, rows: data.posRows };
  let fetchInfo = null;
  if (!NO_FETCH) {
    try {
      fetchInfo = await updateFromNetwork(dailyWrap, posWrap);
      writeRaw(dailyWrap, posWrap);
    } catch (e) {
      console.error("[fetch] 网络更新失败，使用已有原始数据继续复算:", e.message);
    }
  }
  const analytics = buildAnalytics(dailyWrap, posWrap);
  fs.writeFileSync(OUT_FILE, JSON.stringify(analytics));
  const sizeKB = (fs.statSync(OUT_FILE).size / 1024).toFixed(0);
  console.log(`✅ ${path.relative(ROOT, OUT_FILE)} (${sizeKB} KB)`);
  console.log(
    `   数据截至 ${analytics.fetch_date}｜摩根净空 ${analytics.highlight.jpmNetShortWan} 万手（水位 ${analytics.highlight.jpmLvlPct}%）｜高盛净空 ${analytics.highlight.gsNetShortWan} 万手（水位 ${analytics.highlight.gsLvlPct}%）｜${analytics.sample.contractDays} 个合约-交易日 / ${analytics.sample.tradingDays} 个交易日`
  );
  if (fetchInfo) console.log(`   本次更新：日线 +${fetchInfo.dailyAdded}，席位 +${fetchInfo.posAdded}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
