"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calculator,
  CalendarClock,
  FlaskConical,
  Globe,
  Landmark,
  Layers,
  Newspaper,
  RefreshCw,
} from "lucide-react";
import {
  HistoryBlock,
  MarginPoint,
  MarginTrendChart,
  OiTrendChart,
  PriceTrendChart,
  SeatPositionChart,
  SeatSeries,
} from "@/components/charts/HomeCharts";
import {
  BasisChart,
  SeatTop20Chart,
  SeatTop20Data,
  SpreadRatioChart,
  SpreadsData,
  TermPoint,
  TermStructureChart,
  WarehouseChart,
  WarehouseData,
} from "@/components/charts/HomeExtraCharts";

/* ---------------- 类型 ---------------- */
interface Quote {
  sym: string;
  name: string;
  oil: string;
  main: boolean;
  ok: boolean;
  date?: string;
  price?: number;
  chgPct?: number | null;
  oi?: number | null;
  oiChg?: number | null;
  oiChgPct?: number | null;
}

interface ShapeInfo {
  fetchDate: string | null;
  validation: { total: number; aboveStart: number; pullback: number; peakBeforeEnd: number } | null;
  verdict: string | null;
  contracts: {
    Y2705: { price: number; quantile: number; offHigh: number; verdict: string; asof?: string } | null;
    P2705: { price: number; quantile: number; offHigh: number; verdict: string; asof?: string } | null;
  };
  oiCurrent: { sym: string; peakDate: string; progress: number; declined: number; priceFromPeak: number; after?: number }[];
}

interface DashboardResp {
  success: boolean;
  updatedAt: string;
  quotes: Quote[];
  history: Record<string, HistoryBlock>;
  shape: ShapeInfo;
  updates: {
    soybeanOil: string | null;
    palmOil: string | null;
    shapeResearch: string | null;
    database: string | null;
    databaseTables: number | null;
  };
}

interface SeatRow {
  date: string;
  [contract: string]: string | number | undefined;
}

interface SeatResearchLite {
  fetch_date: string;
  updated_at: string;
  highlight: { date: string; netWan: number; stateKey: number; stateLabel: string; lvlPct: number; spdPct: number };
}

interface PalmResearchLite {
  fetch_date: string;
  highlight: {
    date: string;
    jpmNetShortWan: number;
    gsNetShortWan: number;
    combinedNetShortWan: number;
    combinedShareShortPct: number;
    jpmLvlPct: number | null;
    gsLvlPct: number | null;
  };
}

interface GlobalQuote {
  sym: string;
  name: string;
  price: number | null;
  chgPct: number | null;
  date: string | null;
  time: string | null;
  decimals: number;
  ok: boolean;
}

interface ExtraResp {
  success: boolean;
  updatedAt?: string;
  global: GlobalQuote[];
  news: { title: string; time: string; date: string; url: string | null }[];
  calendar: { date: string; daysUntil: number; label: string; desc: string }[];
  extras: {
    fetchDate: string | null;
    updatedAt: string | null;
    warehouse: WarehouseData | null;
    spreads: SpreadsData | null;
    termStructure: { date: string | null; Y: TermPoint[]; P: TermPoint[] } | null;
    seatTop20: SeatTop20Data | null;
  } | null;
}

/* ---------------- 工具 ---------------- */
const UP_TEXT = "text-[#E24B4A]";
const DOWN_TEXT = "text-[#1D9E75]";
const toneCls = (v: number | null | undefined) =>
  v == null ? "text-[var(--muted)]" : v >= 0 ? UP_TEXT : DOWN_TEXT;

const fmtPrice = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("zh-CN", { maximumFractionDigits: 0 });
const fmtWan = (v: number | null | undefined, digits = 1) => (v == null ? "—" : (v / 10000).toFixed(digits));
const fmtPct = (v: number | null | undefined) =>
  v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
const fmtSigned = (v: number | null | undefined, digits = 0) =>
  v == null ? "—" : `${v > 0 ? "+" : ""}${v.toLocaleString("zh-CN", { maximumFractionDigits: digits })}`;
