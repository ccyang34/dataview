#!/usr/bin/env node
/**
 * 油脂市场扩展数据 —— 免费公开源每日更新脚本
 *
 * 数据源（全部公开免费，无需 key）：
 *   1) 新浪期货日线 InnerFuturesNewService.getDailyKLine
 *      - Y2705 / P2705 / M2705 收盘价序列 → 豆棕价差、油粕比（近 120 交易日）
 *      - 豆油 Y（01/03/05/07/08/09/11/12）、棕榈油 P（01–12）全部挂牌月份 → 期限结构曲线
 *   2) 新浪同步的大商所前 20 名会员持仓页 vFutures_Positions_cjcc.php
 *      - Y2705 / P2705 / M2705 前 20 会员多单合计、空单合计 → 前 20 会员净持仓（多−空）
 *      - 首次运行回填近 90 个交易日，后续每日增量
 *   3) 东方财富期货仓单数据 RPT_FUTU_STOCKDATA
 *      - 大商所豆油(Y)、棕榈油(P)、豆粕(M) 每日注册仓单量（手）
 *
 * 输出：src/data/oil-extras.json（首页扩展图表 / 研究数据库共用）
 * 由 .github/workflows/oil-extras-update.yml 定时/手动调用。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_FILE = path.join(ROOT, "src", "data", "oil-extras.json");

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const round = (v, n = 2) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** n) / 10 ** n);

const SEAT_SYMBOLS = ["Y2705", "P2705", "M2705"];
const SPREAD_SYMBOLS = ["Y2705", "P2705", "M2705"];
const SEAT_BACKFILL_DAYS = 90;
const SPREAD_DAYS = 120;

/* ---------------- 通用请求 ---------------- */
async function fetchText(url, { decode = "utf-8", referer = "https://finance.sina.com.cn/", timeout = 15000 } = {}) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Referer: referer, Accept: "*/*" },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  return new TextDecoder(decode).decode(buf);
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

/* ---------------- 1. 新浪期货日线 ---------------- */
async function fetchKline(sym) {
  const url = `https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_${sym}=/InnerFuturesNewService.getDailyKLine?symbol=${sym}&_=${Date.now()}`;
  try {
    const text = await fetchText(url);
    const m = text.match(/=\s*\((\[[\s\S]*?\])\)/);
    if (!m) return [];
    const arr = JSON.parse(m[1]);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((it) => ({
        d: String(it.d ?? ""),
        c: Number(it.c),
        p: Number(it.p),
        v: Number(it.v),
      }))
      .filter((x) => x.d && Number.isFinite(x.c));
  } catch (e) {
    console.warn(`[kline] ${sym} 失败: ${e instanceof Error ? e.message : e}`);
    return [];
  }
}

