#!/usr/bin/env node
/**
 * 把油脂研究三份 JSON 规范化为单一 SQLite 数据库文件。
 *
 * 输入: src/data/soybean-oil-y01.json, palm-oil-p01.json, oil-shape-research.json
 * 输出: public/data/oil-research.sqlite  +  src/data/oil-database-meta.json（表清单/行数/说明，供浏览页展示）
 *
 * 由各数据更新 workflow 在数据刷新后调用，保证数据库与报告同源。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import initSqlJs from "sql.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA = path.join(ROOT, "src/data");
const OUT_DIR = path.join(ROOT, "public/data");
const OUT_DB = path.join(OUT_DIR, "oil-research.sqlite");
const OUT_META = path.join(DATA, "oil-database-meta.json");

const SOY = JSON.parse(fs.readFileSync(path.join(DATA, "soybean-oil-y01.json"), "utf-8"));
const PALM = JSON.parse(fs.readFileSync(path.join(DATA, "palm-oil-p01.json"), "utf-8"));
const RES = JSON.parse(fs.readFileSync(path.join(DATA, "oil-shape-research.json"), "utf-8"));
const SEAT_FILE = path.join(DATA, "dce-seat-research.json");
const SEAT = fs.existsSync(SEAT_FILE) ? JSON.parse(fs.readFileSync(SEAT_FILE, "utf-8")) : null;
const EXTRAS_FILE = path.join(DATA, "oil-extras.json");
const EXTRAS = fs.existsSync(EXTRAS_FILE) ? JSON.parse(fs.readFileSync(EXTRAS_FILE, "utf-8")) : null;
const PALM_SEAT_FILE = path.join(DATA, "palm-foreign-seat-research.json");
const PALM_SEAT = fs.existsSync(PALM_SEAT_FILE) ? JSON.parse(fs.readFileSync(PALM_SEAT_FILE, "utf-8")) : null;
const SOY_SEAT_FILE = path.join(DATA, "soybean-oil-foreign-seat-research.json");
const SOY_SEAT = fs.existsSync(SOY_SEAT_FILE) ? JSON.parse(fs.readFileSync(SOY_SEAT_FILE, "utf-8")) : null;

const num = (v) => (v == null || v === "" ? null : typeof v === "number" ? v : Number(v));
const SQL = await initSqlJs();
const db = new SQL.Database();

/** 通用建表+插入：cols 为 [name,type] 元组数组，rows 为对象数组 */
function table(name, comment, cols, rows) {
  const defs = cols.map(([n, t]) => `"${n}" ${t}`).join(", ");
  db.run(`CREATE TABLE "${name}" (${defs})`);
  if (rows.length) {
    const names = cols.map((c) => c[0]);
    const sql = `INSERT INTO "${name}" (${names.map((n) => `"${n}"`).join(",")}) VALUES (${names.map(() => "?").join(",")})`;
    const stmt = db.prepare(sql);
    for (const r of rows) stmt.run(names.map((n) => {
      const v = r[n] ?? null;
      return typeof v === "object" ? JSON.stringify(v) : v;
    }));
    stmt.free();
  }
  const cnt = db.exec(`SELECT COUNT(*) FROM "${name}"`)[0].values[0][0];
  meta.tables.push({ name, comment, columns: cols.map(([n, t]) => `${n}:${t}`), rows: cnt });
  return cnt;
}

const meta = {
  database: "oil-research.sqlite",
  title: "油脂研究数据库",
  description: "豆油(Y)、棕榈油(P) 主力 01/05/09 合约历史行情、持仓与形态研究复算结果，中粮期货席位与棕榈油 / 豆油外资席位（摩根大通 / 高盛）持仓研究的单一 SQLite 数据库。与网页报告同源，由脚本生成。",
  generated_at: new Date().toISOString(),
  sources: [
    { name: "豆油主力分析", file: "soybean-oil-y01.json", updated_at: SOY.updated_at, source: SOY.source },
    { name: "棕榈油主力分析", file: "palm-oil-p01.json", updated_at: PALM.updated_at, source: PALM.source },
    { name: "油脂形态研究", file: "oil-shape-research.json", updated_at: RES.updated_at, source: RES.source },
    ...(SEAT ? [{ name: "中粮席位研究", file: "dce-seat-research.json", updated_at: SEAT.updated_at, source: SEAT.source }] : []),
    ...(EXTRAS ? [{ name: "油脂市场扩展数据", file: "oil-extras.json", updated_at: EXTRAS.updated_at, source: EXTRAS.note }] : []),
    ...(PALM_SEAT ? [{ name: "棕榈油外资席位研究", file: "palm-foreign-seat-research.json", updated_at: PALM_SEAT.updated_at, source: PALM_SEAT.source }] : []),
    ...(SOY_SEAT ? [{ name: "豆油外资席位研究", file: "soybean-oil-foreign-seat-research.json", updated_at: SOY_SEAT.updated_at, source: SOY_SEAT.source }] : []),
  ],
  window_rule: SOY.window_rule,
  tables: [],
};

// ========== 1. 数据集与元信息 ==========
table("dataset", "数据源清单：三份输入 JSON 的来源与更新时间",
  [["id", "TEXT"], ["name", "TEXT"], ["file", "TEXT"], ["source", "TEXT"], ["updated_at", "TEXT"], ["window_rule", "TEXT"]],
  meta.sources.map((s, i) => ({ id: `D${i + 1}`, name: s.name, file: s.file, source: s.source, updated_at: s.updated_at, window_rule: meta.window_rule })));

// ========== 2. 合约明细（44 个合约年，豆油+棕榈油 × 01/05/09） ==========
const CONTRACT_COLS = [
  ["symbol", "TEXT"], ["oil", "TEXT"], ["contract", "TEXT"], ["deliver_year", "INTEGER"],
  ["win_start", "TEXT"], ["win_end", "TEXT"], ["start_date", "TEXT"], ["end_date", "TEXT"],
  ["start_price", "REAL"], ["end_price", "REAL"], ["peak_date", "TEXT"], ["peak_price", "REAL"],
  ["peak_days", "INTEGER"], ["bars", "INTEGER"], ["nodes", "INTEGER"],
  ["win_pct", "REAL"], ["win_daily_pct", "REAL"], ["peak_pct", "REAL"],
  ["start_label", "TEXT"], ["peak_label", "TEXT"],
  ["tag", "TEXT"], ["pos", "INTEGER"], ["peak", "REAL"], ["end", "REAL"], ["fall", "REAL"],
  ["start_pct", "REAL"], ["oi_at_peak", "REAL"], ["oi_yoy", "REAL"],
  ["is_partial", "INTEGER"],
];
const contractRows = [];
for (const [oilKey, d] of [["豆油", SOY], ["棕榈油", PALM]]) {
  for (const ct of ["01", "05", "09"]) {
    const t = d.types[ct];
    const ddMap = new Map(t.daily.series.map((x) => [x.symbol, x]));
    const rMap = new Map(RES.allRows.map((x) => [x.sym, x]));
    for (const s of t.series) {
      const dd = ddMap.get(s.symbol) || {};
      const r = rMap.get(s.symbol) || {};
      contractRows.push({
        symbol: s.symbol, oil: oilKey, contract: ct, deliver_year: num(s.deliver_year),
        win_start: s.win_start, win_end: s.win_end, start_date: s.start_date, end_date: s.end_date,
        start_price: num(s.start_price), end_price: num(s.end_price),
        peak_date: s.peak_date, peak_price: num(s.peak_price), peak_days: num(s.peak_days),
        bars: num(s.bars), nodes: num(s.nodes),
        win_pct: num(s.win_pct), win_daily_pct: num(s.win_daily_pct), peak_pct: num(s.peak_pct),
        start_label: s.start_label, peak_label: s.peak_label,
        tag: r.tag, pos: num(r.pos), peak: num(r.peak), end: num(r.end), fall: num(r.fall),
        start_pct: num(r.startPct), oi_at_peak: num(r.oiAtPeak), oi_yoy: num(r.oiYoy),
        is_partial: dd.is_partial ? 1 : 0,
      });
    }
  }
}
table("contracts", "合约主表：每个合约年一行（44 行），含窗口、价格、峰位、形态标签与持仓特征", CONTRACT_COLS, contractRows);

// ========== 3. 逐日行情（每个合约 × 每个交易日一行） ==========
const dailyRows = [];
for (const [oilKey, d] of [["豆油", SOY], ["棕榈油", PALM]]) {
  for (const ct of ["01", "05", "09"]) {
    const t = d.types[ct];
    for (const ds of t.daily.series) {
      for (let i = 0; i < ds.dates.length; i++) {
        if (!ds.dates[i]) continue;
        dailyRows.push({
          symbol: ds.symbol, oil: oilKey, contract: ct, deliver_year: num(ds.deliver_year),
          trade_date: ds.dates[i], progress_idx: i, md: t.daily.axis[i] || null,
          close: num(ds.abs[i]), norm: num(ds.norm[i]), oi: num(ds.oi ? ds.oi[i] : null),
        });
      }
    }
  }
}
table("daily_quotes", "逐日行情明细：合约 × 交易日的收盘价、归一化价、持仓量（4776 行）",
  [["symbol", "TEXT"], ["oil", "TEXT"], ["contract", "TEXT"], ["deliver_year", "INTEGER"],
   ["trade_date", "TEXT"], ["progress_idx", "INTEGER"], ["md", "TEXT"],
   ["close", "REAL"], ["norm", "REAL"], ["oi", "REAL"]], dailyRows);

// ========== 4. 月末节点（6 节点归一化） ==========
const nodeRows = [];
for (const [oilKey, d] of [["豆油", SOY], ["棕榈油", PALM]]) {
  for (const ct of ["01", "05", "09"]) {
    const t = d.types[ct];
    for (const s of t.series) {
      for (let i = 0; i < s.dates.length; i++) {
        nodeRows.push({ symbol: s.symbol, oil: oilKey, contract: ct, node_idx: i,
          date: s.dates[i], close: num(s.abs[i]), norm: num(s.norm[i]) });
      }
    }
  }
}
table("monthly_nodes", "月末 6 节点：归一化首月末=100 的月度锚点",
  [["symbol", "TEXT"], ["oil", "TEXT"], ["contract", "TEXT"], ["node_idx", "INTEGER"],
   ["date", "TEXT"], ["close", "REAL"], ["norm", "REAL"]], nodeRows);

// ========== 5. 平均路径（月末 + 逐日） ==========
const avgRows = [];
for (const [oilKey, d] of [["豆油", SOY], ["棕榈油", PALM]]) {
  for (const ct of ["01", "05", "09"]) {
    const t = d.types[ct];
    t.avg_norm.forEach((v, i) => avgRows.push({ oil: oilKey, contract: ct, kind: "月末6节点", idx: i, value: num(v) }));
    t.daily_avg_norm.forEach((v, i) => avgRows.push({ oil: oilKey, contract: ct, kind: "逐日121点", idx: i, value: num(v) }));
  }
}
table("avg_paths", "平均归一化路径：各品种各合约的月末节点与逐日等权平均",
  [["oil", "TEXT"], ["contract", "TEXT"], ["kind", "TEXT"], ["idx", "INTEGER"], ["value", "REAL"]], avgRows);

