#!/usr/bin/env node
/**
 * 中粮期货席位 · 豆油持仓与价格关系研究 —— 数据更新与复算脚本
 *
 * 数据源：
 *   - 日线行情：新浪期货 InnerFuturesNewService.getDailyKLine（48 个豆油合约 Y22–Y27 × 01/03/05/07/08/09/11/12）
 *   - 席位持仓：新浪财经同步的大商所前 20 名会员持仓页 vFutures_Positions_cjcc.php
 *     （只取「中粮期货」席位的多单/空单持仓及前 20 名合计）
 *
 * 维护的原始数据（基线来自上传研究包，后续每日增量追加）：
 *   - src/data/seat/daily_5y.csv      date,open,high,low,close,volume,hold,settle,contract
 *   - src/data/seat/pos_5y_full.csv   contract,date,long_zl,short_zl,long_rank,short_rank,long_t20,short_t20,flag
 *
 * 输出：
 *   - src/data/dce-seat-research.json  （报告页 / 首页卡片 / 研究数据库共用）
 *
 * 统计口径（与上传报告一致，全部从原始数据实时复算）：
 *   - 面板：合约 × 交易日（工作日补齐后按时间线性插值，合约上市前后留空按 0 计入合计）
 *   - 净空规模：空单合计 − 多单合计（正数表示净空）
 *   - 20 日加空速度 d20 = 净空规模 20 日差分；spd = d20 在 120 日滚动分位
 *   - 规模水位 lvl = 净空规模在 250 日滚动分位（至少 60 个样本）
 *   - 状态：高位+高速加空 = lvl≥0.8 且 spd>0.25；高位+加空停滞 = lvl≥0.8 且 spd≤0.25；净空低位 = lvl<0.3
 *   - 未来 20 日涨跌 = 主力收盘价 shift(-20)/p−1
 *   - 05 合约建仓期：该合约空单首次 ≥5000 手当日 → 空单持仓峰值日；见顶后 = 最后交易日收盘 / 峰值日收盘 −1
 *
 * 由 .github/workflows/dce-seat-research-update.yml 定时/手动调用。
 * 本地调试：node scripts/update-dce-seat-research.mjs --no-fetch  （只用已有原始数据复算）
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SEAT_DIR = path.join(ROOT, "src", "data", "seat");
const DAILY_CSV = path.join(SEAT_DIR, "daily_5y.csv");
const POS_CSV = path.join(SEAT_DIR, "pos_5y_full.csv");
const OUT_FILE = path.join(ROOT, "src", "data", "dce-seat-research.json");
const NO_FETCH = process.argv.includes("--no-fetch");

const round = (v, n = 2) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** n) / 10 ** n);
const numOrNull = (s) => (s === "" || s == null ? null : Number(s));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (x, digits = 1) => round(x * 100, digits);
const fmtWan = (v, digits = 1) => (v == null ? null : round(v / 10000, digits));

/** 线性插值分位数（与 pandas quantile 线性法一致） */
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
function pearson(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, m = 0;
  for (let i = 0; i < n; i++) {
    if (xs[i] == null || ys[i] == null || !Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) continue;
    m++;
    const x = xs[i], y = ys[i];
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
  }
  if (m < 3) return null;
  const cov = sxy - (sx * sy) / m;
  const vx = sxx - (sx * sx) / m;
  const vy = syy - (sy * sy) / m;
  return vx > 0 && vy > 0 ? cov / Math.sqrt(vx * vy) : null;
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
  const posCsv = parseCsv(fs.readFileSync(POS_CSV, "utf-8"));
  const dailyCsv = parseCsv(fs.readFileSync(DAILY_CSV, "utf-8"));
  return {
    posHeader: posCsv.header,
    posRows: posCsv.rows.map((r) => ({
      contract: r.contract,
      date: r.date,
      long_zl: numOrNull(r.long_zl),
      short_zl: numOrNull(r.short_zl),
      long_rank: numOrNull(r.long_rank),
      short_rank: numOrNull(r.short_rank),
      long_t20: numOrNull(r.long_t20),
      short_t20: numOrNull(r.short_t20),
      flag: r.flag,
      __raw: r.__raw,
    })),
    dailyHeader: dailyCsv.header,
    dailyRows: dailyCsv.rows.map((r) => ({
      date: r.date,
      open: numOrNull(r.open),
      high: numOrNull(r.high),
      low: numOrNull(r.low),
      close: numOrNull(r.close),
      volume: numOrNull(r.volume),
      hold: numOrNull(r.hold),
      settle: numOrNull(r.settle),
      contract: r.contract,
      __raw: r.__raw,
    })),
  };
}

const fmt1 = (v) => (v == null || !Number.isFinite(v) ? "" : Number(v).toFixed(1));
const fmtInt = (v) => (v == null || !Number.isFinite(v) ? "" : String(Math.round(v)));