const fmtSignedFixed = (v: number | null | undefined, digits = 1) =>
  v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(digits)}`;

/** 取数组末尾两个有效数值（跳过 null） */
function lastTwoNumeric(arr?: (number | null)[]): { last: number | null; prev: number | null; dateIdx: number } {
  if (!arr?.length) return { last: null, prev: null, dateIdx: -1 };
  let last: number | null = null;
  let prev: number | null = null;
  let lastIdx = -1;
  for (let i = arr.length - 1; i >= 0; i--) {
    const v = arr[i];
    if (v == null || !Number.isFinite(v)) continue;
    if (last == null) {
      last = v;
      lastIdx = i;
    } else {
      prev = v;
      break;
    }
  }
  return { last, prev, dateIdx: lastIdx };
}

function lastTwoValues(rows: SeatRow[] | undefined, sym: string): { last: number | null; prev: number | null; date: string | null } {
  if (!rows?.length) return { last: null, prev: null, date: null };
  let last: number | null = null;
  let prev: number | null = null;
  let date: string | null = null;
  for (let i = rows.length - 1; i >= 0; i--) {
    const v = rows[i][sym];
    if (typeof v !== "number") continue;
    if (last == null) {
      last = v;
      date = rows[i].date;
    } else {
      prev = v;
      break;
    }
  }
  return { last, prev, date };
}

function buildSeatSeries(yRows: SeatRow[] | undefined, pRows: SeatRow[] | undefined): SeatSeries {
  const mapY = new Map<string, number>();
  const mapP = new Map<string, number>();
  for (const r of yRows ?? []) {
    const v = r["Y2705"];
    if (typeof v === "number") mapY.set(r.date, v);
  }
  for (const r of pRows ?? []) {
    const v = r["P2705"];
    if (typeof v === "number") mapP.set(r.date, v);
  }
  const dates = [...new Set([...mapY.keys(), ...mapP.keys()])].sort().slice(-60);
  return {
    dates,
    soy: dates.map((d) => mapY.get(d) ?? null),
    palm: dates.map((d) => mapP.get(d) ?? null),
  };
}

/* ---------------- 小组件 ---------------- */
function KpiCard({
  title,
  tag,
  value,
  unit,
  delta,
  deltaNote,
  sub,
  deltaTone,
}: {
  title: string;
  tag?: string;
  value: string;
  unit?: string;
  delta?: string;
  deltaNote?: string;
  sub?: React.ReactNode;
  deltaTone?: "up" | "down" | "muted";
}) {
  return (
    <div className="card p-3.5 flex flex-col">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11px] font-medium text-[var(--muted)] truncate">{title}</span>
        {tag && (
          <span className="shrink-0 text-[9px] px-1.5 py-0.5 rounded bg-[var(--primary)]/10 text-[var(--primary)] font-medium">
            {tag}
          </span>
        )}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1 min-w-0">
        <span className="text-xl sm:text-2xl font-bold tracking-tight leading-none truncate">{value}</span>
        {unit && <span className="text-[10px] text-[var(--muted)] shrink-0">{unit}</span>}
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] min-h-[16px]">
        {delta && (
          <span
            className={`font-semibold ${
              deltaTone === "up" ? UP_TEXT : deltaTone === "down" ? DOWN_TEXT : "text-[var(--muted)]"
            }`}
          >
            {delta}
          </span>
        )}
        {deltaNote && <span className="text-[var(--muted)] truncate">{deltaNote}</span>}
      </div>
      {sub && (
        <div className="mt-2 pt-2 border-t border-[var(--border)] text-[10px] text-[var(--muted)] leading-relaxed">
          {sub}
        </div>
      )}
    </div>
  );
}

function ChartPanel({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card p-3.5 sm:p-4">
      <div className="flex items-baseline justify-between gap-2 mb-0.5">
        <h3 className="text-sm font-bold">{title}</h3>
        {note && <span className="text-[10px] text-[var(--muted)]">{note}</span>}
      </div>
      <div className="mt-1">{children}</div>
    </div>
  );
}

/* ---------------- 首页 ---------------- */
export default function Home() {
  const [dash, setDash] = useState<DashboardResp | null>(null);
  const [margin, setMargin] = useState<MarginPoint[] | null>(null);
  const [seatY, setSeatY] = useState<SeatRow[] | null>(null);
  const [seatP, setSeatP] = useState<SeatRow[] | null>(null);
  const [seatResearch, setSeatResearch] = useState<SeatResearchLite | null>(null);
  const [palmResearch, setPalmResearch] = useState<PalmResearchLite | null>(null);
  const [soyResearch, setSoyResearch] = useState<PalmResearchLite | null>(null);
  const [extra, setExtra] = useState<ExtraResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshedAt, setRefreshedAt] = useState<string>("");
  const [allFailed, setAllFailed] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const safeJson = (url: string) =>
      fetch(url, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null);

    const [d, m, sy, sp, sr, pr, syr, ex] = await Promise.all([
      safeJson("/api/futures-dashboard"),
      safeJson("/api/crush-margin?recent=120"),
      safeJson("/api/position?type=Y"),
      safeJson("/api/position?type=P"),
      safeJson("/api/dce-seat-research?lite=1"),
      safeJson("/api/palm-foreign-seat-research?lite=1"),
      safeJson("/api/soybean-oil-foreign-seat-research?lite=1"),
      safeJson("/api/oil-market-extra"),
    ]);

    let any = false;
    if (d?.success) {
      setDash(d);
      any = true;
    }
    if (m?.success && Array.isArray(m.data)) {
      setMargin(m.data);
      any = true;
    }
    if (sy?.success && Array.isArray(sy.data)) {
      setSeatY(sy.data);
      any = true;
    }
    if (sp?.success && Array.isArray(sp.data)) {
      setSeatP(sp.data);
      any = true;
    }
    if (sr?.success && sr.data) {
      setSeatResearch(sr.data);
    }
    if (pr?.success && pr.data) {
      setPalmResearch(pr.data);
    }
    if (syr?.success && syr.data) {
      setSoyResearch(syr.data);
    }
    if (ex?.success) {
      setExtra(ex);
      any = true;
    }
    setAllFailed(!any);
    setRefreshedAt(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const q = useCallback((sym: string) => dash?.quotes.find((x) => x.sym === sym), [dash]);
  const y5 = q("Y2705");
  const p5 = q("P2705");
  const m5 = q("M2705");

  const marginLatest = margin?.length ? margin[margin.length - 1] : null;
  const marginPrev = margin && margin.length > 1 ? margin[margin.length - 2] : null;
  const marginDelta = marginLatest && marginPrev ? marginLatest.grossMargin - marginPrev.grossMargin : null;

  const seatYSym = lastTwoValues(seatY ?? undefined, "Y2705");
  const seatPSym = lastTwoValues(seatP ?? undefined, "P2705");
  const seatSeries = useMemo(() => buildSeatSeries(seatY ?? undefined, seatP ?? undefined), [seatY, seatP]);

  const quoteDate = y5?.date ?? dash?.quotes.find((x) => x.ok)?.date ?? null;

  /* ---- 扩展数据派生读数 ---- */
  const ext = extra?.extras ?? null;
  const warehouse = ext?.warehouse ?? null;
  const spreads = ext?.spreads ?? null;
  const term = ext?.termStructure ?? null;
  const seatTop20 = ext?.seatTop20 ?? null;

  const oilBasis = marginLatest?.soybeanOilBasis ?? null;
  const oilBasisPrev = marginPrev?.soybeanOilBasis ?? null;
  const oilBasisDelta = oilBasis != null && oilBasisPrev != null ? oilBasis - oilBasisPrev : null;
  const mealBasis = marginLatest?.soybeanMealBasis ?? null;
  const oilMealRatio = marginLatest?.spotOilMealRatio ?? null;
  const basisRate = marginLatest?.oilBasisRate ?? null;

  const ypLast = lastTwoNumeric(spreads?.yp);
  const ypSpread =
    y5?.price != null && p5?.price != null ? y5.price - p5.price : ypLast.last;
  const ypDelta = ypLast.last != null && ypLast.prev != null ? ypLast.last - ypLast.prev : null;

  const whY = lastTwoNumeric(warehouse?.Y);
  const whP = lastTwoNumeric(warehouse?.P);
  const whM = lastTwoNumeric(warehouse?.M);
  const lotsToWanTon = (v: number | null) => (v == null ? null : v * 10 / 10000);

  const stY = lastTwoNumeric(seatTop20?.Y2705?.net);
  const stP = lastTwoNumeric(seatTop20?.P2705?.net);
  const stM = lastTwoNumeric(seatTop20?.M2705?.net);
  const stYDate = seatTop20?.Y2705?.dates?.[stY.dateIdx] ?? null;

  /* 研究报告列表 */
  const reports = useMemo(() => {
    const sh = dash?.shape;
    const yq = sh?.contracts?.Y2705;
    const pq = sh?.contracts?.P2705;
    return [
      {
        href: "/analysis/crush-margin",
        icon: Calculator,
        iconCls: "text-blue-500",
        tag: "榨利 · 基差",
        title: "大豆榨利分析",
        desc: "进口大豆压榨利润拆解（豆油/豆粕/大豆 + 基差），油粕比与主力合约持仓结构。",
        highlight: marginLatest
          ? `现货榨利 ${marginLatest.grossMargin.toFixed(1)} 元/吨 · 盘面 ${marginLatest.futuresMargin.toFixed(1)}`
          : null,
        updated: marginLatest?.date ?? null,
      },
      {
        href: "/analysis/soybean-oil-y01",
        icon: BarChart3,
        iconCls: "text-amber-600",
        tag: "豆油 Y",
        title: "豆油主力分析",
        desc: "01 / 05 / 09 主力合约同比走势、月度跳涨规律与年度形态对照。",
        highlight: y5?.price ? `Y2705 ${fmtPrice(y5.price)} 元/吨（${fmtPct(y5.chgPct)}）` : null,
        updated: dash?.updates?.soybeanOil ?? null,
      },
      {
        href: "/analysis/palm-oil-p01",
        icon: BarChart3,
        iconCls: "text-orange-500",
        tag: "棕榈油 P",
        title: "棕榈油主力分析",
        desc: "01 / 05 / 09 主力合约同比走势，与豆油的价差与季节性对照。",
        highlight: p5?.price ? `P2705 ${fmtPrice(p5.price)} 元/吨（${fmtPct(p5.chgPct)}）` : null,
        updated: dash?.updates?.palmOil ?? null,
      },
      {
        href: "/analysis/oil-shape-research",
        icon: FlaskConical,
        iconCls: "text-indigo-500",
        tag: "形态研究",
        title: "油脂形态研究",
        desc: "「先扬后抑」形态验证、期初价分位信号、持仓量二次分析与 2705 预判。",
        highlight: sh?.validation
          ? `${sh.validation.aboveStart}/${sh.validation.total} 先扬后抑成立 · 2705 预判「${sh.verdict ?? "—"}」`
          : null,
        updated: sh?.fetchDate ?? null,
      },
      {
        href: "/analysis/dce-seat-research",
        icon: Landmark,
        iconCls: "text-rose-600",
        tag: "席位研究",
        title: "中粮豆油席位研究",
        desc: "大商所前 20 名会员中中粮期货席位的五年多空持仓与价格关系：两个口径、状态规则、当前读数与四个水分。",
        highlight: seatResearch?.highlight
          ? `最新净空 ${seatResearch.highlight.netWan} 万手 · ${seatResearch.highlight.stateLabel}（水位 ${seatResearch.highlight.lvlPct} 分位）`
          : null,
        updated: seatResearch?.fetch_date ?? null,
      },
      {
        href: "/analysis/palm-foreign-seat",
        icon: Building2,
        iconCls: "text-amber-600",
        tag: "外资席位",
        title: "棕榈油外资席位研究",
        desc: "摩根大通、高盛（原乾坤期货）五年逐日持仓与价格关系：同期相关强、未来 20 日无预测力，五分组、净空偏离度轨道、水位与五个水分。",
        highlight: palmResearch?.highlight
          ? `摩根净空 ${palmResearch.highlight.jpmNetShortWan} 万手 · 高盛 ${palmResearch.highlight.gsNetShortWan} 万手 · 合计占前20空单 ${palmResearch.highlight.combinedShareShortPct}%`
          : null,
        updated: palmResearch?.fetch_date ?? null,
      },
      {
        href: "/analysis/soybean-oil-foreign-seat",
        icon: Building2,
        iconCls: "text-amber-700",
        tag: "外资席位",
        title: "豆油外资席位研究",
        desc: "摩根大通、高盛（原乾坤期货）五年逐日持仓与价格关系：同期相关强、未来 20 日无预测力，五分组、净空偏离度轨道、水位与五个水分。",
        highlight: soyResearch?.highlight
          ? `摩根净空 ${soyResearch.highlight.jpmNetShortWan} 万手 · 高盛 ${soyResearch.highlight.gsNetShortWan} 万手 · 合计占前20空单 ${soyResearch.highlight.combinedShareShortPct}%`
          : null,
        updated: soyResearch?.fetch_date ?? null,
      },
    ];
  }, [dash, marginLatest, y5, p5, seatResearch, palmResearch, soyResearch]);

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <Navbar />

      <main className="pt-20 pb-12 px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[var(--primary)]">
              <Activity className="w-4 h-4" />
              <span className="text-[10px] sm:text-xs font-bold tracking-widest uppercase">Futures Research Hub</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight mt-1">油脂期货研究 · 数据首页</h1>
            <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">
              豆油 · 棕榈油 · 豆粕 —— 价格、榨利、持仓与形态研究报告
              {quoteDate && <span className="ml-2 inline-block">行情日期 {quoteDate}</span>}
              {refreshedAt && <span className="ml-2 inline-block">刷新于 {refreshedAt}</span>}
            </p>
          </div>
          <button
            onClick={fetchAll}
            disabled={loading}
            className="btn btn-secondary cursor-pointer disabled:opacity-50 px-3 py-1.5 text-xs sm:text-sm inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            {loading ? "加载中..." : "刷新数据"}
          </button>
        </div>

        {allFailed && (
          <div className="p-3 rounded-lg bg-[var(--danger)]/10 text-[var(--danger)] text-xs">
            数据接口暂时不可用，请稍后点击「刷新数据」重试。
          </div>
        )}

        {/* 核心指标 */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          <KpiCard
            title="豆油 2705"
            tag="主力"
            value={fmtPrice(y5?.price)}
            unit="元/吨"
            delta={fmtPct(y5?.chgPct)}
            deltaNote="较前一交易日"
            deltaTone={y5?.chgPct == null ? "muted" : y5.chgPct >= 0 ? "up" : "down"}
            sub={
              y5?.oi != null ? (
                <>
                  持仓量 {fmtWan(y5.oi)} 万手
                  <span className={`ml-1.5 font-medium ${toneCls(y5.oiChgPct)}`}>
                    {y5.oiChgPct != null ? fmtPct(y5.oiChgPct) : ""}
                  </span>
                  {y5.oiChg != null && <span className="ml-1.5">（{fmtSigned(y5.oiChg)} 手）</span>}
                </>
              ) : (
                "持仓量数据加载中"
              )
            }
          />
          <KpiCard
            title="棕榈油 2705"
            tag="主力"
            value={fmtPrice(p5?.price)}
            unit="元/吨"
            delta={fmtPct(p5?.chgPct)}
            deltaNote="较前一交易日"
            deltaTone={p5?.chgPct == null ? "muted" : p5.chgPct >= 0 ? "up" : "down"}
            sub={
              p5?.oi != null ? (
                <>
                  持仓量 {fmtWan(p5.oi)} 万手
                  <span className={`ml-1.5 font-medium ${toneCls(p5.oiChgPct)}`}>
                    {p5.oiChgPct != null ? fmtPct(p5.oiChgPct) : ""}
                  </span>
                  {p5.oiChg != null && <span className="ml-1.5">（{fmtSigned(p5.oiChg)} 手）</span>}
                </>
              ) : (
                "持仓量数据加载中"
              )
            }
          />
          <KpiCard
            title="豆粕 2705"
            tag="主力"
            value={fmtPrice(m5?.price)}
            unit="元/吨"
            delta={fmtPct(m5?.chgPct)}
            deltaNote="较前一交易日"
            deltaTone={m5?.chgPct == null ? "muted" : m5.chgPct >= 0 ? "up" : "down"}
            sub={
              m5?.oi != null ? (
                <>
                  持仓量 {fmtWan(m5.oi)} 万手
                  <span className={`ml-1.5 font-medium ${toneCls(m5.oiChgPct)}`}>
                    {m5.oiChgPct != null ? fmtPct(m5.oiChgPct) : ""}
                  </span>
                </>
              ) : (
                "持仓量数据加载中"
              )
            }
          />
          <KpiCard
            title="现货榨利"
            value={marginLatest ? marginLatest.grossMargin.toFixed(1) : "—"}
            unit="元/吨"
            delta={marginDelta != null ? `${marginDelta > 0 ? "+" : ""}${marginDelta.toFixed(1)}` : undefined}
            deltaNote="较前一交易日"
            deltaTone={marginDelta == null ? "muted" : marginDelta >= 0 ? "up" : "down"}
            sub={
              marginLatest ? (
                <>
                  数据日 {marginLatest.date} · 盘面榨利{" "}
                  <span className={marginLatest.futuresMargin >= 0 ? UP_TEXT : DOWN_TEXT}>
                    {marginLatest.futuresMargin.toFixed(1)} 元/吨
                  </span>
                  <br />
                  豆油 {marginLatest.soybeanOilPrice} · 豆粕 {marginLatest.soybeanMealPrice} · 大豆 {marginLatest.soybeanNo2Price}
                </>
              ) : (
                "加载中..."
              )
            }
          />
          <KpiCard
            title="中粮席位·豆油2705"
            tag="净持仓"
            value={seatYSym.last != null ? fmtWan(seatYSym.last, 2) : "—"}
            unit="万手"
            delta={
              seatYSym.last != null && seatYSym.prev != null
                ? fmtSigned(seatYSym.last - seatYSym.prev)
                : undefined
            }
            deltaNote="手（较前日）"
            deltaTone={
              seatYSym.last != null && seatYSym.prev != null
                ? seatYSym.last - seatYSym.prev >= 0
                  ? "up"
                  : "down"
                : "muted"
            }
            sub={
              seatYSym.date ? (
                <>
                  最新席位日期 {seatYSym.date} · 绝对净持仓口径
                </>
              ) : (
                "加载中..."
              )
            }
          />
          <KpiCard
            title="中粮席位·棕榈2705"
            tag="净持仓"
            value={seatPSym.last != null ? fmtWan(seatPSym.last, 2) : "—"}
            unit="万手"
            delta={
              seatPSym.last != null && seatPSym.prev != null
                ? fmtSigned(seatPSym.last - seatPSym.prev)
                : undefined
            }
            deltaNote="手（较前日）"
            deltaTone={
              seatPSym.last != null && seatPSym.prev != null
                ? seatPSym.last - seatPSym.prev >= 0
                  ? "up"
                  : "down"
                : "muted"
            }
            sub={
              seatPSym.date ? (
                <>
                  最新席位日期 {seatPSym.date} · 绝对净持仓口径
                </>
              ) : (
                "加载中..."
              )
            }
          />
          <KpiCard
            title="豆油基差"
            tag="现货"
            value={oilBasis != null ? fmtPrice(oilBasis) : "—"}
            unit="元/吨"
            delta={oilBasisDelta != null ? fmtSigned(Math.round(oilBasisDelta)) : undefined}
            deltaNote="较前日"
            deltaTone={oilBasisDelta == null ? "muted" : oilBasisDelta >= 0 ? "up" : "down"}
            sub={
              marginLatest ? (
                <>
                  豆粕基差 {mealBasis != null ? fmtPrice(mealBasis) : "—"} · 油粕比 {oilMealRatio != null ? oilMealRatio.toFixed(2) : "—"}
                  <br />
                  豆油基差率 {basisRate != null ? `${basisRate.toFixed(2)}%` : "—"} · {marginLatest.date}
                </>
              ) : (
                "加载中..."
              )
            }
          />
          <KpiCard
            title="豆棕价差"
            tag="2705"
            value={ypSpread != null ? fmtPrice(ypSpread) : "—"}
            unit="元/吨"
            delta={ypDelta != null ? fmtSigned(Math.round(ypDelta)) : undefined}
            deltaNote="较前日"
            deltaTone={ypDelta == null ? "muted" : ypDelta >= 0 ? "up" : "down"}
            sub={
              y5?.price != null && p5?.price != null ? (
                <>
                  豆油 {fmtPrice(y5.price)} − 棕榈油 {fmtPrice(p5.price)}
                  <br />
                  价差 = Y2705 − P2705 · {spreads?.dates?.[ypLast.dateIdx] ?? quoteDate ?? "—"}
                </>
              ) : (
                "加载中..."
              )
            }
          />
          <KpiCard
            title="豆油仓单"
            tag="注册"
            value={whY.last != null ? (whY.last * 10 / 10000).toFixed(1) : "—"}
            unit="万吨"
            delta={whY.last != null && whY.prev != null ? fmtSignedFixed((whY.last - whY.prev) * 10 / 10000, 1) : undefined}
            deltaNote="较前日"
            deltaTone={whY.last != null && whY.prev != null ? (whY.last - whY.prev >= 0 ? "up" : "down") : "muted"}
            sub={
              warehouse ? (
                <>
                  棕榈油 {lotsToWanTon(whP.last)?.toFixed(1) ?? "—"} · 豆粕 {lotsToWanTon(whM.last)?.toFixed(1) ?? "—"} 万吨
                  <br />
                  大商所注册仓单 · {warehouse.dates?.[whY.dateIdx] ?? "—"}
                </>
              ) : (
                "加载中..."
              )
            }
          />
          <KpiCard
            title="前20净持仓·豆油"
            tag="2705"
            value={stY.last != null ? `${stY.last > 0 ? "+" : ""}${(stY.last / 10000).toFixed(2)}` : "—"}
            unit="万手"
            delta={stY.last != null && stY.prev != null ? fmtSignedFixed((stY.last - stY.prev) / 10000, 2) : undefined}
            deltaNote="万手（较前日）"
            deltaTone={stY.last != null && stY.prev != null ? (stY.last - stY.prev >= 0 ? "up" : "down") : "muted"}
            sub={
              seatTop20 ? (
                <>
                  棕榈油 {stP.last != null ? `${stP.last > 0 ? "+" : ""}${(stP.last / 10000).toFixed(2)}` : "—"} · 豆粕{" "}
                  {stM.last != null ? `${stM.last > 0 ? "+" : ""}${(stM.last / 10000).toFixed(2)}` : "—"} 万手
                  <br />
                  前 20 会员多单−空单 · {stYDate ?? "—"}
                </>
              ) : (
                "加载中..."
              )
            }
          />
        </div>

        {/* 外盘定价锚 */}
        {extra?.global?.length ? (
          <section>
            <div className="flex items-end justify-between gap-2 mb-2">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-[var(--primary)]" />
                外盘定价锚
              </h2>
              <span className="text-[10px] text-[var(--muted)]">外盘期货与汇率实时 · 红涨绿跌</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {extra.global.map((g) => (
                <div key={g.sym} className="card px-3 py-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-[var(--muted)] truncate">{g.name}</span>
                    <span className="text-[9px] text-[var(--muted)] shrink-0">{g.sym}</span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-base font-bold tracking-tight truncate">
                      {g.price != null
                        ? g.price.toLocaleString("zh-CN", {
                            minimumFractionDigits: g.decimals,
                            maximumFractionDigits: g.decimals,
                          })
                        : "—"}
                    </span>
                    <span className={`text-[11px] font-semibold shrink-0 ${toneCls(g.chgPct)}`}>
                      {g.chgPct != null ? `${g.chgPct > 0 ? "+" : ""}${g.chgPct.toFixed(2)}%` : "—"}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[9px] text-[var(--muted)] truncate">
                    {g.date ?? ""} {g.time ?? ""}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* 图表区 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ChartPanel title="榨利走势" note={marginLatest ? `近 ${margin?.length ?? 0} 个交易日 · 截至 ${marginLatest.date}` : "加载中"}>
            {margin?.length ? (
              <MarginTrendChart data={margin} />
            ) : (
              <div className="h-[290px] flex items-center justify-center text-xs text-[var(--muted)]">加载中...</div>
            )}
          </ChartPanel>
          <ChartPanel title="主力合约价格走势" note="豆油 2705 / 棕榈油 2705">
            {dash?.history?.Y2705 || dash?.history?.P2705 ? (
              <PriceTrendChart y={dash?.history?.Y2705 ?? null} p={dash?.history?.P2705 ?? null} />
            ) : (
              <div className="h-[290px] flex items-center justify-center text-xs text-[var(--muted)]">加载中...</div>
            )}
          </ChartPanel>
          <ChartPanel title="主力持仓量（OI）" note="豆油 2705 / 棕榈油 2705">
            {dash?.history?.Y2705 || dash?.history?.P2705 ? (
              <OiTrendChart y={dash?.history?.Y2705 ?? null} p={dash?.history?.P2705 ?? null} />
            ) : (
              <div className="h-[270px] flex items-center justify-center text-xs text-[var(--muted)]">加载中...</div>
            )}
          </ChartPanel>
          <ChartPanel title="中粮期货席位净持仓" note="豆油 2705 / 棕榈油 2705 · 近 60 日">
            {seatSeries.dates.length ? (
              <SeatPositionChart data={seatSeries} />
            ) : (
              <div className="h-[270px] flex items-center justify-center text-xs text-[var(--muted)]">加载中...</div>
            )}
          </ChartPanel>
          <ChartPanel title="期限结构（豆油 / 棕榈油）" note={term?.date ? `活跃月份收盘 · ${term.date}` : "加载中"}>
            {term && (term.Y.length || term.P.length) ? (
              <TermStructureChart ys={term.Y} ps={term.P} />
            ) : (
              <div className="h-[270px] flex items-center justify-center text-xs text-[var(--muted)]">加载中...</div>
            )}
          </ChartPanel>
          <ChartPanel title="现货基差走势" note={margin?.length ? `豆油 / 豆粕 · 近 ${margin.length} 个交易日` : "加载中"}>
            {margin?.length ? (
              <BasisChart data={margin} />
            ) : (
              <div className="h-[270px] flex items-center justify-center text-xs text-[var(--muted)]">加载中...</div>
            )}
          </ChartPanel>
          <ChartPanel title="豆棕价差与油粕比" note="豆棕 Y2705−P2705 · 油粕比（现货）">
            {spreads || margin?.length ? (
              <SpreadRatioChart spreads={spreads} margin={margin} />
            ) : (
              <div className="h-[270px] flex items-center justify-center text-xs text-[var(--muted)]">加载中...</div>
            )}
          </ChartPanel>
          <ChartPanel
            title="大商所注册仓单"
            note={warehouse?.dates?.length ? `豆油 / 棕榈油 / 豆粕 · ${warehouse.dates.length} 个交易日` : "加载中"}
          >
            {warehouse?.dates?.length ? (
              <WarehouseChart data={warehouse} />
            ) : (
              <div className="h-[270px] flex items-center justify-center text-xs text-[var(--muted)]">加载中...</div>
            )}
          </ChartPanel>
        </div>

        {/* 前 20 会员净持仓 */}
        <div className="card p-3.5 sm:p-4">
          <div className="flex items-baseline justify-between gap-2 mb-0.5">
            <h3 className="text-sm font-bold">前 20 名会员净持仓（主力合约）</h3>
            <span className="text-[10px] text-[var(--muted)]">
              {seatTop20
                ? `多单−空单 · 近 ${seatTop20.Y2705?.dates?.length ?? 0} 个交易日 · 截至 ${seatTop20.Y2705?.dates?.slice(-1)[0] ?? "—"}`
                : "加载中"}
            </span>
          </div>
          <div className="mt-1">
            {seatTop20 ? (
              <SeatTop20Chart data={seatTop20} />
            ) : (
              <div className="h-[290px] flex items-center justify-center text-xs text-[var(--muted)]">加载中...</div>
            )}
          </div>
        </div>

        {/* 形态预判状态条 */}
        {dash?.shape && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="card p-3.5">
              <div className="text-[11px] text-[var(--muted)]">2705 形态预判</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-bold text-[#E24B4A]">{dash.shape.verdict ?? "—"}</span>
                <span className="text-[10px] text-[var(--muted)]">基于期初价历史分位</span>
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--muted)] leading-relaxed">
                Y2705 分位 {dash.shape.contracts.Y2705?.quantile ?? "—"}%（距高点 {dash.shape.contracts.Y2705?.offHigh ?? "—"}%）
                <br />
                P2705 分位 {dash.shape.contracts.P2705?.quantile ?? "—"}%（距高点 {dash.shape.contracts.P2705?.offHigh ?? "—"}%）
              </div>
            </div>
            <div className="card p-3.5">
              <div className="text-[11px] text-[var(--muted)]">形态验证（豆油 + 棕榈油全部合约年）</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-bold">
                  {dash.shape.validation ? `${dash.shape.validation.aboveStart}/${dash.shape.validation.total}` : "—"}
                </span>
                <span className="text-[10px] text-[var(--muted)]">曾高于期初</span>
                <span className="text-base font-bold">
                  {dash.shape.validation ? `${dash.shape.validation.pullback}/${dash.shape.validation.total}` : "—"}
                </span>
                <span className="text-[10px] text-[var(--muted)]">有回落</span>
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--muted)] leading-relaxed">
                「先扬后抑」形态几乎无例外；结局取决于高点出现在窗口的早/晚。
              </div>
            </div>
            <div className="card p-3.5">
              <div className="text-[11px] text-[var(--muted)]">持仓自峰顶减仓进度（近月 2701）</div>
              <div className="mt-1 space-y-1 text-[11px] leading-relaxed">
                {dash.shape.oiCurrent.length ? (
                  dash.shape.oiCurrent.map((c) => (
                    <div key={c.sym} className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{c.sym}</span>
                      <span className="text-[var(--muted)]">
                        峰 {c.peakDate} · 已减{" "}
                        <span className="font-semibold text-[var(--muted)]">{c.declined}%</span> · 价{" "}
                        <span className={toneCls(c.priceFromPeak)}>{fmtPct(c.priceFromPeak)}</span>
                      </span>
                    </div>
                  ))
                ) : (
                  <span className="text-[var(--muted)]">—</span>
                )}
              </div>
              <div className="mt-1.5 text-[10px] text-[var(--muted)]">研究数据截至 {dash.shape.fetchDate ?? "—"}</div>
            </div>
          </div>
        )}

        {/* 油脂快讯与数据日历 */}
        {extra && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="card p-4 lg:col-span-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <h2 className="text-sm font-bold flex items-center gap-1.5">
                  <Newspaper className="w-4 h-4 text-[var(--primary)]" />
                  油脂快讯
                </h2>
                <span className="text-[10px] text-[var(--muted)]">
                  东方财富关键词资讯 · 豆油 / 棕榈油 / 豆粕 / 大豆 / 油脂 / 菜籽油
                </span>
              </div>
              {extra.news?.length ? (
                <ul className="mt-2.5 divide-y divide-[var(--border)]">
                  {extra.news.map((n, i) => (
                    <li key={i} className="py-1.5 flex items-start gap-2 text-[12px] leading-snug">
                      <span className="shrink-0 text-[10px] text-[var(--muted)] tabular-nums mt-0.5">
                        {n.date} {n.time}
                      </span>
                      {n.url ? (
                        <a
                          href={n.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-[var(--primary)] transition-colors"
                        >
                          {n.title}
                        </a>
                      ) : (
                        <span>{n.title}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-3 text-xs text-[var(--muted)]">暂无匹配快讯</div>
              )}
            </div>
            <div className="card p-4">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-[var(--primary)]" />
                数据发布日历
              </h2>
              {extra.calendar?.length ? (
                <ul className="mt-2.5 space-y-2">
                  {extra.calendar.map((c, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="shrink-0 w-11 text-[11px] font-semibold tabular-nums">{c.date.slice(5)}</span>
                      <div className="min-w-0">
                        <div className="text-[12px] font-medium leading-tight">{c.label}</div>
                        <div className="text-[10px] text-[var(--muted)] mt-0.5">
                          {c.desc} · {c.daysUntil === 0 ? "今天" : c.daysUntil === 1 ? "明天" : `${c.daysUntil} 天后`}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-3 text-xs text-[var(--muted)]">暂无</div>
              )}
              <div className="mt-3 pt-2 border-t border-[var(--border)] text-[10px] text-[var(--muted)]">
                按固定发布节奏推算，节假日可能顺延
              </div>
            </div>
          </div>
        )}

        {/* 研究报告列表 */}
        <section>
          <div className="flex items-end justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 text-[var(--primary)]" />
                研究报告
              </h2>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">油脂期货专题研究，点击进入完整报告</p>
            </div>
            <Link
              href="/analysis"
              className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-[var(--primary)] hover:underline shrink-0"
            >
              全部报告 <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {reports.map((r) => {
              const Icon = r.icon;
              return (
                <Link
                  key={r.href}
                  href={r.href}
                  className="card p-4 group flex flex-col hover:border-[var(--primary)]/60 hover:shadow-md transition-all"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`w-7 h-7 rounded-lg bg-[var(--card-hover)] flex items-center justify-center ${r.iconCls}`}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-[10px] font-medium text-[var(--muted)] tracking-wide">{r.tag}</span>
                    <ArrowUpRight className="ml-auto w-4 h-4 text-[var(--muted)] opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <h3 className="text-sm font-bold">{r.title}</h3>
                  <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed flex-1">{r.desc}</p>
                  {r.highlight && (
                    <div className="mt-2.5 text-[11px] font-semibold text-[var(--foreground)]">{r.highlight}</div>
                  )}
                  <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex items-center justify-between text-[10px] text-[var(--muted)]">
                    <span>{r.updated ? `更新 ${r.updated}` : "更新时间 —"}</span>
                    <span className="inline-flex items-center gap-0.5 text-[var(--primary)] font-medium">
                      查看报告 <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] py-6 px-4 text-[11px] text-[var(--muted)]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            DATAVIEW · 油脂期货研究 · 行情来自新浪财经，榨利来自公开数据接口，仓单来自东方财富，外盘/快讯来自新浪财经
          </span>
          <span className="opacity-70">数据仅供研究参考，不构成投资建议</span>
        </div>
      </footer>
    </div>
  );
}