// ========== 6. 形态验证与分组 ==========
const sv = RES.shapeValidation, sg = RES.shapeGroups;
const shapeStats = [
  { metric: "样本总数", value: sv.total, unit: "个" },
  { metric: "终点前见顶", value: sv.peakBeforeEnd, unit: "个" },
  { metric: "曾高于期初", value: sv.aboveStart, unit: "个" },
  { metric: "出现回落", value: sv.pullback, unit: "个" },
  { metric: "末价高于期初", value: sv.endAboveStart, unit: "个" },
];
table("shape_stats", "形态验证汇总指标（先高后低是否普遍）",
  [["metric", "TEXT"], ["value", "REAL"], ["unit", "TEXT"]], shapeStats);

table("shape_groups", "形态分组：早顶/晚顶/中间三组的平均表现",
  [["grp", "TEXT"], ["count", "INTEGER"], ["share", "REAL"], ["avg_pos", "REAL"],
   ["avg_peak", "REAL"], ["avg_end", "REAL"], ["avg_fall", "REAL"], ["end_above", "INTEGER"], ["end_below", "INTEGER"]],
  Object.entries(sg).map(([k, v]) => ({ grp: { early: "早顶型", late: "晚顶型", mid: "中间型" }[k] || k,
    count: v.count, share: v.share, avg_pos: v.avgPos, avg_peak: v.avgPeak, avg_end: v.avgEnd,
    avg_fall: v.avgFall, end_above: v.endAbove, end_below: v.endBelow })));

// ========== 7. 早期特征判别力（AUC） ==========
const ef = RES.earlyFeatures;
const featName = { r3: "前3日涨幅", r5: "前5日涨幅", r7: "前7日涨幅", r10: "前10日涨幅", r20: "前20日涨幅",
  hi10: "前10日最高", lo10: "前10日最低", broke10: "前10日跌破开盘", up10: "前10日上涨天数占比",
  amp20: "前20日振幅", vol20: "前20日波动率", startPct: "期初价历史分位" };
const aucRows = Object.entries(ef.auc).map(([k, v]) => ({
  feature: k, name: featName[k] || k, auc: v,
  early_mean: ef.groupMeans[k]?.early ?? null, late_mean: ef.groupMeans[k]?.late ?? null,
  category: "早期走势/价格",
}));
// 持仓与深度辨析的 AUC 也并入
const oi = RES.oiAnalysis, dd = RES.oiDeepDive;
for (const [k, v] of Object.entries(oi.lifecycle.earlyAuc)) aucRows.push({ feature: k, name: ({ oiEarly20: "前20日持仓变化", oiStartPct: "期初持仓分位", oiYoy: "期初持仓同比 ★" })[k] || k, auc: v, early_mean: null, late_mean: null, category: "持仓" });
aucRows.push(
  { feature: "oiAtPeak", name: "高点持仓水位", auc: oi.atPeak.auc, early_mean: oi.atPeak.earlyAvg, late_mean: oi.atPeak.lateAvg, category: "持仓(事后)" },
  { feature: "caliber_yoy", name: "持仓同比(早>晚)", auc: dd.caliber.rows[0].auc, early_mean: dd.caliber.rows[0].early.avg, late_mean: dd.caliber.rows[0].late.avg, category: "持仓口径辨析" },
  { feature: "caliber_pct", name: "持仓历史分位(早>晚)", auc: dd.caliber.rows[1].auc, early_mean: dd.caliber.rows[1].early.avg, late_mean: dd.caliber.rows[1].late.avg, category: "持仓口径辨析" },
  { feature: "same_time_yoy", name: "顶部同日同比(伪信号)", auc: dd.sameTime.sameTimeYoy.auc, early_mean: dd.sameTime.sameTimeYoy.early.avg, late_mean: dd.sameTime.sameTimeYoy.late.avg, category: "持仓口径辨析" },
  { feature: "oi_peak_prog", name: "持仓峰进度(早>晚)", auc: dd.peakPos.aucOiProg, early_mean: dd.peakPos.early.oiProgAvg, late_mean: dd.peakPos.late.oiProgAvg, category: "持仓峰位" },
  { feature: "oi_peak_lag", name: "持仓峰-价格峰差(早>晚)", auc: dd.peakPos.aucLag, early_mean: dd.peakPos.early.lagAvg, late_mean: dd.peakPos.late.lagAvg, category: "持仓峰位" },
);
table("signal_auc", "信号判别力：各特征区分早/晚顶的 AUC（0.5=抛硬币）",
  [["feature", "TEXT"], ["name", "TEXT"], ["auc", "REAL"], ["early_mean", "REAL"], ["late_mean", "REAL"], ["category", "TEXT"]], aucRows);

// ========== 8. 期初价分位信号 ==========
const qs = RES.quantileSignal;
table("quantile_bands", "期初价历史分位分档 → 晚顶率与末涨",
  [["label", "TEXT"], ["n", "INTEGER"], ["late", "INTEGER"], ["early", "INTEGER"], ["late_rate", "REAL"], ["avg_end", "REAL"]],
  qs.bands.map((b) => ({ label: b.label, n: b.n, late: b.late, early: b.early, late_rate: b.lateRate, avg_end: b.avgEnd })));
table("quantile_by_oil", "期初价分位信号分品种验证",
  [["oil", "TEXT"], ["low_n", "INTEGER"], ["low_late", "INTEGER"], ["low_late_rate", "REAL"],
   ["high_n", "INTEGER"], ["high_late", "INTEGER"], ["high_late_rate", "REAL"]],
  Object.entries(qs.byOil).map(([oil, v]) => ({ oil, low_n: v.lowN, low_late: v.lowLate, low_late_rate: v.lowLateRate,
    high_n: v.highN, high_late: v.highLate, high_late_rate: v.highLateRate })));
table("signal_tests", "统计检验汇总：置换检验、留一验证与基线",
  [["test", "TEXT"], ["stat", "TEXT"], ["value", "REAL"], ["note", "TEXT"]],
  [
    { test: "期初价分位置换检验", stat: "p值", value: qs.permutation.pValue, note: `${qs.permutation.permutations} 次置换，差异 ${qs.permutation.diffPp}pp` },
    { test: "持仓同比置换检验", stat: "p值", value: oi.lifecycle.permutation.pValue, note: `${oi.lifecycle.permutation.permutations} 次置换，差异 ${oi.lifecycle.permutation.diffPp}pp` },
    { test: "期初价分位留一", stat: "命中", value: ef.loo.hits, note: `共 ${ef.loo.total} 例，基线 ${ef.loo.baseline ?? ef.baseline.hits}/${ef.baseline.total}` },
    { test: "持仓同比留一", stat: "命中", value: oi.lifecycle.loo.hits, note: `共 ${oi.lifecycle.loo.total} 例，基线 ${oi.lifecycle.baseline.hits}/${oi.lifecycle.baseline.total}` },
    { test: "持仓同比与年份秩相关", stat: "Spearman ρ", value: oi.lifecycle.yearRho, note: "越高提示体制混淆风险越大" },
    { test: "期初价分位 早顶均值", stat: "分位%", value: qs.earlyAvgQ, note: "" },
    { test: "期初价分位 晚顶均值", stat: "分位%", value: qs.lateAvgQ, note: "" },
  ]);

// ========== 9. 7→8 月跳涨 ==========
const mj = RES.monthJump;
table("month_jump", "09 合约 7 月末→8 月末涨幅（逐年，豆油/棕榈油）",
  [["year", "INTEGER"], ["soy_pct", "REAL"], ["palm_pct", "REAL"]],
  mj.years.map((y, i) => ({ year: y, soy_pct: mj.soy[i], palm_pct: mj.palm[i] })));

// ========== 10. 2705 预判 ==========
const fc = RES.forecast;
table("forecast_2705", "2705 合约形态预判：现价、历史分位、持仓代理与结论",
  [["symbol", "TEXT"], ["price", "REAL"], ["high", "REAL"], ["low", "REAL"], ["asof", "TEXT"],
   ["quantile", "INTEGER"], ["off_high", "REAL"], ["verdict", "TEXT"],
   ["oi", "REAL"], ["oi_prev", "REAL"], ["oi_yoy", "REAL"], ["oi_signal", "TEXT"], ["price_signal", "TEXT"]],
  ["Y2705", "P2705"].map((sym) => {
    const c = fc.contracts[sym], of = oi.forecast[sym], comb = oi.forecast.combined[sym];
    return { symbol: sym, price: c.price, high: c.high, low: c.low, asof: c.asof, quantile: c.quantile,
      off_high: c.offHigh, verdict: c.verdict, oi: of.oi, oi_prev: of.prevOi, oi_yoy: of.yoy,
      oi_signal: comb.oiSignal, price_signal: comb.priceSignal };
  }));
table("forecast_proxies", "2705 历史校准价：往年同期 05 合约价格",
  [["symbol", "TEXT"], ["proxy_year", "TEXT"], ["proxy_price", "REAL"]],
  ["Y2705", "P2705"].flatMap((sym) => Object.entries(fc.contracts[sym].proxies).map(([y, v]) => ({ symbol: sym, proxy_year: y, proxy_price: v }))));
const st = fc.structural;
table("structural_evolution", "05 合约形态演变（逐年早晚顶结构，体制切换依据）",
  [["oil", "TEXT"], ["year", "INTEGER"], ["tag", "TEXT"], ["pos", "INTEGER"], ["end", "REAL"]],
  st.years.flatMap((y, i) => [
    { oil: "豆油", year: y, tag: st.soy[i]?.tag, pos: st.soy[i]?.pos, end: st.soy[i]?.end },
    { oil: "棕榈油", year: y, tag: st.palm[i]?.tag, pos: st.palm[i]?.pos, end: st.palm[i]?.end },
  ]));

// ========== 11. 持仓生命周期曲线 ==========
table("oi_lifecycle_curve", "持仓生命周期曲线：窗口进度 0-100% 的平均持仓水位(起点=100)",
  [["progress", "INTEGER"], ["all", "REAL"], ["early", "REAL"], ["late", "REAL"]],
  oi.lifecycle.axis.map((p, i) => ({ progress: p, all: oi.lifecycle.all[i], early: oi.lifecycle.early[i], late: oi.lifecycle.late[i] })));

// ========== 12. 持仓双信号矩阵 ==========
table("oi_matrix", "双信号矩阵：期初价分位 × 期初持仓同比 → 晚顶率与末涨",
  [["price_band", "TEXT"], ["oi_band", "TEXT"], ["n", "INTEGER"], ["late", "INTEGER"],
   ["early", "INTEGER"], ["late_rate", "REAL"], ["avg_end", "REAL"], ["symbols", "TEXT"]],
  oi.matrix.map((m) => ({ price_band: m.q, oi_band: m.oi, n: m.n, late: m.late, early: m.early,
    late_rate: m.lateRate, avg_end: m.avgEnd, symbols: m.syms.join(" ") })));