function writeRaw(pos, daily) {
  const posLines = [...pos.rows]
    .sort((a, b) => (a.contract === b.contract ? (a.date < b.date ? -1 : 1) : a.contract < b.contract ? -1 : 1))
    .map((r) =>
      r.__raw ??
      [r.contract, r.date, fmt1(r.long_zl), fmt1(r.short_zl), fmt1(r.long_rank), fmt1(r.short_rank), fmt1(r.long_t20), fmt1(r.short_t20), r.flag].join(",")
    );
  fs.writeFileSync(POS_CSV, [pos.header.join(","), ...posLines].join("\n") + "\n");

  const dailyLines = [...daily.rows]
    .sort((a, b) => (a.contract === b.contract ? (a.date < b.date ? -1 : 1) : a.contract < b.contract ? -1 : 1))
    .map((r) =>
      r.__raw ??
      [r.date, fmt1(r.open), fmt1(r.high), fmt1(r.low), fmt1(r.close), fmtInt(r.volume), fmtInt(r.hold), fmt1(r.settle), r.contract].join(",")
    );
  fs.writeFileSync(DAILY_CSV, [daily.header.join(","), ...dailyLines].join("\n") + "\n");
}

/* ============================ 网络抓取 ============================ */
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0 Safari/537.36";

async function fetchDailyKline(sym) {
  const url = `https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_${sym}=/InnerFuturesNewService.getDailyKLine?symbol=${sym}&_=${Date.now()}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Referer: "https://finance.sina.com.cn/", Accept: "*/*" },
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  const m = text.match(/=\s*\((\[[\s\S]*?\])\)/);
  if (!m) throw new Error("daily parse failed");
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
      settle: parseFloat(it.s),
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

  const extract = (rows) => {
    let zl = null, rank = null, t20 = null;
    const dataRows = rows.slice(1).filter((r) => r[1] !== "" || /^\d/.test(r[0]));
    const totalRow = rows.find((r) => r[0].includes("合计") || r[0].includes("总计"));
    if (totalRow) {
      const v = parseFloat(String(totalRow[2]).replace(/,/g, ""));
      if (Number.isFinite(v)) t20 = v;
    }
    if (t20 == null) {
      const vals = rows.slice(1).map((r) => parseFloat(String(r[2]).replace(/,/g, ""))).filter((v) => Number.isFinite(v));
      if (vals.length) t20 = vals.reduce((a, b) => a + b, 0);
    }
    for (const r of dataRows) {
      if (String(r[1]).includes("中粮")) {
        const v = parseFloat(String(r[2]).replace(/,/g, ""));
        zl = Number.isFinite(v) ? v : null;
        const rk = parseInt(String(r[0]), 10);
        rank = Number.isFinite(rk) ? rk : null;
        break;
      }
    }
    return { zl, rank, t20 };
  };
  const l = extract(longTab);
  const s = extract(shortTab);
  return {
    empty: false,
    long_zl: l.zl, long_rank: l.rank, long_t20: l.t20,
    short_zl: s.zl, short_rank: s.rank, short_t20: s.t20,
  };
}

async function fetchSeat(contract, dateStr) {
  const url = `https://vip.stock.finance.sina.com.cn/q/view/vFutures_Positions_cjcc.php?t_breed=${contract}&t_date=${dateStr}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Referer: "https://vip.stock.finance.sina.com.cn/" },
    signal: AbortSignal.timeout(20000),
  });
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function updateFromNetwork(pos, daily) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const contracts = [...new Set(daily.rows.map((r) => r.contract))].sort();
  console.log(`[fetch] 新浪日线 ${contracts.length} 个合约...`);
  const dailyExisting = new Map(daily.rows.map((r) => [`${r.contract}|${r.date}`, r]));
  let dailyAdded = 0;
  let dailyFailed = 0;
  const fetchedBars = await pool(contracts, 6, async (sym) => {
    try {
      return { sym, bars: await fetchDailyKline(sym) };
    } catch (e) {
      console.warn(`  ${sym} 日线失败: ${e.message}`);
      return { sym, bars: null };
    }
  });
  for (const { sym, bars } of fetchedBars) {
    if (!bars) { dailyFailed++; continue; }
    for (const b of bars) {
      if (b.date < "2021-11-01" || b.date > todayIso) continue;
      const key = `${sym}|${b.date}`;
      if (dailyExisting.has(key)) continue;
      const row = { ...b, contract: sym, __raw: null };
      daily.rows.push(row);
      dailyExisting.set(key, row);
      dailyAdded++;
    }
  }
  console.log(`[fetch] 日线新增 ${dailyAdded} 行（失败合约 ${dailyFailed}）`);

  // 找出基准数据最后日期之后、成交量>0 的 合约-交易日，补抓席位持仓
  const lastPosDate = pos.rows.reduce((m, r) => (r.date > m ? r.date : m), "00000000");
  const posKeys = new Set(pos.rows.map((r) => `${r.contract}|${r.date}`));
  const tasks = [];
  for (const r of daily.rows) {
    const d8 = r.date.replace(/-/g, "");
    if (d8 < "20211201" || d8 <= lastPosDate) continue;
    if (!(r.volume > 0)) continue;
    const key = `${r.contract}|${d8}`;
    if (posKeys.has(key)) continue;
    tasks.push({ contract: r.contract, d8 });
  }
  tasks.sort((a, b) => (a.d8 === b.d8 ? (a.contract < b.contract ? -1 : 1) : a.d8 < b.d8 ? -1 : 1));
  console.log(`[fetch] 席位持仓待抓 ${tasks.length} 个 合约-交易日（基准最后日期 ${lastPosDate}）`);

  let posAdded = 0;
  let posFailed = 0;
  if (tasks.length) {
    const results = await pool(tasks, 4, async (t, i) => {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const r = await fetchSeat(t.contract, `${t.d8.slice(0, 4)}-${t.d8.slice(4, 6)}-${t.d8.slice(6, 8)}`);
          return { ...t, ...r, flag: r.empty ? "empty" : "ok" };
        } catch (e) {
          if (attempt === 3) {
            console.warn(`  ${t.contract} ${t.d8} 席位抓取失败: ${e.message}`);
            return { ...t, failed: true };
          }
          await sleep(800 * attempt + Math.random() * 500);
        }
      }
    });
    for (const r of results) {
      if (r.failed) { posFailed++; continue; }
      pos.rows.push({
        contract: r.contract,
        date: r.d8,
        long_zl: r.long_zl ?? null,
        short_zl: r.short_zl ?? null,
        long_rank: r.long_rank ?? null,
        short_rank: r.short_rank ?? null,
        long_t20: r.long_t20 ?? null,
        short_t20: r.short_t20 ?? null,
        flag: r.flag,
        __raw: null,
      });
      posAdded++;
    }
  }
  console.log(`[fetch] 席位持仓新增 ${posAdded} 行（失败 ${posFailed}）`);
  return { dailyAdded, posAdded, dailyFailed, posFailed };
}