/* ---------------- 2. 新浪前 20 名会员持仓页 ---------------- */
function decodeHtml(s) {
  return String(s)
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

/** 解析前 20 名会员多/空单合计（按排名行求和；空页返回 null） */
function parseTop20(html) {
  const tables = [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map((m) => m[1]);
  const parseRows = (t) =>
    [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((rm) =>
      [...rm[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cm) => decodeHtml(cm[1]))
    );
  const find = (key) => {
    for (const t of tables) {
      const rows = parseRows(t);
      if (rows.length && rows[0].some((c) => c.includes(key))) return rows;
      if (rows.some((r) => r.length >= 3 && String(r[2]).includes(key))) {
        // 某些页面表头在上一行，这里再兜底找包含关键字的表
        const txt = rows.map((r) => r.join(" ")).join(" ");
        if (txt.includes(key)) return rows;
      }
    }
    return null;
  };
  const sumTop = (rows) => {
    if (!rows) return null;
    const vals = [];
    for (const r of rows) {
      if (r.length < 3) continue;
      if (!/^\d+$/.test(String(r[0]).trim())) continue;
      const v = parseFloat(String(r[2]).replace(/,/g, ""));
      if (Number.isFinite(v)) vals.push(v);
    }
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };
  const long = sumTop(find("多单持仓"));
  const short = sumTop(find("空单持仓"));
  if (long == null || short == null) return null;
  return { long, short };
}

async function fetchSeatTop20(contract, dateStr) {
  const url = `https://vip.stock.finance.sina.com.cn/q/view/vFutures_Positions_cjcc.php?t_breed=${contract}&t_date=${dateStr}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const html = await fetchText(url, { decode: "gbk", referer: "https://vip.stock.finance.sina.com.cn/", timeout: 20000 });
      const r = parseTop20(html);
      if (r) return r;
    } catch (e) {
      if (attempt === 1) console.warn(`[seat] ${contract} ${dateStr} 失败: ${e instanceof Error ? e.message : e}`);
    }
    if (attempt === 0) await sleep(400);
  }
  return null;
}

/* ---------------- 3. 东方财富仓单 ---------------- */
async function fetchWarehouse(code) {
  const url =
    "https://datacenter-web.eastmoney.com/api/data/v1/get?sortColumns=TRADE_DATE&sortTypes=-1&pageSize=500&pageNumber=1" +
    `&reportName=RPT_FUTU_STOCKDATA&columns=ALL&filter=(SECURITY_CODE%3D%22${code}%22)`;
  try {
    const text = await fetchText(url, { referer: "https://data.eastmoney.com/" });
    const j = JSON.parse(text);
    const rows = j?.result?.data ?? [];
    return rows
      .map((r) => ({
        date: String(r.TRADE_DATE ?? "").slice(0, 10),
        lots: Number(r.ON_WARRANT_NUM),
        chg: Number(r.ADDCHANGE),
      }))
      .filter((x) => x.date && Number.isFinite(x.lots))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
  } catch (e) {
    console.warn(`[warehouse] ${code} 失败: ${e instanceof Error ? e.message : e}`);
    return [];
  }
}

/* ============================ 主流程 ============================ */
async function main() {
  const existing = fs.existsSync(OUT_FILE) ? JSON.parse(fs.readFileSync(OUT_FILE, "utf-8")) : null;

  /* --- 3.1 仓单 --- */
  console.log("[extras] 拉取东财大商所仓单（豆油/棕榈油/豆粕）...");
  const [wY, wP, wM] = await Promise.all([fetchWarehouse("Y"), fetchWarehouse("P"), fetchWarehouse("M")]);
  const wDatesSet = new Set([...wY, ...wP, ...wM].map((x) => x.date));
  const wDates = [...wDatesSet].sort().slice(-130);
  const mk = (arr) => {
    const m = new Map(arr.map((x) => [x.date, x.lots]));
    return wDates.map((d) => (m.has(d) ? m.get(d) : null));
  };
  const warehouse = { dates: wDates, Y: mk(wY), P: mk(wP), M: mk(wM) };
  console.log(`[extras] 仓单 ${wDates.length} 个交易日，${wDates[0] ?? "-"} ~ ${wDates.at(-1) ?? "-"}`);

  /* --- 3.2 主力收盘序列（价差/比价） --- */
  console.log("[extras] 拉取 Y2705/P2705/M2705 日线...");
  const [kY, kP, kM] = await Promise.all(SPREAD_SYMBOLS.map(fetchKline));
  const mapOf = (rows) => new Map(rows.map((r) => [r.d, r.c]));
  const mY = mapOf(kY), mP = mapOf(kP), mM = mapOf(kM);
  const spreadDates = [...mY.keys()].filter((d) => mP.has(d) && mM.has(d)).sort().slice(-SPREAD_DAYS);
  const spreads = {
    dates: spreadDates,
    Y: spreadDates.map((d) => round(mY.get(d), 0)),
    P: spreadDates.map((d) => round(mP.get(d), 0)),
    M: spreadDates.map((d) => round(mM.get(d), 0)),
    yp: spreadDates.map((d) => round(mY.get(d) - mP.get(d), 0)),
    ym: spreadDates.map((d) => round(mY.get(d) / mM.get(d), 4)),
  };
  const latestDailyDate = kY.length ? kY[kY.length - 1].d : null;

  /* --- 3.3 期限结构（全部挂牌月份） --- */
  console.log("[extras] 拉取豆油/棕榈油全月份日线（期限结构）...");
  const YEARS = ["26", "27", "28"];
  const yMonths = ["01", "03", "05", "07", "08", "09", "11", "12"];
  const pMonths = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
  const cands = [];
  for (const y of YEARS) for (const m of yMonths) cands.push(`Y${y}${m}`);
  for (const y of YEARS) for (const m of pMonths) cands.push(`P${y}${m}`);
  const kAll = await pool(cands, 6, async (sym) => ({ sym, rows: await fetchKline(sym) }));
  const termDate = latestDailyDate ?? kAll.map((x) => x.rows.at(-1)?.d ?? "").sort().at(-1);
  const termPoint = (sym, rows) => {
    if (!rows.length) return null;
    const last = rows[rows.length - 1];
    if (termDate && last.d !== termDate) return null; // 已到期/无当日行情
    const prev = rows.length > 1 ? rows[rows.length - 2] : null;
    // 过滤几无成交的远月挂单，避免扭曲期限结构曲线
    if (!(last.v >= 100 || last.p >= 1000)) return null;
    return {
      sym,
      price: round(last.c, 0),
      chgPct: prev ? round((last.c / prev.c - 1) * 100, 2) : null,
      oi: Number.isFinite(last.p) ? Math.round(last.p) : null,
      volume: Math.round(last.v),
    };
  };
  const termSort = (a, b) => (a.sym < b.sym ? -1 : 1);
  const termY = kAll.filter((x) => x.sym.startsWith("Y")).map((x) => termPoint(x.sym, x.rows)).filter(Boolean).sort(termSort);
  const termP = kAll.filter((x) => x.sym.startsWith("P")).map((x) => termPoint(x.sym, x.rows)).filter(Boolean).sort(termSort);
  console.log(
    `[extras] 期限结构：Y ${termY.map((x) => x.sym).join(",")} | P ${termP.map((x) => x.sym).join(",")}`
  );

  /* --- 3.4 前 20 会员净持仓（主力合约，回填 + 增量） --- */
  console.log("[extras] 拉取前 20 名会员多空合计（Y2705/P2705/M2705，近 90 个交易日）...");
  const tradeDates = kY.slice(-SEAT_BACKFILL_DAYS).map((r) => r.d);
  const seatTop20 = {};
  for (const sym of SEAT_SYMBOLS) {
    const prev = existing?.seatTop20?.[sym];
    const store = new Map();
    if (prev?.dates?.length) {
      prev.dates.forEach((d, i) => {
        if (prev.net?.[i] != null) store.set(d, { long: prev.long?.[i] ?? null, short: prev.short?.[i] ?? null, net: prev.net[i] });
      });
    }
    const missing = tradeDates.filter((d) => !store.has(d));
    console.log(`   ${sym}: 已有 ${tradeDates.length - missing.length} 日，待抓 ${missing.length} 日`);
    if (missing.length) {
      const res = await pool(missing, 8, async (d) => ({ d, r: await fetchSeatTop20(sym, d) }));
      for (const { d, r } of res) {
        if (r) store.set(d, { long: r.long, short: r.short, net: r.long - r.short });
      }
    }
    const dates = tradeDates.filter((d) => store.has(d));
    seatTop20[sym] = {
      dates,
      long: dates.map((d) => store.get(d).long),
      short: dates.map((d) => store.get(d).short),
      net: dates.map((d) => store.get(d).net),
    };
    const last = seatTop20[sym];
    console.log(`   ${sym}: ${dates.length} 日，最新 ${last.dates.at(-1) ?? "-"} 净持仓 ${last.net.at(-1) ?? "-"}`);
  }

  const out = {
    updated_at: new Date().toISOString(),
    fetch_date: termDate ?? warehouse.dates.at(-1) ?? null,
    note: "仓单/期限结构/价差/前20净持仓均来自公开免费源（新浪期货、新浪会员持仓页、东方财富仓单）",
    warehouse,
    spreads,
    termStructure: { date: termDate, Y: termY, P: termP },
    seatTop20,
  };
  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2));
  console.log(`✅ ${OUT_FILE}`);
  console.log(
    `   仓单 ${warehouse.dates.length} 日 · 价差 ${spreads.dates.length} 日 · 期限 Y${termY.length}/P${termP.length} · ` +
      `前20净持仓 ${SEAT_SYMBOLS.map((s) => `${s}:${seatTop20[s].dates.length}`).join(" ")}`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