// ========== 13. 持仓口径辨析 ==========
table("oi_caliber", "两个「历史同期」口径对比：同比 vs 历史分位",
  [["label", "TEXT"], ["early_n", "INTEGER"], ["early_avg", "REAL"], ["early_pos", "INTEGER"],
   ["late_n", "INTEGER"], ["late_avg", "REAL"], ["late_pos", "INTEGER"], ["auc", "REAL"], ["verdict", "TEXT"]],
  dd.caliber.rows.map((r) => ({ label: r.label, early_n: r.early.n, early_avg: r.early.avg, early_pos: r.early.pos,
    late_n: r.late.n, late_avg: r.late.avg, late_pos: r.late.pos, auc: r.auc, verdict: r.verdict })));
table("oi_caliber_buckets", "期初持仓历史分位分档 → 早顶率（分档不单调）",
  [["label", "TEXT"], ["n", "INTEGER"], ["early", "INTEGER"], ["early_rate", "REAL"]], dd.caliber.buckets);
table("oi_sametime", "顶部同日同比 vs 窗口起点同比（同刻口径为伪信号）",
  [["method", "TEXT"], ["early_n", "INTEGER"], ["early_avg", "REAL"], ["early_pos", "INTEGER"],
   ["late_n", "INTEGER"], ["late_avg", "REAL"], ["late_pos", "INTEGER"], ["auc", "REAL"]],
  [
    { method: "顶部同日 vs 去年同日(伪)", ...prefix(dd.sameTime.sameTimeYoy) },
    { method: "窗口起点 vs 去年起点(现用)", ...prefix(dd.sameTime.startYoy) },
  ]);
function prefix(s) { return { early_n: s.early.n, early_avg: s.early.avg, early_pos: s.early.pos, late_n: s.late.n, late_avg: s.late.avg, late_pos: s.late.pos, auc: s.auc }; }
table("oi_anomalies", "晚顶组同刻同比>100% 异常样本（分母坍缩演示）",
  [["symbol", "TEXT"], ["peak_date", "TEXT"], ["oi_now", "REAL"], ["oi_prev", "REAL"],
   ["yoy", "REAL"], ["self_peak_pct", "REAL"]],
  dd.sameTime.anomalies.map((a) => ({ symbol: a.sym, peak_date: a.peakDate, oi_now: a.oiNow, oi_prev: a.oiPrev, yoy: a.yoy, self_peak_pct: a.selfPeak })));
table("oi_peak_position", "持仓峰进度与持仓峰-价格峰先后（早/晚顶对比）",
  [["grp", "TEXT"], ["n", "INTEGER"], ["oi_prog_avg", "REAL"], ["oi_prog_med", "REAL"],
   ["price_prog_avg", "REAL"], ["lag_avg", "REAL"], ["lag_later", "INTEGER"]],
  [
    { grp: "早顶型", ...dd.peakPos.early },
    { grp: "晚顶型", ...dd.peakPos.late },
  ]);

// ========== 14. 持仓峰后减仓与价格走势 ==========
const dec = RES.oiDecline;
const stat = (s) => ({ n: s.n, down: s.down, down_rate: s.downRate, avg: s.avg, med: s.med });

table("oi_decline_horizon", "持仓峰后 T+N 价格表现（相对峰日收盘，分品种/合计）",
  [["t_days", "INTEGER"], ["oil", "TEXT"], ["n", "INTEGER"], ["down", "INTEGER"],
   ["down_rate", "REAL"], ["avg_pct", "REAL"], ["med_pct", "REAL"]],
  dec.horizons.flatMap((h) => [
    { t_days: h.n, oil: "豆油", ...stat(h.soy) },
    { t_days: h.n, oil: "棕榈油", ...stat(h.palm) },
    { t_days: h.n, oil: "合计", ...stat(h.all) },
  ]));

table("oi_decline_by_contract", "持仓峰后价格表现按品种×合约细分（T+20/T+40）",
  [["t_days", "INTEGER"], ["oil", "TEXT"], ["contract", "TEXT"], ["n", "INTEGER"],
   ["down", "INTEGER"], ["down_rate", "REAL"], ["avg_pct", "REAL"], ["med_pct", "REAL"]],
  dec.byContract.flatMap((h) => {
    const map = { "01": ["豆油", h.soy01], "05": ["豆油", h.soy05], "09": ["豆油", h.soy09],
      "p01": ["棕榈油", h.palm01], "p05": ["棕榈油", h.palm05], "p09": ["棕榈油", h.palm09] };
    return Object.entries(map).map(([k, [oil, s]]) => ({ t_days: h.n, oil, contract: k.replace("p", ""), ...stat(s) }));
  }));

table("oi_decline_depth", "持仓自峰顶减仓 X% 时的价格表现（跌幅集中在减仓早期）",
  [["drop_pct", "INTEGER"], ["oil", "TEXT"], ["n", "INTEGER"], ["down", "INTEGER"],
   ["down_rate", "REAL"], ["avg_pct", "REAL"], ["med_pct", "REAL"]],
  dec.drops.flatMap((d) => [
    { drop_pct: d.drop, oil: "豆油", ...stat(d.soy) },
    { drop_pct: d.drop, oil: "棕榈油", ...stat(d.palm) },
  ]));

table("oi_decline_event_path", "事件研究价格路径：持仓峰=100，峰前后交易日 -30~+60",
  [["oil", "TEXT"], ["day_from_peak", "INTEGER"], ["price_norm", "REAL"]],
  [...dec.path.soy.map(([d, v]) => ({ oil: "豆油", day_from_peak: d, price_norm: v })),
   ...dec.path.palm.map(([d, v]) => ({ oil: "棕榈油", day_from_peak: d, price_norm: v }))]);

table("oi_decline_timing", "日度减仓择时检验：减仓日 vs 增仓日后续收益（AUC≈0.5=无择时价值）",
  [["future_days", "INTEGER"], ["oil", "TEXT"], ["dec_n", "INTEGER"], ["inc_n", "INTEGER"],
   ["dec_avg_pct", "REAL"], ["inc_avg_pct", "REAL"], ["auc", "REAL"]],
  dec.timing.flatMap((tm) => [
    { future_days: tm.k, oil: "豆油", dec_n: tm.soy.decN, inc_n: tm.soy.incN, dec_avg_pct: tm.soy.decAvg, inc_avg_pct: tm.soy.incAvg, auc: tm.soy.auc },
    { future_days: tm.k, oil: "棕榈油", dec_n: tm.palm.decN, inc_n: tm.palm.incN, dec_avg_pct: tm.palm.decAvg, inc_avg_pct: tm.palm.incAvg, auc: tm.palm.auc },
    { future_days: tm.k, oil: "合计", dec_n: tm.all.decN, inc_n: tm.all.incN, dec_avg_pct: tm.all.decAvg, inc_avg_pct: tm.all.incAvg, auc: tm.all.auc },
  ]));

table("oi_decline_current", "当前进行中合约的持仓峰定位（Y2701/P2701，不计入历史统计）",
  [["symbol", "TEXT"], ["peak_date", "TEXT"], ["peak_progress", "REAL"], ["after_days", "INTEGER"],
   ["oi_peak", "REAL"], ["oi_now", "REAL"], ["declined_pct", "REAL"], ["price_from_peak_pct", "REAL"]],
  dec.current.map((c) => ({ symbol: c.sym, peak_date: c.peakDate, peak_progress: c.progress, after_days: c.after,
    oi_peak: c.oiPeak, oi_now: c.oiNow, declined_pct: c.declined, price_from_peak_pct: c.priceFromPeak })));

table("oi_decline_similar", "当前合约的历史相似案例（同品种、持仓峰进度<30%）",
  [["current_sym", "TEXT"], ["sym", "TEXT"], ["peak_date", "TEXT"], ["peak_progress", "REAL"],
   ["px20_pct", "REAL"], ["px40_pct", "REAL"]],
  dec.current.flatMap((c) => c.similar.map((s) => ({ current_sym: c.sym, sym: s.sym, peak_date: s.date,
    peak_progress: s.progress, px20_pct: s.px20, px40_pct: s.px40 }))));

// ========== 15. 例外样本 ==========
table("exceptions", "例外样本：与整体规律相反的合约（用于稳健性核查）",
  [["symbol", "TEXT"], ["quantile", "REAL"], ["tag", "TEXT"], ["peak", "REAL"], ["end", "REAL"]],
  qs.exceptions.map((e) => ({ symbol: e.sym, quantile: e.q, tag: e.tag, peak: e.peak, end: e.end })));