/* ============================ 面板与复算 ============================ */
const ymd = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
const isoOfD8 = (d8) => `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6, 8)}`;
const tsOfD8 = (d8) => Date.UTC(Number(d8.slice(0, 4)), Number(d8.slice(4, 6)) - 1, Number(d8.slice(6, 8)));

function buildAnalytics(pos, daily) {
  const okPos = pos.rows.filter((r) => r.flag === "ok" && r.date >= "20211201");
  const contracts = [...new Set(okPos.map((r) => r.contract))].sort();

  /* ---- 合约 × 日期面板（工作日补齐 + 时间线性插值） ---- */
  const allDates = [...new Set(okPos.map((r) => r.date))].sort();
  const startD8 = allDates[0];
  const endD8 = allDates[allDates.length - 1];
  const startTs = tsOfD8(startD8);
  const endTs = tsOfD8(endD8);
  const panelDates = [];
  for (let t = startTs; t <= endTs; t += 86400000) {
    const dow = new Date(t).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    panelDates.push(t);
  }
  const n = panelDates.length;
  const panelDateStr = panelDates.map((t) => {
    const d = new Date(t);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  });

  // 每合约的实际 (ts, long, short) 序列；空值视为缺失，在交易日轴上按时间线性插值（同 pandas interpolate time / limit_area=inside）
  const byContractRaw = new Map();
  for (const c of contracts) byContractRaw.set(c, { long: [], short: [] });
  for (const r of okPos) {
    const o = byContractRaw.get(r.contract);
    const ts = tsOfD8(r.date);
    if (r.long_zl != null && Number.isFinite(r.long_zl)) o.long.push([ts, r.long_zl]);
    if (r.short_zl != null && Number.isFinite(r.short_zl)) o.short.push([ts, r.short_zl]);
  }
  const interpSeries = (pts) => {
    const out = new Array(n).fill(null);
    if (!pts.length) return out;
    // 按 ts 排序并去重（同日保留最后一条）
    pts.sort((a, b) => a[0] - b[0]);
    const ts = [], vs = [];
    for (const [t, v] of pts) {
      if (ts.length && ts[ts.length - 1] === t) { vs[vs.length - 1] = v; continue; }
      ts.push(t); vs.push(v);
    }
    let k = 0;
    for (let i = 0; i < n; i++) {
      const t = panelDates[i];
      if (t < ts[0] || t > ts[ts.length - 1]) continue;
      while (k + 1 < ts.length && ts[k + 1] < t) k++;
      if (ts[k] === t) { out[i] = vs[k]; continue; }
      const k2 = Math.min(k + 1, ts.length - 1);
      if (k2 === k) { out[i] = vs[k]; continue; }
      const w = (t - ts[k]) / (ts[k2] - ts[k]);
      out[i] = vs[k] + (vs[k2] - vs[k]) * w;
    }
    return out;
  };
  const panel = new Map();
  for (const [c, o] of byContractRaw) {
    panel.set(c, { L: interpSeries(o.long), S: interpSeries(o.short) });
  }

  const longSum = new Array(n).fill(0);
  const shortSum = new Array(n).fill(0);
  for (const c of contracts) {
    const p = panel.get(c);
    for (let i = 0; i < n; i++) {
      if (p.L[i] != null) longSum[i] += p.L[i];
      if (p.S[i] != null) shortSum[i] += p.S[i];
    }
  }

  /* ---- 主力连续价：每日成交量最大合约的收盘价 ---- */
  const dailyByDate = new Map(); // date -> rows
  for (const r of daily.rows) {
    if (r.date < panelDateStr[0] || r.date > panelDateStr[n - 1]) continue;
    if (!(r.volume > 0)) continue;
    if (!dailyByDate.has(r.date)) dailyByDate.set(r.date, []);
    dailyByDate.get(r.date).push(r);
  }
  const priceByDate = new Map();
  const mainByDate = new Map();
  for (const [d, rows] of dailyByDate) {
    let best = null;
    for (const r of rows) {
      if (!best || r.volume > best.volume) best = r;
    }
    if (best && best.close != null) {
      priceByDate.set(d, best.close);
      mainByDate.set(d, best.contract);
    }
  }
  // 按主力价有值的日期序列（与报告 mpx.dropna() 对齐）
  const dates = [];
  const price = [];
  const mainContract = [];
  for (let i = 0; i < n; i++) {
    const d = panelDateStr[i];
    if (!priceByDate.has(d)) continue;
    dates.push(d);
    price.push(priceByDate.get(d));
    mainContract.push(mainByDate.get(d));
  }
  const m = dates.length;
  const dateToPanelIdx = new Map(panelDateStr.map((d, i) => [d, i]));
  const net = new Array(m);
  const longM = new Array(m);
  const shortM = new Array(m);
  for (let i = 0; i < m; i++) {
    const pi = dateToPanelIdx.get(dates[i]);
    longM[i] = longSum[pi];
    shortM[i] = shortSum[pi];
    net[i] = shortSum[pi] - longSum[pi]; // 正数 = 净空规模
  }

  /* ---- 派生指标 ---- */
  const d20 = new Array(m).fill(null);
  for (let i = 20; i < m; i++) d20[i] = net[i] - net[i - 20];

  const spd = new Array(m).fill(null);
  for (let i = 139; i < m; i++) {
    const cur = d20[i];
    let cnt = 0;
    for (let j = i - 119; j <= i; j++) if (d20[j] < cur) cnt++;
    spd[i] = cnt / 120;
  }
  const lvl = new Array(m).fill(null);
  for (let i = 59; i < m; i++) {
    const start = Math.max(0, i - 249);
    const cnt = i - start + 1;
    const cur = net[i];
    let less = 0;
    for (let j = start; j <= i; j++) if (net[j] < cur) less++;
    lvl[i] = less / cnt;
  }
  const future20 = new Array(m).fill(null);
  const past20 = new Array(m).fill(null);
  for (let i = 0; i < m; i++) {
    if (i >= 20) past20[i] = price[i] / price[i - 20] - 1;
    if (i + 20 < m) future20[i] = price[i + 20] / price[i] - 1;
  }
  // 状态：1 高位+高速加空 2 高位+加空停滞 3 净空低位 0 其他
  const state = new Array(m).fill(null);
  for (let i = 0; i < m; i++) {
    if (lvl[i] == null || spd[i] == null) continue;
    state[i] = lvl[i] >= 0.8 ? (spd[i] <= 0.25 ? 2 : 1) : lvl[i] < 0.3 ? 3 : 0;
  }

  /* ---- 状态统计 ---- */
  const stateNames = {
    1: { label: "净空高位 + 仍在高速加空", shortLabel: "高位+高速加空", desc: "越加越跌，别急着抄底" },
    2: { label: "净空高位 + 加空停滞", shortLabel: "高位+加空停滞", desc: "对应「建仓平稳后走高」" },
    3: { label: "净空低位", shortLabel: "净空低位", desc: "弱偏多，但缺少支撑" },
  };
  const stateStats = [1, 2, 3].map((key) => {
    const idxs = [];
    for (let i = 0; i < m; i++) if (state[i] === key) idxs.push(i);
    const f = idxs.map((i) => future20[i]).filter((v) => v != null);
    let segments = 0;
    let prevDate = null;
    for (const i of idxs) {
      const d = tsOfD8(dates[i].replace(/-/g, ""));
      if (prevDate == null || d - prevDate > 20 * 86400000) segments++;
      prevDate = d;
    }
    return {
      key,
      label: stateNames[key].label,
      shortLabel: stateNames[key].shortLabel,
      days: idxs.length,
      segments: key === 2 ? segments : null,
      avgFuture20: f.length ? round(mean(f) * 100, 2) : null,
      winRate: f.length ? round((f.filter((v) => v > 0).length / f.length) * 100, 1) : null,
      desc: stateNames[key].desc,
    };
  });
  const allF = future20.filter((v) => v != null);
  const baseline = { n: allF.length, avgFuture20: round(mean(allF) * 100, 2) };

  // 高位+停滞 区间（供图表 markArea）
  const stalls = [];
  let curSeg = null;
  for (let i = 0; i < m; i++) {
    if (state[i] === 2) {
      if (!curSeg || tsOfD8(dates[i].replace(/-/g, "")) - tsOfD8(curSeg.last.replace(/-/g, "")) > 20 * 86400000) {
        curSeg = { start: dates[i], end: dates[i], last: dates[i] };
        stalls.push(curSeg);
      } else {
        curSeg.end = dates[i];
        curSeg.last = dates[i];
      }
    }
  }
  const stallRanges = stalls.map((s) => ({ start: s.start, end: s.end }));

  /* ---- 五分组 ---- */
  const d20Valid = [];
  for (let i = 0; i < m; i++) if (d20[i] != null) d20Valid.push({ i, v: d20[i] });
  const sortedD20 = d20Valid.map((x) => x.v).sort((a, b) => a - b);
  const cuts = [0.2, 0.4, 0.6, 0.8].map((q) => quantile(sortedD20, q));
  const groups = Array.from({ length: 5 }, (_, gi) => ({ gi, n: 0, past: [], future: [], label: "" }));
  for (const { i, v } of d20Valid) {
    let gi = 4;
    for (let b = 0; b < 4; b++) if (v <= cuts[b]) { gi = b; break; }
    const g = groups[gi];
    g.n++;
    if (past20[i] != null) g.past.push(past20[i]);
    if (future20[i] != null) g.future.push(future20[i]);
  }
  const groupLabels = ["第 1 组（减仓最快）", "第 2 组", "第 3 组", "第 4 组", "第 5 组（加仓最快）"];
  const quantileGroups = groups.map((g, i) => ({
    label: groupLabels[i],
    key: i + 1,
    n: g.n,
    past20: round(mean(g.past) * 100, 2),
    future20: round(mean(g.future) * 100, 2),
  }));

  const corrD20Past = pearson(d20, past20);
  const corrD20Future = pearson(d20, future20);

  /* ---- 五年结构 ---- */
  const monthly = [];
  const monthLast = new Map();
  for (let i = 0; i < m; i++) monthLast.set(dates[i].slice(0, 7), i);
  for (const [month, i] of [...monthLast.entries()].sort()) {
    monthly.push({
      month,
      short: Math.round(shortM[i]),
      long: Math.round(longM[i]),
      net: Math.round(longM[i] - shortM[i]), // 多−空，负数为净空
    });
  }
  const yearlyMap = new Map();
  for (let i = 0; i < m; i++) {
    const y = dates[i].slice(0, 4);
    if (!yearlyMap.has(y) || shortM[i] > yearlyMap.get(y).value) yearlyMap.set(y, { value: shortM[i], date: dates[i] });
  }
  const yearlyPeaks = [...yearlyMap.entries()].map(([year, v]) => ({
    year: Number(year), value: Math.round(v.value), wan: fmtWan(v.value, 1), date: v.date,
  }));
  let maxShortI = 0, minNetI = 0;
  for (let i = 0; i < m; i++) {
    if (shortM[i] > shortM[maxShortI]) maxShortI = i;
    if (net[i] < net[minNetI]) minNetI = i;
  }
  const ratios = [];
  for (let i = 0; i < m; i++) if (shortM[i] > 0) ratios.push(longM[i] / shortM[i]);

  // 周度分交割月份族（空单面积叠加）
  const weekMap = new Map();
  for (let i = 0; i < m; i++) {
    const d = new Date(dates[i] + "T00:00:00Z");
    const day = d.getUTCDay() || 7;
    const monday = new Date(d.getTime() - (day - 1) * 86400000);
    const wk = monday.toISOString().slice(0, 10);
    weekMap.set(wk, i);
  }
  const weekly = { dates: [], f01: [], f05: [], f09: [], other: [], total: [] };
  for (const [wk, i] of [...weekMap.entries()].sort()) {
    const pi = dateToPanelIdx.get(dates[i]);
    const famSums = { "01": 0, "05": 0, "09": 0, other: 0 };
    for (const c of contracts) {
      const p = panel.get(c);
      const v = p.S[pi];
      if (v == null) continue;
      const mm = c.slice(3, 5);
      if (mm === "01" || mm === "05" || mm === "09") famSums[mm] += v;
      else famSums.other += v;
    }
    weekly.dates.push(wk);
    weekly.f01.push(Math.round(famSums["01"]));
    weekly.f05.push(Math.round(famSums["05"]));
    weekly.f09.push(Math.round(famSums["09"]));
    weekly.other.push(Math.round(famSums.other));
    weekly.total.push(Math.round(shortM[i]));
  }

  /* ---- 05 合约与主力合约统计 ---- */
  const dailyPriceByContract = new Map();
  for (const r of daily.rows) {
    if (r.close == null) continue;
    if (!dailyPriceByContract.has(r.contract)) dailyPriceByContract.set(r.contract, new Map());
    dailyPriceByContract.get(r.contract).set(r.date, r.close);
  }
  const okByContract = new Map();
  for (const r of okPos) {
    if (!okByContract.has(r.contract)) okByContract.set(r.contract, []);
    okByContract.get(r.contract).push(r);
  }
  function contractStats(c) {
    const rows = (okByContract.get(c) || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!rows.length) return null;
    const priceMap = dailyPriceByContract.get(c) || new Map();
    const lastRow = rows[rows.length - 1];
    const peakRow = rows.reduce((best, r) => (r.short_zl != null && (best == null || r.short_zl > best.short_zl) ? r : best), null);
    if (!peakRow) return null;
    const startRow = rows.find((r) => r.short_zl != null && r.short_zl >= 5000);
    const priceDates = [...priceMap.keys()].sort();
    const lastPriceDate = priceDates[priceDates.length - 1] || lastRow.date;
    const closestPrice = (d8) => {
      // 取该日或之前最近一个有收盘价的交易日
      const iso = isoOfD8(d8);
      let best = null;
      for (const d of priceDates) { if (d <= iso) best = d; else break; }
      return best ? priceMap.get(best) : null;
    };
    const startIso = startRow ? isoOfD8(startRow.date) : null;
    const peakIso = isoOfD8(peakRow.date);
    const pxStart = startRow ? closestPrice(startRow.date) : null;
    const pxPeak = closestPrice(peakRow.date);
    const pxLast = priceMap.get(lastPriceDate) ?? closestPrice(lastRow.date);
    const startTs = startRow ? tsOfD8(startRow.date) : null;
    const peakTs = tsOfD8(peakRow.date);
    const lastTs = tsOfD8(lastRow.date);
    return {
      sym: c,
      firstDate: isoOfD8(rows[0].date),
      lastDate: isoOfD8(lastRow.date),
      startDate: startIso,
      peakDate: peakIso,
      peakShort: Math.round(peakRow.short_zl),
      peakShortWan: fmtWan(peakRow.short_zl, 1),
      buildPct: pxStart && pxPeak ? pct(pxPeak / pxStart - 1, 1) : null,
      afterPct: pxPeak && pxLast ? pct(pxLast / pxPeak - 1, 1) : null,
      lastClose: pxLast,
      lastPriceDate,
      lastShort: lastRow.short_zl,
      lastLong: lastRow.long_zl,
      lastNet: lastRow.short_zl != null && lastRow.long_zl != null ? Math.round(lastRow.short_zl - lastRow.long_zl) : null,
      peakShortDate: peakIso,
      // 是否仍在存续（最近 30 天内仍有行情/席位）
      isCurrent: startTs != null && Math.abs(tsOfD8(endD8) - lastTs) <= 30 * 86400000,
      hasBuild: startRow != null && peakTs > startTs,
    };
  }
  const c05Syms = ["Y2205", "Y2305", "Y2405", "Y2505", "Y2605", "Y2705"];
  const contracts05 = c05Syms.map((c) => {
    const s = contractStats(c);
    if (!s) return null;
    return {
      sym: s.sym,
      startDate: s.startDate,
      peakDate: s.peakDate,
      peakShort: s.peakShort,
      peakShortWan: s.peakShortWan,
      buildPct: s.buildPct,
      afterPct: s.afterPct,
      isCurrent: s.sym === mainContract[m - 1] || s.isCurrent && s.afterPct != null && tsOfD8(endD8) - tsOfD8(s.lastDate.replace(/-/g, "")) <= 30 * 86400000,
      lastDate: s.lastDate,
      lastClose: s.lastClose,
    };
  }).filter(Boolean);

  // 全部曾为成交最大（主力）的合约，剔除以首日即峰值（无建仓期）与当前最新主力，得到完整周期的主力样本
  const mainSet = new Set(mainContract);
  const latestMain = mainContract[m - 1];
  const mainContractStats = [];
  for (const c of [...mainSet].sort()) {
    const s = contractStats(c);
    if (!s) continue;
    if (!s.hasBuild) continue;
    if (c === latestMain) continue;
    mainContractStats.push(s);
  }
  const mainBuild = mainContractStats.map((s) => s.buildPct).filter((v) => v != null);
  const mainAfter = mainContractStats.map((s) => s.afterPct).filter((v) => v != null);
  const mainStats = {
    count: mainContractStats.length,
    buildAvg: round(mean(mainBuild), 1),
    buildUpRate: mainBuild.length ? round((mainBuild.filter((v) => v > 0).length / mainBuild.length) * 100, 0) : null,
    afterAvg: round(mean(mainAfter), 1),
    afterUpRate: mainAfter.length ? round((mainAfter.filter((v) => v > 0).length / mainAfter.length) * 100, 0) : null,
    members: mainContractStats.map((s) => s.sym),
  };

  // 39. 全量合约概览（供数据库表）
  const contractsOut = contracts.map((c) => {
    const s = contractStats(c);
    if (!s) return null;
    const rows = (okByContract.get(c) || []);
    return {
      contract: c,
      firstDate: s.firstDate,
      lastDate: s.lastDate,
      days: rows.length,
      lastShort: s.lastShort,
      lastLong: s.lastLong,
      lastNet: s.lastNet,
      peakShort: s.peakShort,
      peakShortDate: s.peakShortDate,
      peakShortWan: s.peakShortWan,
      buildPct: s.buildPct,
      afterPct: s.afterPct,
      isMainEver: mainSet.has(c) ? 1 : 0,
    };
  }).filter(Boolean);

  /* ---- 中粮空单占前 20 空单合计比重（近 100 个席位交易日）---- */
  const rawDates = [...new Set(okPos.map((r) => r.date))].sort();
  const shareDates = rawDates.slice(-100);
  const shareStart = shareDates[0];
  const shareSet = new Set(shareDates);
  const shareRowsByDate = new Map();
  for (const r of okPos) {
    if (!shareSet.has(r.date)) continue;
    if (!shareRowsByDate.has(r.date)) shareRowsByDate.set(r.date, []);
    shareRowsByDate.get(r.date).push(r);
  }
  // 取区间内最近一日空单占比最高的 4 个合约
  const lastShareDate = shareDates[shareDates.length - 1];
  const activeContracts = (shareRowsByDate.get(lastShareDate) || [])
    .filter((r) => r.short_t20 > 0 && r.short_zl != null)
    .sort((a, b) => b.short_zl / b.short_t20 - a.short_zl / a.short_t20)
    .slice(0, 4)
    .map((r) => r.contract)
    .sort();
  const shareSeries = activeContracts.map((c) => {
    const raw = shareDates.map((d) => {
      const row = (shareRowsByDate.get(d) || []).find((r) => r.contract === c);
      if (!row || row.short_t20 == null || row.short_t20 <= 0 || row.short_zl == null) return null;
      return round((row.short_zl / row.short_t20) * 100, 2);
    });
    // 区间内线性插值
    const vals = raw.slice();
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] != null) continue;
      let l = i - 1; while (l >= 0 && vals[l] == null) l--;
      let r = i + 1; while (r < vals.length && vals[r] == null) r++;
      if (l < 0 || r >= vals.length) continue;
      const w = (i - l) / (r - l);
      vals[i] = round(vals[l] + (vals[r] - vals[l]) * w, 2);
    }
    return { sym: c, values: vals };
  });
  const share = {
    dates: shareDates.map(isoOfD8),
    series: shareSeries,
  };

  // Y2705 合约本体逐日：价格 + 该合约中粮净空（多空差）
  const y2705Rows = (okByContract.get("Y2705") || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const y2705PriceMap = dailyPriceByContract.get("Y2705") || new Map();
  const y2705Series = {
    dates: [],
    price: [],
    net: [],
    short: [],
  };
  for (const r of y2705Rows) {
    if (r.date < "20260501") continue;
    const iso = isoOfD8(r.date);
    const px = y2705PriceMap.get(iso);
    if (px == null) continue;
    y2705Series.dates.push(iso);
    y2705Series.price.push(px);
    y2705Series.net.push(r.short_zl != null && r.long_zl != null ? Math.round(r.short_zl - r.long_zl) : null);
    y2705Series.short.push(r.short_zl != null ? Math.round(r.short_zl) : null);
  }

  /* ---- 当前读数 ---- */
  const lastI = m - 1;
  const lastStateKey = state[lastI] ?? 0;
  const current = {
    date: dates[lastI],
    price: price[lastI],
    net: Math.round(net[lastI]),
    netWan: fmtWan(net[lastI], 1),
    d20: Math.round(d20[lastI] ?? 0),
    d20Wan: fmtWan(d20[lastI] ?? 0, 1),
    lvl: round(lvl[lastI], 2),
    lvlPct: round((lvl[lastI] ?? 0) * 100, 0),
    spd: round(spd[lastI], 2),
    spdPct: round((spd[lastI] ?? 0) * 100, 0),
    stateKey: lastStateKey,
    stateLabel: stateNames[lastStateKey]?.label ?? "中性区",
    stateShort: stateNames[lastStateKey]?.shortLabel ?? "中性区",
    stateDesc: stateNames[lastStateKey]?.desc ?? "不在三种典型状态内，信号有限",
    short: Math.round(shortM[lastI]),
    long: Math.round(longM[lastI]),
  };

  /* ---- 样本概览 ---- */
  const notInTop20 = okPos.filter((r) => r.short_zl == null && r.long_zl == null).length;
  const sample = {
    start: isoOfD8(startD8),
    end: isoOfD8(endD8),
    contracts: contracts.length,
    contractDays: okPos.length,
    tradingDays: m,
    missingInTop20Pct: okPos.length ? Math.round((notInTop20 / okPos.length) * 100) : null,
  };

  const highlight = {
    date: dates[lastI],
    netWan: current.netWan,
    stateKey: current.stateKey,
    stateLabel: current.stateShort,
    lvlPct: current.lvlPct,
    spdPct: current.spdPct,
  };

  const summary = {
    latest: {
      date: dates[lastI],
      short: Math.round(shortM[lastI]),
      long: Math.round(longM[lastI]),
      net: Math.round(longM[lastI] - shortM[lastI]),
      netShort: Math.round(net[lastI]),
      netWan: fmtWan(net[lastI], 1),
    },
    peakShort: { value: Math.round(shortM[maxShortI]), wan: fmtWan(shortM[maxShortI], 1), date: dates[maxShortI] },
    peakNet: { value: Math.round(net[minNetI]), wan: fmtWan(net[minNetI], 1), date: dates[minNetI] },
    ratioMedian: round(median(ratios), 2),
    yearlyPeaks,
  };

  const series = {
    dates,
    price,
    net: net.map((v) => Math.round(v)),
    d20: d20.map((v) => (v == null ? null : Math.round(v))),
    spd: spd.map((v) => round(v, 4)),
    lvl: lvl.map((v) => round(v, 4)),
    future20: future20.map((v) => round(v, 5)),
    past20: past20.map((v) => round(v, 5)),
    state,
    mainContract,
  };

  return {
    fetch_date: isoOfD8(endD8),
    updated_at: new Date().toISOString(),
    source: "大商所前20名会员持仓（新浪财经同步）+ 新浪期货日线",
    sample,
    highlight,
    summary,
    series,
    structure: { monthly, weekly, stallRanges },
    patterns: {
      corr: {
        d20Past20: round(corrD20Past, 3),
        d20Future20: round(corrD20Future, 3),
      },
      quantileGroups,
      states: stateStats,
      baseline,
      current,
    },
    contracts05,
    mainStats,
    share,
    y2705Series,
    contracts: contractsOut,
    stateNames,
  };
}

