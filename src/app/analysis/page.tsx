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
  Clock,
  Database,
  FlaskConical,
  Landmark,
  RefreshCw,
} from "lucide-react";

interface Quote {
  sym: string;
  price?: number;
  chgPct?: number | null;
  ok: boolean;
}

interface ShapeInfo {
  fetchDate: string | null;
  validation: { total: number; aboveStart: number; pullback: number; peakBeforeEnd: number } | null;
  verdict: string | null;
}

interface DashboardResp {
  success: boolean;
  quotes: Quote[];
  shape: ShapeInfo;
  updates: {
    soybeanOil: string | null;
    palmOil: string | null;
    shapeResearch: string | null;
    database: string | null;
    databaseTables: number | null;
  };
}

interface MarginLite {
  date: string;
  grossMargin: number;
  futuresMargin: number;
}

interface SeatLite {
  fetch_date: string;
  highlight: { date: string; netWan: number; stateKey: number; stateLabel: string; lvlPct: number; spdPct: number };
}

interface PalmLite {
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

const fmtPrice = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("zh-CN", { maximumFractionDigits: 0 });
const fmtPct = (v: number | null | undefined) =>
  v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
const toneCls = (v: number | null | undefined) =>
  v == null ? "text-[var(--muted)]" : v >= 0 ? "text-[#E24B4A]" : "text-[#1D9E75]";

interface ReportCard {
  href: string;
  icon: React.ElementType;
  accent: string;
  tag: string;
  title: string;
  desc: string;
  highlight: string | null;
  sub: string | null;
  updated: string | null;
}

export default function ReportsCenterPage() {
  const [dash, setDash] = useState<DashboardResp | null>(null);
  const [marginLatest, setMarginLatest] = useState<MarginLite | null>(null);
  const [seat, setSeat] = useState<SeatLite | null>(null);
  const [palm, setPalm] = useState<PalmLite | null>(null);
  const [soy, setSoy] = useState<PalmLite | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshedAt, setRefreshedAt] = useState("");

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const safeJson = (url: string) =>
      fetch(url, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null);
    const [d, m, sr, pr, syr] = await Promise.all([
      safeJson("/api/futures-dashboard"),
      safeJson("/api/crush-margin?recent=5"),
      safeJson("/api/dce-seat-research?lite=1"),
      safeJson("/api/palm-foreign-seat-research?lite=1"),
      safeJson("/api/soybean-oil-foreign-seat-research?lite=1"),
    ]);
    if (d?.success) setDash(d);
    if (m?.success && Array.isArray(m.data) && m.data.length) setMarginLatest(m.data[m.data.length - 1]);
    if (sr?.success && sr.data) setSeat(sr.data);
    if (pr?.success && pr.data) setPalm(pr.data);
    if (syr?.success && syr.data) setSoy(syr.data);
    setRefreshedAt(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const q = useCallback((sym: string) => dash?.quotes.find((x) => x.sym === sym), [dash]);
  const y5 = q("Y2705");
  const p5 = q("P2705");

  /** 返回 最近更新日期（取数据日期与其源更新时间的最大可读值） */
  const priceReports = useMemo<ReportCard[]>(() => {
    const sh = dash?.shape;
    return [
      {
        href: "/analysis/crush-margin",
        icon: Calculator,
        accent: "#3B82F6",
        tag: "榨利 · 基差",
        title: "大豆榨利分析",
        desc: "进口大豆压榨利润拆解（豆油 / 豆粕 / 大豆 + 基差），油粕比与主力合约持仓结构，年度复合对比。",
        highlight: marginLatest
          ? `现货榨利 ${marginLatest.grossMargin.toFixed(1)} 元/吨 · 盘面榨利 ${marginLatest.futuresMargin.toFixed(1)} 元/吨`
          : null,
        sub: marginLatest ? `数据日 ${marginLatest.date}` : null,
        updated: marginLatest?.date ?? null,
      },
      {
        href: "/analysis/soybean-oil-y01",
        icon: BarChart3,
        accent: "#D97706",
        tag: "豆油 Y",
        title: "豆油主力分析",
        desc: "01 / 05 / 09 主力合约同比走势、月度跳涨规律与年度形态对照。",
        highlight: y5?.price != null ? `Y2705 ${fmtPrice(y5.price)} 元/吨（${fmtPct(y5.chgPct)}）` : null,
        sub: "豆油 2705 最新价与涨跌",
        updated: dash?.updates?.soybeanOil ?? null,
      },
      {
        href: "/analysis/palm-oil-p01",
        icon: BarChart3,
        accent: "#EA580C",
        tag: "棕榈油 P",
        title: "棕榈油主力分析",
        desc: "01 / 05 / 09 主力合约同比走势，与豆油的价差和季节性对照。",
        highlight: p5?.price != null ? `P2705 ${fmtPrice(p5.price)} 元/吨（${fmtPct(p5.chgPct)}）` : null,
        sub: "棕榈油 2705 最新价与涨跌",
        updated: dash?.updates?.palmOil ?? null,
      },
      {
        href: "/analysis/oil-shape-research",
        icon: FlaskConical,
        accent: "#6366F1",
        tag: "形态研究",
        title: "油脂形态研究",
        desc: "「先扬后抑」形态验证、期初价分位信号、持仓量二次分析与 2705 合约预判。",
        highlight: sh?.validation
          ? `${sh.validation.aboveStart}/${sh.validation.total} 先扬后抑成立 · 2705 预判「${sh.verdict ?? "—"}」`
          : null,
        sub: "涵盖豆油与棕榈油全部 01 / 05 / 09 合约年",
        updated: sh?.fetchDate ?? null,
      },
    ];
  }, [dash, marginLatest, y5, p5]);

  const seatReports = useMemo<ReportCard[]>(() => {
    return [
      {
        href: "/analysis/dce-seat-research",
        icon: Landmark,
        accent: "#C0392B",
        tag: "席位研究 · 中粮",
        title: "中粮豆油席位研究",
        desc: "大商所前 20 名会员中中粮期货席位的五年多空持仓与价格关系：两个口径、状态规则、当前读数与四个水分。",
        highlight: seat?.highlight
          ? `最新合计净空 ${seat.highlight.netWan} 万手 · ${seat.highlight.stateLabel}（水位 ${seat.highlight.lvlPct} 分位）`
          : null,
        sub: "豆油 01 / 05 / 09 全合约合计",
        updated: seat?.fetch_date ?? null,
      },
      {
        href: "/analysis/palm-foreign-seat",
        icon: Building2,
        accent: "#C99700",
        tag: "席位研究 · 外资",
        title: "棕榈油外资席位研究",
        desc: "摩根大通、高盛（原乾坤期货）五年逐日持仓：同期相关强、未来 20 日无预测力，五分组、净空轨道偏离度检验、水位读数与五个水分。",
        highlight: palm?.highlight
          ? `摩根净空 ${palm.highlight.jpmNetShortWan} 万手 · 高盛 ${palm.highlight.gsNetShortWan} 万手 · 合计占前20空单 ${palm.highlight.combinedShareShortPct}%`
          : null,
        sub: "棕榈油 01 / 05 / 09 合约 · 中粮作对照",
        updated: palm?.fetch_date ?? null,
      },
      {
        href: "/analysis/soybean-oil-foreign-seat",
        icon: Building2,
        accent: "#B45309",
        tag: "席位研究 · 外资",
        title: "豆油外资席位研究",
        desc: "摩根大通、高盛（原乾坤期货）五年逐日持仓：同期相关强、未来 20 日无预测力，五分组、净空轨道偏离度检验、水位读数与五个水分。",
        highlight: soy?.highlight
          ? `摩根净空 ${soy.highlight.jpmNetShortWan} 万手 · 高盛 ${soy.highlight.gsNetShortWan} 万手 · 合计占前20空单 ${soy.highlight.combinedShareShortPct}%`
          : null,
        sub: "豆油 01 / 05 / 09 合约 · 中粮作对照",
        updated: soy?.fetch_date ?? null,
      },
    ];
  }, [seat, palm, soy]);

  const totalReports = priceReports.length + seatReports.length;

  const renderCard = (r: ReportCard) => {
    const Icon = r.icon;
    return (
      <Link
        key={r.href}
        href={r.href}
        className="card p-4 sm:p-5 group flex flex-col hover:border-[var(--primary)]/60 hover:shadow-md transition-all"
        style={{ borderTop: `3px solid ${r.accent}` }}
      >
        <div className="flex items-center gap-2 mb-2.5">
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: `${r.accent}18`, color: r.accent }}
          >
            <Icon className="w-4 h-4" />
          </span>
          <span className="text-[10px] font-semibold tracking-wide text-[var(--muted)]">{r.tag}</span>
          <ArrowUpRight className="ml-auto w-4 h-4 text-[var(--muted)] opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
        <h3 className="text-base sm:text-lg font-bold tracking-tight">{r.title}</h3>
        <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed flex-1">{r.desc}</p>
        {r.highlight && (
          <div
            className="mt-3 rounded-lg px-3 py-2 text-[11px] font-semibold leading-relaxed"
            style={{ background: "var(--card-hover)" }}
          >
            {r.highlight}
            {r.sub && <div className="text-[10px] font-normal text-[var(--muted)] mt-0.5">{r.sub}</div>}
          </div>
        )}
        <div className="mt-3 pt-2.5 border-t border-[var(--border)] flex items-center justify-between text-[10px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {r.updated ? `更新 ${r.updated}` : "更新时间 —"}
          </span>
          <span className="inline-flex items-center gap-0.5 font-semibold text-[13px] sm:text-sm" style={{ color: r.accent }}>
            阅读报告 <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <Navbar />
      <main className="pt-20 pb-12 px-3 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[var(--primary)]">
              <Activity className="w-4 h-4" />
              <span className="text-[10px] sm:text-xs font-bold tracking-widest uppercase">Research Center · 研究报告</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight mt-1">油脂期货研究报告</h1>
            <p className="text-xs sm:text-sm text-[var(--muted)] mt-1 max-w-2xl">
              共 {totalReports} 篇专题：价格走势、榨利基差、形态规律与席位资金。每个交易日收盘后由脚本自动抓取复算，点击卡片阅读全文。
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

        <section>
          <div className="flex items-center gap-2 mb-3">
            <span className="inline-block rounded-sm" style={{ width: 3, height: 14, background: "#3B82F6" }} />
            <h2 className="text-sm sm:text-base font-bold">价格 · 榨利 · 形态</h2>
            <span className="text-[10px] text-[var(--muted)]">{priceReports.length} 篇</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{priceReports.map(renderCard)}</div>
        </section>

        <section>
          <div className="flex items-center gap-2 mb-3">
            <span className="inline-block rounded-sm" style={{ width: 3, height: 14, background: "#C0392B" }} />
            <h2 className="text-sm sm:text-base font-bold">席位 · 资金</h2>
            <span className="text-[10px] text-[var(--muted)]">{seatReports.length} 篇</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{seatReports.map(renderCard)}</div>
        </section>

        <Link
          href="/database"
          className="card p-4 flex items-center gap-3 hover:border-[var(--primary)]/60 hover:shadow-md transition-all group"
        >
          <span className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
            <Database className="w-[18px] h-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold">研究数据库</div>
            <div className="text-[11px] text-[var(--muted)] mt-0.5">
              报告背后的原始数据都在这里：{dash?.updates?.databaseTables ?? "—"} 张表，可在线浏览与下载 SQLite
              {dash?.updates?.database && <span> · 更新 {dash.updates.database}</span>}
            </div>
          </div>
          <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[var(--primary)] shrink-0">
            进入 <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
      </main>
    </div>
  );
}