// ========== 16. 中粮期货席位研究 ==========
if (SEAT) {
  const stateLabel = Object.fromEntries(SEAT.patterns.states.map((s) => [s.key, s.shortLabel]));
  table("seat_daily", "中粮席位研究逐日面板：主力价、净空规模、20日加空、规模水位、加空速度、未来20日与状态",
    [["trade_date", "TEXT"], ["main_contract", "TEXT"], ["price", "REAL"], ["net_short", "REAL"],
     ["d20", "REAL"], ["lvl", "REAL"], ["spd", "REAL"], ["future20", "REAL"], ["state", "TEXT"]],
    SEAT.series.dates.map((d, i) => ({
      trade_date: d, main_contract: SEAT.series.mainContract[i], price: num(SEAT.series.price[i]),
      net_short: num(SEAT.series.net[i]), d20: num(SEAT.series.d20[i]), lvl: num(SEAT.series.lvl[i]),
      spd: num(SEAT.series.spd[i]), future20: num(SEAT.series.future20[i]),
      state: SEAT.series.state[i] == null ? null : stateLabel[SEAT.series.state[i]] || "其他",
    })));

  table("seat_monthly", "中粮席位月度持仓：空单/多单合计与净持仓（多−空，负数为净空）",
    [["month", "TEXT"], ["short_total", "REAL"], ["long_total", "REAL"], ["net_position", "REAL"]],
    SEAT.structure.monthly.map((m) => ({ month: m.month, short_total: num(m.short), long_total: num(m.long), net_position: num(m.net) })));

  table("seat_contracts", "中粮席位分合约概览（有中粮持仓记录的合约）：存续区间、最新持仓、空单峰值与建仓/见顶后涨跌",
    [["contract", "TEXT"], ["first_date", "TEXT"], ["last_date", "TEXT"], ["days", "INTEGER"],
     ["last_short", "REAL"], ["last_long", "REAL"], ["last_net", "REAL"], ["peak_short", "REAL"],
     ["peak_short_date", "TEXT"], ["build_pct", "REAL"], ["after_pct", "REAL"], ["is_main_ever", "INTEGER"]],
    SEAT.contracts.map((c) => ({
      contract: c.contract, first_date: c.firstDate, last_date: c.lastDate, days: c.days,
      last_short: num(c.lastShort), last_long: num(c.lastLong), last_net: num(c.lastNet),
      peak_short: num(c.peakShort), peak_short_date: c.peakShortDate,
      build_pct: num(c.buildPct), after_pct: num(c.afterPct), is_main_ever: c.isMainEver,
    })));

  table("seat_05_table", "六个 05 合约建仓期与见顶后表现（建仓起点=空单首次≥5000手）",
    [["symbol", "TEXT"], ["start_date", "TEXT"], ["peak_date", "TEXT"], ["peak_short", "REAL"],
     ["build_pct", "REAL"], ["after_pct", "REAL"], ["is_current", "INTEGER"], ["last_date", "TEXT"]],
    SEAT.contracts05.map((c) => ({
      symbol: c.sym, start_date: c.startDate, peak_date: c.peakDate, peak_short: num(c.peakShort),
      build_pct: num(c.buildPct), after_pct: num(c.afterPct), is_current: c.isCurrent ? 1 : 0, last_date: c.lastDate,
    })));

  table("seat_state_stats", "三种状态统计：样本交易日数、未来20日平均涨跌、胜率与分段数",
    [["state_key", "INTEGER"], ["label", "TEXT"], ["days", "INTEGER"], ["segments", "INTEGER"],
     ["avg_future20", "REAL"], ["win_rate", "REAL"], ["note", "TEXT"]],
    SEAT.patterns.states.map((s) => ({
      state_key: s.key, label: s.label, days: s.days, segments: s.segments,
      avg_future20: num(s.avgFuture20), win_rate: num(s.winRate), note: s.desc,
    })));

  table("seat_quantile_groups", "全合约净空 20 日加空速度五分组：同期与未来 20 日涨跌",
    [["grp", "TEXT"], ["n", "INTEGER"], ["past20_pct", "REAL"], ["future20_pct", "REAL"]],
    SEAT.patterns.quantileGroups.map((g) => ({ grp: g.label, n: g.n, past20_pct: num(g.past20), future20_pct: num(g.future20) })));

  const shareRows = [];
  for (let i = 0; i < SEAT.share.dates.length; i++) {
    for (const s of SEAT.share.series) {
      if (s.values[i] != null) shareRows.push({ trade_date: SEAT.share.dates[i], contract: s.sym, share_pct: num(s.values[i]) });
    }
  }
  table("seat_share", "中粮空单占前 20 名会员空单合计比重（%，近 100 个席位交易日）",
    [["trade_date", "TEXT"], ["contract", "TEXT"], ["share_pct", "REAL"]], shareRows);

  const cur = SEAT.patterns.current;
  table("seat_summary", "中粮席位研究关键读数：最新净空、峰值、当前状态与相关性",
    [["metric", "TEXT"], ["value", "TEXT"], ["note", "TEXT"]],
    [
      { metric: "最新合计净空", value: `${cur.netWan} 万手`, note: `${cur.date} · 规模水位 ${cur.lvlPct} 分位 · 加空速度 ${cur.spdPct} 分位` },
      { metric: "当前状态", value: cur.stateLabel, note: cur.stateDesc },
      { metric: "五年空单峰值", value: `${SEAT.summary.peakShort.wan} 万手`, note: SEAT.summary.peakShort.date },
      { metric: "净空最深", value: `${Math.abs(SEAT.summary.peakNet.wan).toFixed(1)} 万手`, note: SEAT.summary.peakNet.date },
      { metric: "20日加空 × 同期涨跌", value: String(SEAT.patterns.corr.d20Past20), note: "相关系数（原始数据复算，已订正原报告符号）" },
      { metric: "20日加空 × 未来20日涨跌", value: String(SEAT.patterns.corr.d20Future20), note: "相关系数" },
      { metric: "全样本未来20日平均", value: `${SEAT.patterns.baseline.avgFuture20}%`, note: `${SEAT.patterns.baseline.n} 个有效交易日` },
      { metric: "样本区间", value: `${SEAT.sample.start} — ${SEAT.sample.end}`, note: `${SEAT.sample.contracts} 个合约 / ${SEAT.sample.contractDays} 个合约-交易日` },
    ]);
}

// ========== 17. 油脂市场扩展数据（免费公开源） ==========
if (EXTRAS) {
  const w = EXTRAS.warehouse;
  if (w?.dates?.length) {
    table("warehouse_receipts", "大商所注册仓单（手）：豆油(Y) / 棕榈油(P) / 豆粕(M) 每日注册仓单量",
      [["trade_date", "TEXT"], ["y_lots", "REAL"], ["p_lots", "REAL"], ["m_lots", "REAL"]],
      w.dates.map((d, i) => ({ trade_date: d, y_lots: num(w.Y?.[i]), p_lots: num(w.P?.[i]), m_lots: num(w.M?.[i]) })));
  }
  const sp = EXTRAS.spreads;
  if (sp?.dates?.length) {
    table("spreads_daily", "豆油/棕榈油/豆粕 2705 收盘与豆棕价差、油粕比（近 120 个交易日）",
      [["trade_date", "TEXT"], ["y_close", "REAL"], ["p_close", "REAL"], ["m_close", "REAL"], ["yp_spread", "REAL"], ["ym_ratio", "REAL"]],
      sp.dates.map((d, i) => ({
        trade_date: d, y_close: num(sp.Y?.[i]), p_close: num(sp.P?.[i]), m_close: num(sp.M?.[i]),
        yp_spread: num(sp.yp?.[i]), ym_ratio: num(sp.ym?.[i]),
      })));
  }
  const ts = EXTRAS.termStructure;
  if (ts) {
    const rows = [];
    for (const [variety, arr] of [["豆油", ts.Y ?? []], ["棕榈油", ts.P ?? []]]) {
      for (const p of arr) {
        rows.push({ variety, contract: p.sym, trade_date: ts.date, price: num(p.price), chg_pct: num(p.chgPct), oi: num(p.oi), volume: num(p.volume) });
      }
    }
    table("term_structure", "豆油 / 棕榈油期限结构：全部活跃月份最新收盘、涨跌幅、持仓与成交",
      [["variety", "TEXT"], ["contract", "TEXT"], ["trade_date", "TEXT"], ["price", "REAL"], ["chg_pct", "REAL"], ["oi", "REAL"], ["volume", "REAL"]],
      rows);
  }
  const st = EXTRAS.seatTop20;
  if (st) {
    const rows = [];
    for (const [sym, obj] of Object.entries(st)) {
      (obj.dates ?? []).forEach((d, i) => {
        rows.push({ sym, trade_date: d, long_total: num(obj.long?.[i]), short_total: num(obj.short?.[i]), net_position: num(obj.net?.[i]) });
      });
    }
    table("seat_top20_net", "前 20 名会员净持仓（多单合计−空单合计，正数为净多、负数为净空）：Y2705 / P2705 / M2705",
      [["sym", "TEXT"], ["trade_date", "TEXT"], ["long_total", "REAL"], ["short_total", "REAL"], ["net_position", "REAL"]],
      rows);
  }
}