/* ============================ 主流程 ============================ */
async function main() {
  const data = loadData();
  const posWrap = { header: data.posHeader, rows: data.posRows };
  const dailyWrap = { header: data.dailyHeader, rows: data.dailyRows };
  let fetchInfo = null;
  if (!NO_FETCH) {
    try {
      fetchInfo = await updateFromNetwork(posWrap, dailyWrap);
      writeRaw(posWrap, dailyWrap);
    } catch (e) {
      console.error("[fetch] 网络更新失败，使用已有原始数据继续复算:", e.message);
    }
  }
  const analytics = buildAnalytics(posWrap, dailyWrap);
  fs.writeFileSync(OUT_FILE, JSON.stringify(analytics));
  const sizeKB = (fs.statSync(OUT_FILE).size / 1024).toFixed(0);
  console.log(`✅ ${path.relative(ROOT, OUT_FILE)} (${sizeKB} KB)`);
  console.log(
    `   数据截至 ${analytics.fetch_date}｜净空 ${analytics.summary.latest.netWan} 万手（${analytics.highlight.stateLabel}）｜${analytics.sample.contractDays} 个合约-交易日`
  );
  if (fetchInfo) console.log(`   本次更新：日线 +${fetchInfo.dailyAdded}，席位 +${fetchInfo.posAdded}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