// ========== 18. 棕榈油外资席位研究（摩根大通 / 高盛） ==========
if (PALM_SEAT) {
  const H = PALM_SEAT.history;
  const PS = PALM_SEAT;

  table(
    "palm_seat_daily",
    "棕榈油外资席位逐日面板：主力价、摩根/高盛/中粮多空、净空（空−多）、空单占前20比重与20日净空变化",
    [
      ["trade_date", "TEXT"], ["main_contract", "TEXT"], ["price", "REAL"],
      ["jpm_long", "REAL"], ["jpm_short", "REAL"], ["jpm_net_short", "REAL"], ["jpm_share_short_pct", "REAL"], ["jpm_d20", "REAL"],
      ["gs_long", "REAL"], ["gs_short", "REAL"], ["gs_net_short", "REAL"], ["gs_share_short_pct", "REAL"], ["gs_d20", "REAL"],
      ["cofco_long", "REAL"], ["cofco_short", "REAL"], ["cofco_net_short", "REAL"], ["cofco_share_short_pct", "REAL"],
      ["price_ret1", "REAL"], ["price_p20", "REAL"], ["price_f20", "REAL"],
    ],
    H.dates.map((d, i) => ({
      trade_date: d, main_contract: H.main[i], price: num(H.price[i]),
      jpm_long: num(H.jpm.long[i]), jpm_short: num(H.jpm.short[i]), jpm_net_short: num(H.jpm.net[i]),
      jpm_share_short_pct: num(H.jpm.shareS[i]), jpm_d20: num(H.jpm.d20[i]),
      gs_long: num(H.gs.long[i]), gs_short: num(H.gs.short[i]), gs_net_short: num(H.gs.net[i]),
      gs_share_short_pct: num(H.gs.shareS[i]), gs_d20: num(H.gs.d20[i]),
      cofco_long: num(H.cofco.long[i]), cofco_short: num(H.cofco.short[i]), cofco_net_short: num(H.cofco.net[i]),
      cofco_share_short_pct: num(H.cofco.shareS[i]),
      price_ret1: num(H.ret1[i]), price_p20: num(H.p20[i]), price_f20: num(H.f20[i]),
    }))
  );

  const corrRows = [];
  for (const [k, c] of Object.entries(PS.correlations)) {
    corrRows.push({
      member: PS.members[k]?.name || k, level_price: num(c.levelPrice), level_p20: num(c.levelP20), level_f20: num(c.levelF20),
      d1_ret1: num(c.d1Ret1), d5_p5: num(c.d5P5), d5_f5: num(c.d5F5), d20_p20: num(c.d20P20), d20_f20: num(c.d20F20),
      n_d20_p20: c.n?.d20P20 ?? null, n_d20_f20: c.n?.d20F20 ?? null,
    });
  }
  table(
    "palm_seat_corr",
    "棕榈油外资席位相关性汇总：净空水平/变化与价格（同期、过去、未来）的 Pearson 相关",
    [
      ["member", "TEXT"], ["level_price", "REAL"], ["level_p20", "REAL"], ["level_f20", "REAL"],
      ["d1_ret1", "REAL"], ["d5_p5", "REAL"], ["d5_f5", "REAL"], ["d20_p20", "REAL"], ["d20_f20", "REAL"],
      ["n_d20_p20", "INTEGER"], ["n_d20_f20", "INTEGER"],
    ],
    corrRows
  );

  // 补充口径：只看单边空单（不扣多单）的相关性对照
  const shortCorrRows = [];
  for (const [k, c] of Object.entries(PS.correlations)) {
    if (!c.short) continue;
    shortCorrRows.push({
      member: PS.members[k]?.name || k,
      level_p20: num(c.short.levelP20), level_f20: num(c.short.levelF20),
      d5_p5: num(c.short.d5P5), d20_p20: num(c.short.d20P20), d20_f20: num(c.short.d20F20),
      n_d5_p5: c.short.n?.d5P5 ?? null, n_d20_p20: c.short.n?.d20P20 ?? null,
    });
  }
  table(
    "palm_seat_short_corr",
    "棕榈油外资席位补充口径：单边空单（剔除多单）水平/5日、20日变化与价格的 Pearson 相关",
    [
      ["member", "TEXT"], ["level_p20", "REAL"], ["level_f20", "REAL"], ["d5_p5", "REAL"],
      ["d20_p20", "REAL"], ["d20_f20", "REAL"], ["n_d5_p5", "INTEGER"], ["n_d20_p20", "INTEGER"],
    ],
    shortCorrRows
  );

  const yearlyRows = [];
  for (const y of PS.yearly) {
    for (const k of ["jpm", "gs", "cofco"]) {
      yearlyRows.push({
        member: PS.members[k]?.name || k, year: Number(y.year),
        corr_p20: num(y[k].p20), corr_f20: num(y[k].f20), n: y[k].n ?? null,
      });
    }
  }
  table(
    "palm_seat_yearly",
    "棕榈油外资席位分年度相关：20日净空变化 vs 同期/未来20日涨跌（2021 年仅 3 个有效交易日）",
    [["member", "TEXT"], ["year", "INTEGER"], ["corr_p20", "REAL"], ["corr_f20", "REAL"], ["n", "INTEGER"]],
    yearlyRows
  );

  const groupRows = [];
  for (const [k, arr] of Object.entries(PS.groups)) {
    for (const g of arr) {
      groupRows.push({
        member: PS.members[k]?.name || k, grp: g.label, grp_key: g.key, n: g.n,
        past20_pct: num(g.past20), future20_pct: num(g.future20), win_rate: num(g.winRate), avg_d20_wan: num(g.avgD20Wan),
      });
    }
  }
  table(
    "palm_seat_groups",
    "棕榈油外资席位五分组：按20日净空变化五等分后的过去/未来20日平均涨跌与胜率",
    [["member", "TEXT"], ["grp", "TEXT"], ["grp_key", "INTEGER"], ["n", "INTEGER"], ["past20_pct", "REAL"],
     ["future20_pct", "REAL"], ["win_rate", "REAL"], ["avg_d20_wan", "REAL"]],
    groupRows
  );

  const zoneRows = [];
  for (const [k, z] of Object.entries(PS.levelZones)) {
    for (const [zone, label] of [["high", "高水位(>=80%)"], ["low", "低水位(<30%)"], ["baseline", "全样本基线"]]) {
      zoneRows.push({
        member: PS.members[k]?.name || k, zone: label, days: z[zone].days,
        avg_future20: num(z[zone].avgFuture20), win_rate: num(z[zone].winRate),
      });
    }
  }
  table(
    "palm_seat_zones",
    "棕榈油外资席位净空水位分档：250日分位≥80% / <30% / 全样本 之后未来20日平均涨跌与胜率",
    [["member", "TEXT"], ["zone", "TEXT"], ["days", "INTEGER"], ["avg_future20", "REAL"], ["win_rate", "REAL"]],
    zoneRows
  );

  const currentRows = Object.entries(PS.current.members).map(([k, m]) => ({
    member: PS.members[k]?.name || k, trade_date: PS.current.date, long: m.long, short: m.short, net_short: m.netShort,
    net_short_wan: num(m.netShortWan), lvl_pct_250: num(m.lvlPct), lvl_pct_full: num(m.lvlPctFull),
    d1: m.d1, d5: m.d5, d20: m.d20, share_short_pct: num(m.shareShortPct), share_long_pct: num(m.shareLongPct),
    peak_net_short: PS.summary.members[k]?.peakNetShort ?? null, peak_net_short_date: PS.summary.members[k]?.peakNetShortDate ?? null,
    peak_short: PS.summary.members[k]?.peakShort ?? null, peak_short_date: PS.summary.members[k]?.peakShortDate ?? null,
  }));
  table(
    "palm_seat_current",
    "棕榈油外资席位最新读数：多空持仓、净空、水位分位、近1/5/20日变化、占前20空单比重与历史峰值",
    [["member", "TEXT"], ["trade_date", "TEXT"], ["long", "REAL"], ["short", "REAL"], ["net_short", "REAL"],
     ["net_short_wan", "REAL"], ["lvl_pct_250", "REAL"], ["lvl_pct_full", "REAL"], ["d1", "REAL"], ["d5", "REAL"],
     ["d20", "REAL"], ["share_short_pct", "REAL"], ["share_long_pct", "REAL"], ["peak_net_short", "REAL"],
     ["peak_net_short_date", "TEXT"], ["peak_short", "REAL"], ["peak_short_date", "TEXT"]],
    currentRows
  );

  table(
    "palm_seat_contracts",
    "棕榈油外资席位最新交易日分合约明细：P01/05/09 上摩根、高盛、中粮多空与前20合计、占前20空单比重",
    [["contract", "TEXT"], ["trade_date", "TEXT"], ["jpm_long", "REAL"], ["jpm_short", "REAL"], ["gs_long", "REAL"],
     ["gs_short", "REAL"], ["cofco_long", "REAL"], ["cofco_short", "REAL"], ["top20_long", "REAL"], ["top20_short", "REAL"],
     ["jpm_share_short_pct", "REAL"], ["gs_share_short_pct", "REAL"]],
    PS.latestContracts.map((c) => ({ ...c }))
  );

  const rollRows = [];
  for (let i = 0; i < PS.rolling.dates.length; i++) {
    const j = PS.rolling.jpm[i], g = PS.rolling.gs[i], cf = PS.rolling.cofco[i];
    if (j == null && g == null && cf == null) continue;
    rollRows.push({ trade_date: PS.rolling.dates[i], jpm_corr: num(j), gs_corr: num(g), cofco_corr: num(cf) });
  }
  table(
    "palm_seat_rolling",
    "棕榈油外资席位250日滚动相关：20日净空变化 vs 同期20日涨跌（含中粮对照）",
    [["trade_date", "TEXT"], ["jpm_corr", "REAL"], ["gs_corr", "REAL"], ["cofco_corr", "REAL"]],
    rollRows
  );

  const hl = PS.highlight;
  table(
    "palm_seat_summary",
    "棕榈油外资席位研究关键读数：样本、最新净空与占比、二十年相关、水位分档",
    [["metric", "TEXT"], ["value", "TEXT"], ["note", "TEXT"]],
    [
      { metric: "样本区间", value: `${PS.sample.start} — ${PS.sample.end}`, note: `${PS.sample.contracts} 个合约 / ${PS.sample.contractDays} 个合约-交易日 / ${PS.sample.tradingDays} 个有效交易日` },
      { metric: "摩根最新净空", value: `${hl.jpmNetShortWan} 万手`, note: `${hl.date} · 250日水位 ${hl.jpmLvlPct}%` },
      { metric: "高盛最新净空", value: `${hl.gsNetShortWan} 万手`, note: `${hl.date} · 250日水位 ${hl.gsLvlPct}%` },
      { metric: "两家合计净空", value: `${hl.combinedNetShortWan} 万手`, note: `占前20空单 ${hl.combinedShareShortPct}%` },
      { metric: "20日净空变化 × 同期20日（摩根）", value: String(PS.correlations.jpm.d20P20), note: "相关系数；负=涨时减空" },
      { metric: "20日净空变化 × 未来20日（摩根）", value: String(PS.correlations.jpm.d20F20), note: "相关系数，接近 0" },
      { metric: "20日净空变化 × 同期20日（高盛）", value: String(PS.correlations.gs.d20P20), note: "相关系数；负=涨时减空" },
      { metric: "20日净空变化 × 未来20日（高盛）", value: String(PS.correlations.gs.d20F20), note: "相关系数，接近 0" },
      { metric: "全样本未来20日平均（基线）", value: `${PS.levelZones.jpm.baseline.avgFuture20}%`, note: `胜率 ${PS.levelZones.jpm.baseline.winRate}% · ${PS.levelZones.jpm.baseline.days} 天` },
      { metric: "01/05/09 持仓覆盖率", value: `${PS.sample.oiCoverageLatestPct}%`, note: `最新交易日；样本均值 ${PS.sample.oiCoverageAvgPct}%` },
      ...(PS.deviation ? (() => {
        const dv = PS.deviation;
        const { jpm, gs, comb } = dv.members;
        return [
          { metric: "净空单偏离度 z（摩根 / 高盛 / 合计）", value: `${jpm.latest.z} / ${gs.latest.z} / ${comb.latest.z}`, note: `${dv.window}日均值±${dv.k}σ 轨道 · ${jpm.latest.date}；z≥+2 上轨外（净空拥挤）· z≤−2 下轨外（净空极低）` },
          { metric: "轨道读数（摩根 净空 / 中轨 / 上轨 / 下轨，手）", value: `${jpm.latest.net} / ${jpm.latest.mid} / ${jpm.latest.upper} / ${jpm.latest.lower}`, note: `摩根大通；当前 zone=${jpm.latest.zone}` },
          { metric: "轨道读数（高盛 净空 / 中轨 / 上轨 / 下轨，手）", value: `${gs.latest.net} / ${gs.latest.mid} / ${gs.latest.upper} / ${gs.latest.lower}`, note: `高盛；当前 zone=${gs.latest.zone}` },
          { metric: "偏离度基线（全样本 / 未来20日）", value: `|f20| ${dv.baseline.absF20}% · ER ${dv.baseline.er20} · 胜率 ${dv.baseline.winRate}%`, note: `样本 ${dv.baseline.n} 天；ER = 未来20日趋势效率` },
          { metric: "上轨外 z≥+2 之后（合计净空）", value: `|f20| ${comb.zones.above.absF20}% · ER ${comb.zones.above.er20} · 平均 ${comb.zones.above.avgF20}%`, note: `常态 |z|<0.5：|f20| ${comb.tiers[0].absF20}% · ER ${comb.tiers[0].er20}；Δ|f20| ${comb.bootstrap.above.abs.diff} CI [${comb.bootstrap.above.abs.ciLow}, ${comb.bootstrap.above.abs.ciHigh}] · ΔER ${comb.bootstrap.above.er.diff}` },
          { metric: "下轨外 z≤−2 之后（合计净空）", value: `平均 ${comb.zones.below.avgF20}% · 胜率 ${comb.zones.below.winRate}% · |f20| ${comb.zones.below.absF20}% · ER ${comb.zones.below.er20}`, note: `n=${comb.zones.below.n}；净空极低后偏反弹修复，ER 不高于基线 ${dv.baseline.er20}` },
          { metric: "极端偏离 |z|≥2 vs 常态 |z|<0.5（摩根）", value: `Δ|f20| ${jpm.bootstrap.ext.abs.diff}% · ΔER ${jpm.bootstrap.ext.er.diff}`, note: `Δ|f20| CI [${jpm.bootstrap.ext.abs.ciLow}, ${jpm.bootstrap.ext.abs.ciHigh}] · ΔER CI [${jpm.bootstrap.ext.er.ciLow}, ${jpm.bootstrap.ext.er.ciHigh}]` },
        ];
      })() : []),
    ]
  );

  // ---- 净空单偏离度（均值 ± 2σ 轨道）与未来趋势 ----
  if (PS.deviation) {
    const dv = PS.deviation;
    const bandTierRows = [];
    const bandZoneRows = [];
    const bandTestRows = [];
    for (const m of Object.values(dv.members)) {
      for (const t of m.tiers) {
        bandTierRows.push({
          member: m.key, member_name: m.name, tier: t.key, tier_label: t.label, n: t.n,
          avg_f20_pct: num(t.avgF20), abs_f20_pct: num(t.absF20), med_abs_f20_pct: num(t.medAbsF20),
          er20: num(t.er20), win_rate: num(t.winRate),
        });
      }
      for (const z of Object.values(m.zones)) {
        bandZoneRows.push({
          member: m.key, member_name: m.name, zone: z.key, zone_label: z.label, n: z.n,
          avg_f20_pct: num(z.avgF20), abs_f20_pct: num(z.absF20), med_abs_f20_pct: num(z.medAbsF20),
          er20: num(z.er20), win_rate: num(z.winRate),
        });
      }
      for (const [compare, label] of [["ext", "|z|≥2 vs |z|<0.5"], ["above", "z≥+2 上轨外 vs |z|<0.5"], ["below", "z≤−2 下轨外 vs |z|<0.5"]]) {
        const bs = m.bootstrap[compare];
        const off = m.offsets[compare];
        const ep = compare === "ext" ? m.episodes.extreme2 : compare === "above" ? m.episodes.above2 : m.episodes.below2;
        for (const [metricKey, metricLabel] of [["abs", "未来20日绝对涨跌 |f20|"], ["er", "未来20日趋势效率 ER"]]) {
          bandTestRows.push({
            member: m.key, member_name: m.name, compare, compare_label: label, metric: metricLabel,
            diff: num(bs[metricKey].diff), ci_low: num(bs[metricKey].ciLow), ci_high: num(bs[metricKey].ciHigh),
            n_extreme: bs[metricKey].nExtreme, n_calm: bs[metricKey].nCalm,
            offsets_usable: off.usable, offsets_higher: metricKey === "abs" ? off.absHigher : off.erHigher,
            episodes: ep.episodes, episode_days: ep.days,
          });
        }
      }
    }
    table(
      "palm_seat_short_band",
      "棕榈油外资席位净空单（空单−多单）轨道偏离度分档（20日均值±2σ，|z|<0.5 / 0.5-1 / 1-1.5 / 1.5-2 / ≥2）之下未来20日平均/中位绝对涨跌、趋势效率ER与胜率",
      [["member", "TEXT"], ["member_name", "TEXT"], ["tier", "TEXT"], ["tier_label", "TEXT"], ["n", "INTEGER"],
       ["avg_f20_pct", "REAL"], ["abs_f20_pct", "REAL"], ["med_abs_f20_pct", "REAL"], ["er20", "REAL"], ["win_rate", "REAL"]],
      bandTierRows
    );
    table(
      "palm_seat_short_band_zones",
      "棕榈油外资席位净空单（空单−多单）轨道分区：上轨外 z≥+2（净空拥挤）/ 轨内 −2<z<+2 / 下轨外 z≤−2（净空极低）之下未来20日平均涨跌、绝对涨跌、趋势效率ER与胜率",
      [["member", "TEXT"], ["member_name", "TEXT"], ["zone", "TEXT"], ["zone_label", "TEXT"], ["n", "INTEGER"],
       ["avg_f20_pct", "REAL"], ["abs_f20_pct", "REAL"], ["med_abs_f20_pct", "REAL"], ["er20", "REAL"], ["win_rate", "REAL"]],
      bandZoneRows
    );
    table(
      "palm_seat_short_band_tests",
      "棕榈油外资席位净空单（空单−多单）轨道偏离度稳健性：极端/上轨外/下轨外 vs 常态|z|<0.5 的未来20日绝对涨跌/趋势效率差，20日块自助法（2000次）95%置信区间与20个步长子样本胜出数",
      [["member", "TEXT"], ["member_name", "TEXT"], ["compare", "TEXT"], ["compare_label", "TEXT"], ["metric", "TEXT"],
       ["diff", "REAL"], ["ci_low", "REAL"], ["ci_high", "REAL"], ["n_extreme", "INTEGER"], ["n_calm", "INTEGER"],
       ["offsets_usable", "INTEGER"], ["offsets_higher", "INTEGER"], ["episodes", "INTEGER"], ["episode_days", "INTEGER"]],
      bandTestRows
    );
    const bandDailyRows = dv.series.dates.map((d, i) => ({
      trade_date: d,
      jpm_net: num(dv.series.jpm_net[i]), jpm_mid: num(dv.series.jpm_mid[i]), jpm_upper: num(dv.series.jpm_upper[i]), jpm_lower: num(dv.series.jpm_lower[i]), jpm_z: num(dv.series.jpm_z[i]),
      gs_net: num(dv.series.gs_net[i]), gs_mid: num(dv.series.gs_mid[i]), gs_upper: num(dv.series.gs_upper[i]), gs_lower: num(dv.series.gs_lower[i]), gs_z: num(dv.series.gs_z[i]),
      comb_net: num(dv.series.comb_net[i]), comb_mid: num(dv.series.comb_mid[i]), comb_upper: num(dv.series.comb_upper[i]), comb_lower: num(dv.series.comb_lower[i]), comb_z: num(dv.series.comb_z[i]),
      fwd_abs20_pct: num(dv.series.fwdAbs20[i]), fwd_er20: num(dv.series.er20[i]),
    }));
    table(
      "palm_seat_short_band_daily",
      "棕榈油外资席位逐日净空单（空单−多单）、20日均值中轨、±2σ上下轨、偏离度z 与未来20日绝对涨跌、趋势效率ER",
      [["trade_date", "TEXT"],
       ["jpm_net", "REAL"], ["jpm_mid", "REAL"], ["jpm_upper", "REAL"], ["jpm_lower", "REAL"], ["jpm_z", "REAL"],
       ["gs_net", "REAL"], ["gs_mid", "REAL"], ["gs_upper", "REAL"], ["gs_lower", "REAL"], ["gs_z", "REAL"],
       ["comb_net", "REAL"], ["comb_mid", "REAL"], ["comb_upper", "REAL"], ["comb_lower", "REAL"], ["comb_z", "REAL"],
       ["fwd_abs20_pct", "REAL"], ["fwd_er20", "REAL"]],
      bandDailyRows
    );
    const bandWindowRows = [];
    for (const r of dv.robustness) {
      for (const k of ["jpm", "gs", "comb"]) {
        const x = r[k];
        bandWindowRows.push({
          window: r.window, member: k, member_name: dv.members[k].name,
          above_n: x.above.n, above_abs_f20_pct: num(x.above.absF20), above_er20: num(x.above.er20), above_avg_f20_pct: num(x.above.avgF20), above_win_rate: num(x.above.winRate),
          below_n: x.below.n, below_abs_f20_pct: num(x.below.absF20), below_er20: num(x.below.er20), below_avg_f20_pct: num(x.below.avgF20), below_win_rate: num(x.below.winRate),
          calm_n: x.calm.n, calm_abs_f20_pct: num(x.calm.absF20), calm_er20: num(x.calm.er20), calm_avg_f20_pct: num(x.calm.avgF20), calm_win_rate: num(x.calm.winRate),
        });
      }
    }
    table(
      "palm_seat_short_band_windows",
      "棕榈油外资席位净空单（空单−多单）轨道偏离度多窗口稳健性（20/60/120/250日均值±2σ）：上轨外、下轨外、常态|z|<0.5 之下未来20日绝对涨跌、平均涨跌、趋势效率ER与胜率",
      [["window", "INTEGER"], ["member", "TEXT"], ["member_name", "TEXT"],
       ["above_n", "INTEGER"], ["above_abs_f20_pct", "REAL"], ["above_er20", "REAL"], ["above_avg_f20_pct", "REAL"], ["above_win_rate", "REAL"],
       ["below_n", "INTEGER"], ["below_abs_f20_pct", "REAL"], ["below_er20", "REAL"], ["below_avg_f20_pct", "REAL"], ["below_win_rate", "REAL"],
       ["calm_n", "INTEGER"], ["calm_abs_f20_pct", "REAL"], ["calm_er20", "REAL"], ["calm_avg_f20_pct", "REAL"], ["calm_win_rate", "REAL"]],
      bandWindowRows
    );
  }

}

// ========== 19. 豆油外资席位研究（摩根大通 / 高盛） ==========
if (SOY_SEAT) {
  const H = SOY_SEAT.history;
  const PS = SOY_SEAT;

  table(
    "soy_seat_daily",
    "豆油外资席位逐日面板：主力价、摩根/高盛/中粮多空、净空（空−多）、空单占前20比重与20日净空变化",
    [
      ["trade_date", "TEXT"], ["main_contract", "TEXT"], ["price", "REAL"],
      ["jpm_long", "REAL"], ["jpm_short", "REAL"], ["jpm_net_short", "REAL"], ["jpm_share_short_pct", "REAL"], ["jpm_d20", "REAL"],
      ["gs_long", "REAL"], ["gs_short", "REAL"], ["gs_net_short", "REAL"], ["gs_share_short_pct", "REAL"], ["gs_d20", "REAL"],
      ["cofco_long", "REAL"], ["cofco_short", "REAL"], ["cofco_net_short", "REAL"], ["cofco_share_short_pct", "REAL"],
      ["price_ret1", "REAL"], ["price_p20", "REAL"], ["price_f20", "REAL"],
    ],
    H.dates.map((d, i) => ({
      trade_date: d, main_contract: H.main[i], price: num(H.price[i]),
      jpm_long: num(H.jpm.long[i]), jpm_short: num(H.jpm.short[i]), jpm_net_short: num(H.jpm.net[i]),
      jpm_share_short_pct: num(H.jpm.shareS[i]), jpm_d20: num(H.jpm.d20[i]),
      gs_long: num(H.gs.long[i]), gs_short: num(H.gs.short[i]), gs_net_short: num(H.gs.net[i]),
      gs_share_short_pct: num(H.gs.shareS[i]), gs_d20: num(H.gs.d20[i]),
      cofco_long: num(H.cofco.long[i]), cofco_short: num(H.cofco.short[i]), cofco_net_short: num(H.cofco.net[i]),
      cofco_share_short_pct: num(H.cofco.shareS[i]),
      price_ret1: num(H.ret1[i]), price_p20: num(H.p20[i]), price_f20: num(H.f20[i]),
    }))
  );

  const corrRows = [];
  for (const [k, c] of Object.entries(PS.correlations)) {
    corrRows.push({
      member: PS.members[k]?.name || k, level_price: num(c.levelPrice), level_p20: num(c.levelP20), level_f20: num(c.levelF20),
      d1_ret1: num(c.d1Ret1), d5_p5: num(c.d5P5), d5_f5: num(c.d5F5), d20_p20: num(c.d20P20), d20_f20: num(c.d20F20),
      n_d20_p20: c.n?.d20P20 ?? null, n_d20_f20: c.n?.d20F20 ?? null,
    });
  }
  table(
    "soy_seat_corr",
    "豆油外资席位相关性汇总：净空水平/变化与价格（同期、过去、未来）的 Pearson 相关",
    [
      ["member", "TEXT"], ["level_price", "REAL"], ["level_p20", "REAL"], ["level_f20", "REAL"],
      ["d1_ret1", "REAL"], ["d5_p5", "REAL"], ["d5_f5", "REAL"], ["d20_p20", "REAL"], ["d20_f20", "REAL"],
      ["n_d20_p20", "INTEGER"], ["n_d20_f20", "INTEGER"],
    ],
    corrRows
  );

  // 补充口径：只看单边空单（不扣多单）的相关性对照
  const shortCorrRows = [];
  for (const [k, c] of Object.entries(PS.correlations)) {
    if (!c.short) continue;
    shortCorrRows.push({
      member: PS.members[k]?.name || k,
      level_p20: num(c.short.levelP20), level_f20: num(c.short.levelF20),
      d5_p5: num(c.short.d5P5), d20_p20: num(c.short.d20P20), d20_f20: num(c.short.d20F20),
      n_d5_p5: c.short.n?.d5P5 ?? null, n_d20_p20: c.short.n?.d20P20 ?? null,
    });
  }
  table(
    "soy_seat_short_corr",
    "豆油外资席位补充口径：单边空单（剔除多单）水平/5日、20日变化与价格的 Pearson 相关",
    [
      ["member", "TEXT"], ["level_p20", "REAL"], ["level_f20", "REAL"], ["d5_p5", "REAL"],
      ["d20_p20", "REAL"], ["d20_f20", "REAL"], ["n_d5_p5", "INTEGER"], ["n_d20_p20", "INTEGER"],
    ],
    shortCorrRows
  );

  const yearlyRows = [];
  for (const y of PS.yearly) {
    for (const k of ["jpm", "gs", "cofco"]) {
      yearlyRows.push({
        member: PS.members[k]?.name || k, year: Number(y.year),
        corr_p20: num(y[k].p20), corr_f20: num(y[k].f20), n: y[k].n ?? null,
      });
    }
  }
  table(
    "soy_seat_yearly",
    "豆油外资席位分年度相关：20日净空变化 vs 同期/未来20日涨跌（2021 年仅 3 个有效交易日）",
    [["member", "TEXT"], ["year", "INTEGER"], ["corr_p20", "REAL"], ["corr_f20", "REAL"], ["n", "INTEGER"]],
    yearlyRows
  );

  const groupRows = [];
  for (const [k, arr] of Object.entries(PS.groups)) {
    for (const g of arr) {
      groupRows.push({
        member: PS.members[k]?.name || k, grp: g.label, grp_key: g.key, n: g.n,
        past20_pct: num(g.past20), future20_pct: num(g.future20), win_rate: num(g.winRate), avg_d20_wan: num(g.avgD20Wan),
      });
    }
  }
  table(
    "soy_seat_groups",
    "豆油外资席位五分组：按20日净空变化五等分后的过去/未来20日平均涨跌与胜率",
    [["member", "TEXT"], ["grp", "TEXT"], ["grp_key", "INTEGER"], ["n", "INTEGER"], ["past20_pct", "REAL"],
     ["future20_pct", "REAL"], ["win_rate", "REAL"], ["avg_d20_wan", "REAL"]],
    groupRows
  );

  const zoneRows = [];
  for (const [k, z] of Object.entries(PS.levelZones)) {
    for (const [zone, label] of [["high", "高水位(>=80%)"], ["low", "低水位(<30%)"], ["baseline", "全样本基线"]]) {
      zoneRows.push({
        member: PS.members[k]?.name || k, zone: label, days: z[zone].days,
        avg_future20: num(z[zone].avgFuture20), win_rate: num(z[zone].winRate),
      });
    }
  }
  table(
    "soy_seat_zones",
    "豆油外资席位净空水位分档：250日分位≥80% / <30% / 全样本 之后未来20日平均涨跌与胜率",
    [["member", "TEXT"], ["zone", "TEXT"], ["days", "INTEGER"], ["avg_future20", "REAL"], ["win_rate", "REAL"]],
    zoneRows
  );

  const currentRows = Object.entries(PS.current.members).map(([k, m]) => ({
    member: PS.members[k]?.name || k, trade_date: PS.current.date, long: m.long, short: m.short, net_short: m.netShort,
    net_short_wan: num(m.netShortWan), lvl_pct_250: num(m.lvlPct), lvl_pct_full: num(m.lvlPctFull),
    d1: m.d1, d5: m.d5, d20: m.d20, share_short_pct: num(m.shareShortPct), share_long_pct: num(m.shareLongPct),
    peak_net_short: PS.summary.members[k]?.peakNetShort ?? null, peak_net_short_date: PS.summary.members[k]?.peakNetShortDate ?? null,
    peak_short: PS.summary.members[k]?.peakShort ?? null, peak_short_date: PS.summary.members[k]?.peakShortDate ?? null,
  }));
  table(
    "soy_seat_current",
    "豆油外资席位最新读数：多空持仓、净空、水位分位、近1/5/20日变化、占前20空单比重与历史峰值",
    [["member", "TEXT"], ["trade_date", "TEXT"], ["long", "REAL"], ["short", "REAL"], ["net_short", "REAL"],
     ["net_short_wan", "REAL"], ["lvl_pct_250", "REAL"], ["lvl_pct_full", "REAL"], ["d1", "REAL"], ["d5", "REAL"],
     ["d20", "REAL"], ["share_short_pct", "REAL"], ["share_long_pct", "REAL"], ["peak_net_short", "REAL"],
     ["peak_net_short_date", "TEXT"], ["peak_short", "REAL"], ["peak_short_date", "TEXT"]],
    currentRows
  );

  table(
    "soy_seat_contracts",
    "豆油外资席位最新交易日分合约明细：Y01/05/09 上摩根、高盛、中粮多空与前20合计、占前20空单比重",
    [["contract", "TEXT"], ["trade_date", "TEXT"], ["jpm_long", "REAL"], ["jpm_short", "REAL"], ["gs_long", "REAL"],
     ["gs_short", "REAL"], ["cofco_long", "REAL"], ["cofco_short", "REAL"], ["top20_long", "REAL"], ["top20_short", "REAL"],
     ["jpm_share_short_pct", "REAL"], ["gs_share_short_pct", "REAL"]],
    PS.latestContracts.map((c) => ({ ...c }))
  );

  const rollRows = [];
  for (let i = 0; i < PS.rolling.dates.length; i++) {
    const j = PS.rolling.jpm[i], g = PS.rolling.gs[i], cf = PS.rolling.cofco[i];
    if (j == null && g == null && cf == null) continue;
    rollRows.push({ trade_date: PS.rolling.dates[i], jpm_corr: num(j), gs_corr: num(g), cofco_corr: num(cf) });
  }
  table(
    "soy_seat_rolling",
    "豆油外资席位250日滚动相关：20日净空变化 vs 同期20日涨跌（含中粮对照）",
    [["trade_date", "TEXT"], ["jpm_corr", "REAL"], ["gs_corr", "REAL"], ["cofco_corr", "REAL"]],
    rollRows
  );

  const hl = PS.highlight;
  table(
    "soy_seat_summary",
    "豆油外资席位研究关键读数：样本、最新净空与占比、同期/未来相关、水位分档",
    [["metric", "TEXT"], ["value", "TEXT"], ["note", "TEXT"]],
    [
      { metric: "样本区间", value: `${PS.sample.start} — ${PS.sample.end}`, note: `${PS.sample.contracts} 个合约 / ${PS.sample.contractDays} 个合约-交易日 / ${PS.sample.tradingDays} 个有效交易日` },
      { metric: "摩根最新净空", value: `${hl.jpmNetShortWan} 万手`, note: `${hl.date} · 250日水位 ${hl.jpmLvlPct}%` },
      { metric: "高盛最新净空", value: `${hl.gsNetShortWan} 万手`, note: `${hl.date} · 250日水位 ${hl.gsLvlPct}%` },
      { metric: "两家合计净空", value: `${hl.combinedNetShortWan} 万手`, note: `占前20空单 ${hl.combinedShareShortPct}%` },
      { metric: "20日净空变化 × 同期20日（摩根）", value: String(PS.correlations.jpm.d20P20), note: "相关系数；负=涨时减空" },
      { metric: "20日净空变化 × 未来20日（摩根）", value: String(PS.correlations.jpm.d20F20), note: "相关系数，接近 0" },
      { metric: "20日净空变化 × 同期20日（高盛）", value: String(PS.correlations.gs.d20P20), note: "相关系数；负=涨时减空" },
      { metric: "20日净空变化 × 未来20日（高盛）", value: String(PS.correlations.gs.d20F20), note: "相关系数，接近 0" },
      { metric: "全样本未来20日平均（基线）", value: `${PS.levelZones.jpm.baseline.avgFuture20}%`, note: `胜率 ${PS.levelZones.jpm.baseline.winRate}% · ${PS.levelZones.jpm.baseline.days} 天` },
      { metric: "01/05/09 持仓覆盖率", value: `${PS.sample.oiCoverageLatestPct}%`, note: `最新交易日；样本均值 ${PS.sample.oiCoverageAvgPct}%` },
      ...(PS.deviation ? (() => {
        const dv = PS.deviation;
        const { jpm, gs, comb } = dv.members;
        return [
          { metric: "净空单偏离度 z（摩根 / 高盛 / 合计）", value: `${jpm.latest.z} / ${gs.latest.z} / ${comb.latest.z}`, note: `${dv.window}日均值±${dv.k}σ 轨道 · ${jpm.latest.date}；z≥+2 上轨外（净空拥挤）· z≤−2 下轨外（净空极低）` },
          { metric: "轨道读数（摩根 净空 / 中轨 / 上轨 / 下轨，手）", value: `${jpm.latest.net} / ${jpm.latest.mid} / ${jpm.latest.upper} / ${jpm.latest.lower}`, note: `摩根大通；当前 zone=${jpm.latest.zone}` },
          { metric: "轨道读数（高盛 净空 / 中轨 / 上轨 / 下轨，手）", value: `${gs.latest.net} / ${gs.latest.mid} / ${gs.latest.upper} / ${gs.latest.lower}`, note: `高盛；当前 zone=${gs.latest.zone}` },
          { metric: "偏离度基线（全样本 / 未来20日）", value: `|f20| ${dv.baseline.absF20}% · ER ${dv.baseline.er20} · 胜率 ${dv.baseline.winRate}%`, note: `样本 ${dv.baseline.n} 天；ER = 未来20日趋势效率` },
          { metric: "上轨外 z≥+2 之后（合计净空）", value: `|f20| ${comb.zones.above.absF20}% · ER ${comb.zones.above.er20} · 平均 ${comb.zones.above.avgF20}%`, note: `常态 |z|<0.5：|f20| ${comb.tiers[0].absF20}% · ER ${comb.tiers[0].er20}；Δ|f20| ${comb.bootstrap.above.abs.diff} CI [${comb.bootstrap.above.abs.ciLow}, ${comb.bootstrap.above.abs.ciHigh}] · ΔER ${comb.bootstrap.above.er.diff}` },
          { metric: "下轨外 z≤−2 之后（合计净空）", value: `平均 ${comb.zones.below.avgF20}% · 胜率 ${comb.zones.below.winRate}% · |f20| ${comb.zones.below.absF20}% · ER ${comb.zones.below.er20}`, note: `n=${comb.zones.below.n}；净空极低后偏反弹修复，ER 不高于基线 ${dv.baseline.er20}` },
          { metric: "极端偏离 |z|≥2 vs 常态 |z|<0.5（摩根）", value: `Δ|f20| ${jpm.bootstrap.ext.abs.diff}% · ΔER ${jpm.bootstrap.ext.er.diff}`, note: `Δ|f20| CI [${jpm.bootstrap.ext.abs.ciLow}, ${jpm.bootstrap.ext.abs.ciHigh}] · ΔER CI [${jpm.bootstrap.ext.er.ciLow}, ${jpm.bootstrap.ext.er.ciHigh}]` },
        ];
      })() : []),
    ]
  );

  // ---- 净空单偏离度（均值 ± 2σ 轨道）与未来趋势 ----
  if (PS.deviation) {
    const dv = PS.deviation;
    const bandTierRows = [];
    const bandZoneRows = [];
    const bandTestRows = [];
    for (const m of Object.values(dv.members)) {
      for (const t of m.tiers) {
        bandTierRows.push({
          member: m.key, member_name: m.name, tier: t.key, tier_label: t.label, n: t.n,
          avg_f20_pct: num(t.avgF20), abs_f20_pct: num(t.absF20), med_abs_f20_pct: num(t.medAbsF20),
          er20: num(t.er20), win_rate: num(t.winRate),
        });
      }
      for (const z of Object.values(m.zones)) {
        bandZoneRows.push({
          member: m.key, member_name: m.name, zone: z.key, zone_label: z.label, n: z.n,
          avg_f20_pct: num(z.avgF20), abs_f20_pct: num(z.absF20), med_abs_f20_pct: num(z.medAbsF20),
          er20: num(z.er20), win_rate: num(z.winRate),
        });
      }
      for (const [compare, label] of [["ext", "|z|≥2 vs |z|<0.5"], ["above", "z≥+2 上轨外 vs |z|<0.5"], ["below", "z≤−2 下轨外 vs |z|<0.5"]]) {
        const bs = m.bootstrap[compare];
        const off = m.offsets[compare];
        const ep = compare === "ext" ? m.episodes.extreme2 : compare === "above" ? m.episodes.above2 : m.episodes.below2;
        for (const [metricKey, metricLabel] of [["abs", "未来20日绝对涨跌 |f20|"], ["er", "未来20日趋势效率 ER"]]) {
          bandTestRows.push({
            member: m.key, member_name: m.name, compare, compare_label: label, metric: metricLabel,
            diff: num(bs[metricKey].diff), ci_low: num(bs[metricKey].ciLow), ci_high: num(bs[metricKey].ciHigh),
            n_extreme: bs[metricKey].nExtreme, n_calm: bs[metricKey].nCalm,
            offsets_usable: off.usable, offsets_higher: metricKey === "abs" ? off.absHigher : off.erHigher,
            episodes: ep.episodes, episode_days: ep.days,
          });
        }
      }
    }
    table(
      "soy_seat_short_band",
      "豆油外资席位净空单（空单−多单）轨道偏离度分档（20日均值±2σ，|z|<0.5 / 0.5-1 / 1-1.5 / 1.5-2 / ≥2）之下未来20日平均/中位绝对涨跌、趋势效率ER与胜率",
      [["member", "TEXT"], ["member_name", "TEXT"], ["tier", "TEXT"], ["tier_label", "TEXT"], ["n", "INTEGER"],
       ["avg_f20_pct", "REAL"], ["abs_f20_pct", "REAL"], ["med_abs_f20_pct", "REAL"], ["er20", "REAL"], ["win_rate", "REAL"]],
      bandTierRows
    );
    table(
      "soy_seat_short_band_zones",
      "豆油外资席位净空单（空单−多单）轨道分区：上轨外 z≥+2（净空拥挤）/ 轨内 −2<z<+2 / 下轨外 z≤−2（净空极低）之下未来20日平均涨跌、绝对涨跌、趋势效率ER与胜率",
      [["member", "TEXT"], ["member_name", "TEXT"], ["zone", "TEXT"], ["zone_label", "TEXT"], ["n", "INTEGER"],
       ["avg_f20_pct", "REAL"], ["abs_f20_pct", "REAL"], ["med_abs_f20_pct", "REAL"], ["er20", "REAL"], ["win_rate", "REAL"]],
      bandZoneRows
    );
    table(
      "soy_seat_short_band_tests",
      "豆油外资席位净空单（空单−多单）轨道偏离度稳健性：极端/上轨外/下轨外 vs 常态|z|<0.5 的未来20日绝对涨跌/趋势效率差，20日块自助法（2000次）95%置信区间与20个步长子样本胜出数",
      [["member", "TEXT"], ["member_name", "TEXT"], ["compare", "TEXT"], ["compare_label", "TEXT"], ["metric", "TEXT"],
       ["diff", "REAL"], ["ci_low", "REAL"], ["ci_high", "REAL"], ["n_extreme", "INTEGER"], ["n_calm", "INTEGER"],
       ["offsets_usable", "INTEGER"], ["offsets_higher", "INTEGER"], ["episodes", "INTEGER"], ["episode_days", "INTEGER"]],
      bandTestRows
    );
    const bandDailyRows = dv.series.dates.map((d, i) => ({
      trade_date: d,
      jpm_net: num(dv.series.jpm_net[i]), jpm_mid: num(dv.series.jpm_mid[i]), jpm_upper: num(dv.series.jpm_upper[i]), jpm_lower: num(dv.series.jpm_lower[i]), jpm_z: num(dv.series.jpm_z[i]),
      gs_net: num(dv.series.gs_net[i]), gs_mid: num(dv.series.gs_mid[i]), gs_upper: num(dv.series.gs_upper[i]), gs_lower: num(dv.series.gs_lower[i]), gs_z: num(dv.series.gs_z[i]),
      comb_net: num(dv.series.comb_net[i]), comb_mid: num(dv.series.comb_mid[i]), comb_upper: num(dv.series.comb_upper[i]), comb_lower: num(dv.series.comb_lower[i]), comb_z: num(dv.series.comb_z[i]),
      fwd_abs20_pct: num(dv.series.fwdAbs20[i]), fwd_er20: num(dv.series.er20[i]),
    }));
    table(
      "soy_seat_short_band_daily",
      "豆油外资席位逐日净空单（空单−多单）、20日均值中轨、±2σ上下轨、偏离度z 与未来20日绝对涨跌、趋势效率ER",
      [["trade_date", "TEXT"],
       ["jpm_net", "REAL"], ["jpm_mid", "REAL"], ["jpm_upper", "REAL"], ["jpm_lower", "REAL"], ["jpm_z", "REAL"],
       ["gs_net", "REAL"], ["gs_mid", "REAL"], ["gs_upper", "REAL"], ["gs_lower", "REAL"], ["gs_z", "REAL"],
       ["comb_net", "REAL"], ["comb_mid", "REAL"], ["comb_upper", "REAL"], ["comb_lower", "REAL"], ["comb_z", "REAL"],
       ["fwd_abs20_pct", "REAL"], ["fwd_er20", "REAL"]],
      bandDailyRows
    );
    const bandWindowRows = [];
    for (const r of dv.robustness) {
      for (const k of ["jpm", "gs", "comb"]) {
        const x = r[k];
        bandWindowRows.push({
          window: r.window, member: k, member_name: dv.members[k].name,
          above_n: x.above.n, above_abs_f20_pct: num(x.above.absF20), above_er20: num(x.above.er20), above_avg_f20_pct: num(x.above.avgF20), above_win_rate: num(x.above.winRate),
          below_n: x.below.n, below_abs_f20_pct: num(x.below.absF20), below_er20: num(x.below.er20), below_avg_f20_pct: num(x.below.avgF20), below_win_rate: num(x.below.winRate),
          calm_n: x.calm.n, calm_abs_f20_pct: num(x.calm.absF20), calm_er20: num(x.calm.er20), calm_avg_f20_pct: num(x.calm.avgF20), calm_win_rate: num(x.calm.winRate),
        });
      }
    }
    table(
      "soy_seat_short_band_windows",
      "豆油外资席位净空单（空单−多单）轨道偏离度多窗口稳健性（20/60/120/250日均值±2σ）：上轨外、下轨外、常态|z|<0.5 之下未来20日绝对涨跌、平均涨跌、趋势效率ER与胜率",
      [["window", "INTEGER"], ["member", "TEXT"], ["member_name", "TEXT"],
       ["above_n", "INTEGER"], ["above_abs_f20_pct", "REAL"], ["above_er20", "REAL"], ["above_avg_f20_pct", "REAL"], ["above_win_rate", "REAL"],
       ["below_n", "INTEGER"], ["below_abs_f20_pct", "REAL"], ["below_er20", "REAL"], ["below_avg_f20_pct", "REAL"], ["below_win_rate", "REAL"],
       ["calm_n", "INTEGER"], ["calm_abs_f20_pct", "REAL"], ["calm_er20", "REAL"], ["calm_avg_f20_pct", "REAL"], ["calm_win_rate", "REAL"]],
      bandWindowRows
    );
  }

}


// ========== 导出 ==========
fs.mkdirSync(OUT_DIR, { recursive: true });
const bytes = db.export();
fs.writeFileSync(OUT_DB, Buffer.from(bytes));
fs.writeFileSync(OUT_META, JSON.stringify(meta, null, 2));
const totalRows = meta.tables.reduce((s, t) => s + t.rows, 0);
console.log(`✅ ${OUT_DB} (${(bytes.length / 1024).toFixed(1)} KB)`);
console.log(`✅ ${OUT_META}`);
console.log(`   表 ${meta.tables.length} 张，总行数 ${totalRows}`);
for (const t of meta.tables) console.log(`   ${t.name.padEnd(22)} ${String(t.rows).padStart(6)} 行  ${t.comment}`);
db.close();
