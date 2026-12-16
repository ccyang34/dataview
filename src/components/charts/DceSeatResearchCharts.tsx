"use client";

import React, { useMemo } from "react";
import ReactECharts from "echarts-for-react";
import { ReportToc, TocItem } from "./ReportToc";
import { useThemeColors } from "./HomeCharts";
import {
  DceSeatResearchData,
  SEAT_AMBER,
  SEAT_BLUE,
  SEAT_GREEN,
  SEAT_RED,
} from "@/lib/dce-seat-research";
import { AlertTriangle, ArrowDownRight, Eye, Info, Landmark, Layers, Scale } from "lucide-react";

const TOC: TocItem[] = [
  { id: "tldr", label: "核心结论与当前读数", group: "先看这里" },
  { id: "structure", label: "五年结构：搬运带", group: "五年结构" },
  { id: "caliber1", label: "口径一：单个 05 合约", group: "规律检验" },
  { id: "caliber2", label: "口径二：全合约合计", group: "规律检验" },
  { id: "share", label: "份额视角：占前20比重", group: "规律检验" },
  { id: "state", label: "状态规则与当前读数", group: "状态规则" },
  { id: "caveats", label: "四个必须扣掉的水分", group: "局限与用法" },
  { id: "method", label: "口径、怎么用与更新", group: "局限与用法" },
];

const fmtPct = (v: number | null | undefined, digits = 1) =>
  v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(digits)}%`;
const fmtWan = (v: number | null | undefined, digits = 1) => (v == null ? "—" : `${(v / 10000).toFixed(digits)} 万手`);
const fmtShort = (d: string) => (d.length >= 10 ? d.slice(5) : d);
const tone = (v: number | null | undefined) =>
  v == null ? "text-[var(--muted)]" : v >= 0 ? "text-[#E24B4A]" : "text-[#1D9E75]";

function Card({
  id,
  title,
  desc,
  tag,
  children,
}: {
  id?: string;
  title: string;
  desc?: React.ReactNode;
  tag?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="card p-4 sm:p-5 mb-4" style={{ scrollMarginTop: 92 }}>
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <h2 className="text-base sm:text-lg font-bold">{title}</h2>
        {tag && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--card-hover)] text-[var(--muted)] font-medium">
            {tag}
          </span>
        )}
      </div>
      {desc && <div className="text-xs text-[var(--muted)] mb-3 leading-relaxed">{desc}</div>}
      {children}
    </section>
  );
}

export function DceSeatResearchCharts({ data }: { data: DceSeatResearchData }) {
  const t = useThemeColors();
  const { sample, summary, series, structure, patterns, contracts05, mainStats, share, y2705Series } = data;
  const cur = patterns.current;

  const common = {
    backgroundColor: "transparent",
    textStyle: { color: t.fg, fontFamily: "inherit" },
  };

  /* 图 1：五年全景 —— 主力价格 + 净空规模 + 高位停滞区间 */
  const panoramaOption = useMemo(() => {
    const netWan = series.net.map((v) => +(v / 10000).toFixed(2));
    const stateLabels: Record<number, string> = { 1: "高位+高速加空", 2: "高位+加空停滞", 3: "净空低位", 0: "—" };
    return {
      ...common,
      tooltip: {
        trigger: "axis",
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0]?.dataIndex;
          if (i == null) return "";
          const st = series.state[i];
          return [
            `<b>${series.dates[i]}</b>`,
            `主力 ${series.mainContract[i]} 收盘：${series.price[i]}`,
            `中粮净空规模：${netWan[i]} 万手`,
            `20日加空：${series.d20[i] == null ? "—" : (series.d20[i]! / 10000).toFixed(2) + " 万手"}`,
            `规模水位：${series.lvl[i] == null ? "—" : Math.round(series.lvl[i]! * 100) + "%"} · 加空速度：${
              series.spd[i] == null ? "—" : Math.round(series.spd[i]! * 100) + "%"
            }`,
            `状态：${st == null ? "—" : stateLabels[st] ?? "—"}`,
          ].join("<br/>");
        },
      },
      legend: { data: ["豆油主力收盘价", "中粮净空规模"], top: 0, textStyle: { color: t.muted, fontSize: 11 } },
      grid: { left: 52, right: 56, top: 36, bottom: 48 },
      xAxis: {
        type: "category",
        data: series.dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.floor(series.dates.length / 6) },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: [
        {
          type: "value",
          name: "元/吨",
          scale: true,
          nameTextStyle: { color: t.muted, fontSize: 10 },
          axisLabel: { color: t.muted, fontSize: 10 },
          splitLine: { lineStyle: { color: t.split } },
        },
        {
          type: "value",
          name: "净空(万手)",
          nameTextStyle: { color: t.muted, fontSize: 10 },
          axisLabel: { color: t.muted, fontSize: 10, formatter: (v: number) => `${v}` },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "豆油主力收盘价",
          type: "line",
          data: series.price,
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.8, color: t.fg },
          itemStyle: { color: t.fg },
          z: 3,
        },
        {
          name: "中粮净空规模",
          type: "line",
          data: netWan,
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.2, color: SEAT_RED },
          itemStyle: { color: SEAT_RED },
          areaStyle: { color: SEAT_RED, opacity: 0.18 },
          z: 2,
          markArea: {
            silent: true,
            itemStyle: { color: SEAT_GREEN, opacity: 0.16 },
            data: structure.stallRanges.map((r) => [{ xAxis: r.start }, { xAxis: r.end }]),
          },
        },
      ],
    };
  }, [series, structure.stallRanges, t, common]);

  /* 图 2：周度分交割月份族空单面积叠加 */
  const familyOption = useMemo(() => {
    const mk = (name: string, arr: number[], color: string, stack = "s") => ({
      name,
      type: "line",
      stack,
      data: arr.map((v) => +(v / 10000).toFixed(2)),
      showSymbol: false,
      smooth: 0.1,
      lineStyle: { width: 0.6, color },
      itemStyle: { color },
      areaStyle: { color, opacity: 0.82 },
      emphasis: { focus: "series" },
    });
    return {
      ...common,
      tooltip: {
        trigger: "axis",
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number) => `${Number(v).toFixed(2)} 万手`,
      },
      legend: { data: ["01 月", "05 月", "09 月", "其他月份", "合计"], top: 0, textStyle: { color: t.muted, fontSize: 11 } },
      grid: { left: 50, right: 18, top: 36, bottom: 30 },
      xAxis: {
        type: "category",
        data: structure.weekly.dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.floor(structure.weekly.dates.length / 6) },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        name: "空单(万手)",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [
        mk("01 月", structure.weekly.f01, SEAT_BLUE),
        mk("05 月", structure.weekly.f05, SEAT_RED),
        mk("09 月", structure.weekly.f09, SEAT_GREEN),
        mk("其他月份", structure.weekly.other, "#9C9C9C"),
        {
          name: "合计",
          type: "line",
          data: structure.weekly.total.map((v) => +(v / 10000).toFixed(2)),
          showSymbol: false,
          lineStyle: { width: 1.5, color: t.fg },
          itemStyle: { color: t.fg },
        },
      ],
    };
  }, [structure.weekly, t, common]);

  /* 图 3：六个 05 合约 建仓期 vs 见顶后 */
  const c05Option = useMemo(
    () => ({
      ...common,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number) => (v == null ? "未到期" : `${v > 0 ? "+" : ""}${Number(v).toFixed(1)}%`),
      },
      legend: { data: ["建仓期涨跌", "见顶后涨跌"], top: 0, textStyle: { color: t.muted, fontSize: 11 } },
      grid: { left: 46, right: 16, top: 36, bottom: 26 },
      xAxis: {
        type: "category",
        data: contracts05.map((c) => c.sym),
        axisLabel: { color: t.muted, fontSize: 11 },
        axisLine: { lineStyle: { color: t.border } },
      },
      yAxis: {
        type: "value",
        name: "%",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [
        {
          name: "建仓期涨跌",
          type: "bar",
          data: contracts05.map((c) => c.buildPct),
          itemStyle: { color: SEAT_BLUE, borderRadius: [3, 3, 0, 0] },
          label: { show: true, position: "top", color: SEAT_BLUE, fontSize: 10, formatter: (p: { value: number }) => `${p.value > 0 ? "+" : ""}${p.value.toFixed(1)}` },
        },
        {
          name: "见顶后涨跌",
          type: "bar",
          data: contracts05.map((c) => (c.isCurrent ? null : c.afterPct)),
          itemStyle: { color: SEAT_AMBER, borderRadius: [3, 3, 0, 0] },
          label: { show: true, position: "top", color: SEAT_AMBER, fontSize: 10, formatter: (p: { value: number }) => (p.value == null ? "未到期" : `${p.value > 0 ? "+" : ""}${p.value.toFixed(1)}`) },
        },
      ],
    }),
    [contracts05, t, common]
  );

  /* 图 4：Y2705 合约本体 —— 价格 vs 该合约中粮净空 */
  const y2705Option = useMemo(
    () => ({
      ...common,
      tooltip: {
        trigger: "axis",
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0]?.dataIndex;
          if (i == null) return "";
          const net = y2705Series.net[i];
          return `<b>${y2705Series.dates[i]}</b><br/>Y2705 收盘 ${y2705Series.price[i]} 元/吨<br/>该合约中粮净空 ${
            net == null ? "—" : (net / 10000).toFixed(2) + " 万手（空单 " + ((y2705Series.short[i] ?? 0) / 10000).toFixed(2) + " 万手）"
          }`;
        },
      },
      legend: { data: ["Y2705 收盘价", "该合约中粮净空"], top: 0, textStyle: { color: t.muted, fontSize: 11 } },
      grid: { left: 52, right: 52, top: 36, bottom: 28 },
      xAxis: {
        type: "category",
        data: y2705Series.dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.floor(y2705Series.dates.length / 5), formatter: fmtShort },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: [
        {
          type: "value",
          name: "元/吨",
          scale: true,
          nameTextStyle: { color: t.muted, fontSize: 10 },
          axisLabel: { color: t.muted, fontSize: 10 },
          splitLine: { lineStyle: { color: t.split } },
        },
        {
          type: "value",
          name: "净空(万手)",
          nameTextStyle: { color: t.muted, fontSize: 10 },
          axisLabel: { color: t.muted, fontSize: 10 },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "Y2705 收盘价",
          type: "line",
          data: y2705Series.price,
          showSymbol: false,
          lineStyle: { width: 2, color: t.fg },
          itemStyle: { color: t.fg },
        },
        {
          name: "该合约中粮净空",
          type: "line",
          yAxisIndex: 1,
          data: y2705Series.net.map((v) => (v == null ? null : +(v / 10000).toFixed(2))),
          showSymbol: false,
          lineStyle: { width: 1.4, color: SEAT_RED },
          itemStyle: { color: SEAT_RED },
          areaStyle: { color: SEAT_RED, opacity: 0.16 },
        },
      ],
    }),
    [y2705Series, t, common]
  );

  /* 图 5：五分组 同期 vs 未来 20 日 */
  const groupOption = useMemo(() => {
    const g = patterns.quantileGroups;
    return {
      ...common,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        formatter: (ps: { dataIndex: number }[]) => {
          const x = g[ps[0].dataIndex];
          return `<b>${x.label}</b><br/>样本 ${x.n} 天<br/>同期 20 日 ${fmtPct(x.past20, 2)}<br/>未来 20 日 ${fmtPct(x.future20, 2)}`;
        },
      },
      legend: { data: ["同期 20 日", "未来 20 日"], top: 0, textStyle: { color: t.muted, fontSize: 11 } },
      grid: { left: 50, right: 16, top: 36, bottom: 32 },
      xAxis: {
        type: "category",
        data: g.map((x) => x.label.replace("（", "\n（")),
        axisLabel: { color: t.muted, fontSize: 10, lineHeight: 14 },
        axisLine: { lineStyle: { color: t.border } },
      },
      yAxis: {
        type: "value",
        name: "%",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [
        {
          name: "同期 20 日",
          type: "bar",
          data: g.map((x) => x.past20),
          itemStyle: { color: "#378ADD", borderRadius: [3, 3, 0, 0] },
          label: { show: true, position: "top", color: "#378ADD", fontSize: 9, formatter: (p: { value: number }) => `${p.value > 0 ? "+" : ""}${p.value.toFixed(1)}` },
        },
        {
          name: "未来 20 日",
          type: "bar",
          data: g.map((x) => x.future20),
          itemStyle: { color: SEAT_AMBER, borderRadius: [3, 3, 0, 0] },
          label: { show: true, position: "top", color: SEAT_AMBER, fontSize: 9, formatter: (p: { value: number }) => `${p.value > 0 ? "+" : ""}${p.value.toFixed(1)}` },
        },
      ],
    };
  }, [patterns.quantileGroups, t, common]);

  /* 图 6：三种状态未来 20 日平均涨跌 */
  const stateOption = useMemo(() => {
    const rows = [...patterns.states, { key: 0, shortLabel: "全样本基准", avgFuture20: patterns.baseline.avgFuture20, days: patterns.baseline.n, winRate: null }];
    const colorOf = (k: number) => (k === 1 ? SEAT_RED : k === 2 ? SEAT_GREEN : k === 3 ? "#7F9FD0" : "#999999");
    return {
      ...common,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        formatter: (ps: { dataIndex: number }[]) => {
          const r = rows[ps[0].dataIndex] as { shortLabel: string; avgFuture20: number | null; days: number; winRate?: number | null };
          return `<b>${r.shortLabel}</b><br/>样本 ${r.days} 个交易日<br/>未来 20 日平均 ${fmtPct(r.avgFuture20, 2)}${
            r.winRate != null ? `<br/>胜率 ${r.winRate}%` : ""
          }`;
        },
      },
      grid: { left: 46, right: 16, top: 26, bottom: 30 },
      xAxis: {
        type: "category",
        data: rows.map((r) => r.shortLabel.replace(" + ", "\n")),
        axisLabel: { color: t.muted, fontSize: 10, lineHeight: 14 },
        axisLine: { lineStyle: { color: t.border } },
      },
      yAxis: {
        type: "value",
        name: "未来20日 %",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [
        {
          type: "bar",
          barWidth: "48%",
          data: rows.map((r) => ({ value: r.avgFuture20, itemStyle: { color: colorOf(r.key), borderRadius: [3, 3, 0, 0] } })),
          label: { show: true, position: "top", color: t.fg, fontSize: 11, formatter: (p: { value: number }) => `${p.value > 0 ? "+" : ""}${Number(p.value).toFixed(2)}%` },
          markLine: { silent: true, symbol: "none", data: [{ yAxis: 0 }], lineStyle: { color: t.muted, width: 1 }, label: { show: false } },
        },
      ],
    };
  }, [patterns, t, common]);

  /* 图 7：中粮空单占前 20 空单合计比重 */
  const shareOption = useMemo(() => {
    const colors = [SEAT_BLUE, SEAT_AMBER, SEAT_RED, SEAT_GREEN, "#7F77DD", "#BA7517"];
    return {
      ...common,
      tooltip: {
        trigger: "axis",
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number) => (v == null ? "—" : `${Number(v).toFixed(1)}%`),
      },
      legend: { data: share.series.map((s) => s.sym), top: 0, textStyle: { color: t.muted, fontSize: 11 } },
      grid: { left: 46, right: 18, top: 36, bottom: 30 },
      xAxis: {
        type: "category",
        data: share.dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.floor(share.dates.length / 5), formatter: fmtShort },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        name: "占前20空单 %",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: share.series.map((s, i) => ({
        name: s.sym,
        type: "line",
        data: s.values,
        showSymbol: false,
        smooth: 0.15,
        connectNulls: true,
        lineStyle: { width: 2, color: colors[i % colors.length] },
        itemStyle: { color: colors[i % colors.length] },
      })),
    };
  }, [share, t, common]);

  const latestShare = share.series.map((s) => {
    const vals = s.values.filter((v): v is number => v != null);
    return { sym: s.sym, last: vals.length ? vals[vals.length - 1] : null, max: vals.length ? Math.max(...vals) : null };
  });

  const build5Avg = contracts05.length
    ? contracts05.reduce((s, c) => s + (c.buildPct ?? 0), 0) / contracts05.length
    : null;

  return (
    <div className="flex flex-col lg:flex-row gap-6">
      <ReportToc items={TOC} />

      <div className="flex-1 min-w-0">
        {/* ============ 核心结论 ============ */}
        <section id="tldr" className="mb-4" style={{ scrollMarginTop: 92 }}>
          <div className="card p-4 sm:p-6 relative overflow-hidden">
            <div
              className="absolute -right-16 -top-16 w-56 h-56 rounded-full pointer-events-none"
              style={{ background: `radial-gradient(circle, ${SEAT_RED}22, transparent 70%)` }}
            />
            <div className="flex items-center gap-2 text-[var(--muted)] text-[10px] sm:text-xs font-semibold tracking-widest uppercase">
              <Landmark className="w-4 h-4" style={{ color: SEAT_RED }} />
              DCE Soybean Oil · Member Position Research
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight mt-2 leading-tight">
              中粮期货的豆油空单，
              <span style={{ color: SEAT_RED }}>到底会不会把价格压下来？</span>
            </h1>
            <p className="text-xs sm:text-sm text-[var(--muted)] mt-3 leading-relaxed max-w-4xl">
              用大商所前 20 名会员持仓里「中粮期货」席位的五年逐日数据（{sample.contracts} 个合约、{sample.contractDays.toLocaleString()} 个合约-交易日，
              {sample.start} 至 {sample.end}），检验一个常见的经验判断：中粮在某主力合约上建仓到一定程度就会放缓；建仓过程压制价格，建仓平稳后价格走高。
            </p>
            <div className="flex flex-wrap gap-2 mt-4 text-[11px] text-[var(--muted)]">
              <span className="px-2 py-1 rounded bg-[var(--card-hover)]">样本区间 {sample.start} — {sample.end}</span>
              <span className="px-2 py-1 rounded bg-[var(--card-hover)]">大商所每日会员持仓（前20名）</span>
              <span className="px-2 py-1 rounded bg-[var(--card-hover)]">覆盖 {sample.contracts} 个合约</span>
              <span className="px-2 py-1 rounded bg-[var(--card-hover)]">多空分别统计</span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
              {[
                { label: "五年空单峰值", value: summary.peakShort.wan, unit: "万手", sub: summary.peakShort.date },
                { label: "最新合计净空", value: summary.latest.netWan, unit: "万手", sub: summary.latest.date },
                { label: "六个 05 合约建仓期平均", value: build5Avg == null ? "—" : `${build5Avg > 0 ? "+" : ""}${build5Avg.toFixed(1)}%`, unit: "", sub: "空单破 5000 手 → 持仓峰值" },
                {
                  label: "「高位+加空停滞」后 20 日",
                  value: `${(patterns.states.find((s) => s.key === 2)?.avgFuture20 ?? 0) > 0 ? "+" : ""}${patterns.states.find((s) => s.key === 2)?.avgFuture20 ?? "—"}%`,
                  unit: "",
                  sub: `胜率 ${patterns.states.find((s) => s.key === 2)?.winRate ?? "—"}% · 47 个交易日`,
                },
              ].map((k) => (
                <div key={k.label} className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
                  <div className="text-[10px] text-[var(--muted)]">{k.label}</div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-xl sm:text-2xl font-bold tracking-tight">{k.value}</span>
                    {k.unit && <span className="text-[10px] text-[var(--muted)]">{k.unit}</span>}
                  </div>
                  <div className="text-[10px] text-[var(--muted)] mt-1">{k.sub}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
            <div className="card p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: SEAT_BLUE }}>
                <Layers className="w-4 h-4" /> 单合约层面：不成立
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed mt-2">
                六个 05 合约在建仓期平均 <b className={tone(build5Avg)}>{fmtPct(build5Avg)}</b>，15 个完整主力合约建仓期平均{" "}
                <b className={tone(mainStats.buildAvg)}>{fmtPct(mainStats.buildAvg)}</b>（{mainStats.buildUpRate}% 上涨）；见顶后平均{" "}
                <b className={tone(mainStats.afterAvg)}>{fmtPct(mainStats.afterAvg)}</b>（仅 {mainStats.afterUpRate}% 上涨）。
                <br />
                中粮是做<b>「边涨边卖」</b>，不是「边卖边压」。
              </p>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: SEAT_RED }}>
                <Scale className="w-4 h-4" /> 总量层面：成立
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed mt-2">
                把全合约净空加总：20 日加空幅度与<b>同期</b>涨跌相关 <b style={{ color: t.fg }}>{patterns.corr.d20Past20 > 0 ? "+" : ""}{patterns.corr.d20Past20}</b>
                （加空时价格在涨、同步追价），与<b>未来 20 日</b>相关 <b style={{ color: t.fg }}>{patterns.corr.d20Future20 > 0 ? "+" : ""}{patterns.corr.d20Future20}</b>
                （加得越猛，之后越容易回落）。「净空高位 + 加空停滞」后 20 日平均{" "}
                <b style={{ color: SEAT_GREEN }}>+{patterns.states.find((s) => s.key === 2)?.avgFuture20}%</b>，胜率{" "}
                {patterns.states.find((s) => s.key === 2)?.winRate}%。
              </p>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: SEAT_AMBER }}>
                <Eye className="w-4 h-4" /> 因果要反过来读
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed mt-2">
                中粮更接近同步甚至滞后指标——价格强、基差好、压榨利润不错时，套保盘顺势加空；价格跌时反而减仓。
                中粮空单应作为<b>反向拥挤度与相位辅助</b>，而不是领先驱动。方向仍由基差、压榨利润、豆棕价差和库存决定。
              </p>
            </div>
          </div>

          <div className="rounded-lg p-4 mt-3" style={{ background: "var(--card)", borderLeft: `3px solid ${SEAT_AMBER}` }}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <Info className="w-4 h-4" style={{ color: SEAT_AMBER }} />
                当前读数（{cur.date}）
              </div>
              <span className="text-[10px] text-[var(--muted)]">自动复算 · {data.source}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 text-xs">
              <div>
                <div className="text-[10px] text-[var(--muted)]">合计净空</div>
                <div className="font-bold text-base mt-0.5">{cur.netWan} 万手</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--muted)]">规模水位（250日分位）</div>
                <div className="font-bold text-base mt-0.5">{cur.lvlPct}%</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--muted)]">20 日加空速度（120日分位）</div>
                <div className="font-bold text-base mt-0.5">{cur.spdPct}%</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--muted)]">当前状态</div>
                <div className="font-bold text-base mt-0.5" style={{ color: cur.stateKey === 1 ? SEAT_RED : cur.stateKey === 2 ? SEAT_GREEN : "#5B7DB1" }}>
                  {cur.stateLabel}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-[var(--muted)] mt-3 leading-relaxed">
              净空 {cur.netWan} 万手处于一年内 {cur.lvlPct} 分位（几乎年内最低），20 日加空速度 {cur.spdPct} 分位（20 日变动 {cur.d20Wan} 万手）。
              既不是「高位 + 停滞」，也不是「高位 + 加速」，落在<b>净空低位</b>一档：历史上对应未来 20 日{" "}
              <b className={tone(patterns.states.find((s) => s.key === 3)?.avgFuture20)}>{fmtPct(patterns.states.find((s) => s.key === 3)?.avgFuture20, 2)}</b>
              的弱偏多，信号强度有限。
            </p>
          </div>
        </section>

        {/* ============ PART 01 五年结构 ============ */}
        <Card
          id="structure"
          tag="PART 01"
          title="五年持仓结构：一张「搬运带」"
          desc={
            <>
              把中粮在每个豆油合约上的空单按时间堆叠，五年下来是一条清晰的搬运带：01、05、09 三个合约月份按顺序接力，旧合约交割前面积归零、新合约面积接管，合计曲线始终平滑——中粮做的是<b>头寸整体平移</b>，而不是到期平仓再重新建仓。2026-12-03 主力由 Y2701 换 Y2705，空单面积几乎 1:1 平移。
            </>
          }
        >
          <div className="text-xs font-semibold mb-1">① 五年全景：主力价格 vs 中粮净空规模</div>
          <div className="text-[11px] text-[var(--muted)] mb-2">绿色带 =「净空高位 + 加空停滞」状态（后文判定）</div>
          <ReactECharts option={panoramaOption} style={{ height: 380 }} opts={{ renderer: "svg" }} notMerge />
          <div className="text-xs font-semibold mt-5 mb-1">② 空单持仓面积叠加（周度）：按交割月份族拆分</div>
          <div className="text-[11px] text-[var(--muted)] mb-2">
            蓝色＝01 月 · 红色＝05 月 · 绿色＝09 月 · 灰色＝其他月份 · 黑线＝合计
          </div>
          <ReactECharts option={familyOption} style={{ height: 300 }} opts={{ renderer: "svg" }} notMerge />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">空单峰值</div>
              <div className="font-bold text-base">{summary.peakShort.wan} 万手</div>
              <div className="text-[10px] text-[var(--muted)]">{summary.peakShort.date}</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">净空最深</div>
              <div className="font-bold text-base">{Math.abs(summary.peakNet.wan).toFixed(1)} 万手</div>
              <div className="text-[10px] text-[var(--muted)]">{summary.peakNet.date.slice(0, 7)}</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">最新合计净空</div>
              <div className="font-bold text-base">{summary.latest.netWan} 万手</div>
              <div className="text-[10px] text-[var(--muted)]">{summary.latest.date}</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">多单 / 空单（五年中位数）</div>
              <div className="font-bold text-base">{summary.ratioMedian}</div>
              <div className="text-[10px] text-[var(--muted)]">不足空单的一半</div>
            </div>
          </div>

          <div className="mt-4 text-xs text-[var(--muted)] leading-relaxed space-y-2">
            <p>
              <b style={{ color: t.fg }}>规模：</b>空单峰值从 2021-12 的 7.2 万手，抬到 2022 年 8.1 万、2023 年 10.2 万，2024 年起跳到 21.6 万，2026-09-08 达到{" "}
              <b style={{ color: t.fg }}>28.2 万手</b>；净空最深 23.5 万手（2026-05），最新 13.1 万手。多单长期只有空单的 1/3～1/5（五年比值中位数 {summary.ratioMedian}），没有出现多头接力。
            </p>
            <div className="flex flex-wrap gap-2">
              {summary.yearlyPeaks.map((y) => (
                <span key={y.year} className="px-2 py-1 rounded bg-[var(--card-hover)]">
                  {y.year} 峰值 <b style={{ color: t.fg }}>{y.wan} 万手</b>
                </span>
              ))}
            </div>
            <p>
              <b style={{ color: t.fg }}>一个容易被误读的现象：</b>2024 年 9 月前后，净空从长期 −1 万～−9 万的区间，一次台阶式下移到 −13 万～−23 万。这不是某一天突然「看空加倍」，而是豆油总持仓扩张 + 产业套保比例抬升的结果——看图时应该看斜率，不要盯单日跳变。
            </p>
          </div>
        </Card>

        {/* ============ PART 02 口径一 ============ */}
        <Card
          id="caliber1"
          tag="PART 02 · 口径一"
          title="单个 05 合约：建仓期价格在涨，不是在跌"
          desc={
            <>
              把「建仓期」定义为该合约空单首次突破 5,000 手到空单持仓峰值，六个 05 合约的表现高度一致：建仓期普遍上涨，见顶之后反而多数下跌。当前 Y2705 净空从 2026-05 的 0 加到 12-11 的 10.6 万手，同期价格在 8000–9100 之间反复震荡，没有被单边压低。
            </>
          }
        >
          <div className="overflow-auto">
            <table className="w-full text-xs min-w-[560px]">
              <thead>
                <tr className="text-[var(--muted)] border-b border-[var(--border)]">
                  {["合约", "建仓起点", "持仓峰值", "峰值空单", "建仓期涨跌", "见顶后涨跌", "备注"].map((h, i) => (
                    <th key={h} className={`py-2 px-2 font-medium whitespace-nowrap ${i === 0 ? "text-left" : "text-center"}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {contracts05.map((c) => (
                  <tr key={c.sym} className="border-b border-[var(--border)]">
                    <td className="py-2 px-2 font-semibold text-left whitespace-nowrap">{c.sym}</td>
                    <td className="py-2 px-2 text-center whitespace-nowrap">{c.startDate ?? "—"}</td>
                    <td className="py-2 px-2 text-center whitespace-nowrap">{c.peakDate}</td>
                    <td className="py-2 px-2 text-center">{c.peakShortWan} 万手</td>
                    <td className={`py-2 px-2 text-center font-semibold ${tone(c.buildPct)}`}>{fmtPct(c.buildPct)}</td>
                    <td className={`py-2 px-2 text-center font-semibold ${tone(c.afterPct)}`}>
                      {c.isCurrent ? "未到期" : fmtPct(c.afterPct)}
                    </td>
                    <td className="py-2 px-2 text-center text-[var(--muted)]">{c.isCurrent ? "进行中" : "已交割"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-[var(--muted)] mt-2">
            口径：建仓起点＝该合约空单首次 ≥5,000 手当日收盘；峰值日＝空单持仓最大日；见顶后＝该合约最后交易日收盘（进行中合约为最新收盘）相对峰值日收盘。
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
            <div>
              <div className="text-xs font-semibold mb-1">六个 05 合约：建仓期 vs 见顶后涨跌</div>
              <ReactECharts option={c05Option} style={{ height: 280 }} opts={{ renderer: "svg" }} notMerge />
            </div>
            <div>
              <div className="text-xs font-semibold mb-1">回到 Y2705 本体：建仓期价格震荡而非下行</div>
              <ReactECharts option={y2705Option} style={{ height: 280 }} opts={{ renderer: "svg" }} notMerge />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">主力合约样本（完整周期）</div>
              <div className="font-bold text-base">{mainStats.count} 个</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">建仓期平均涨跌</div>
              <div className={`font-bold text-base ${tone(mainStats.buildAvg)}`}>{fmtPct(mainStats.buildAvg)}</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">建仓期上涨占比</div>
              <div className="font-bold text-base">{mainStats.buildUpRate}%</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">见顶后平均 / 上涨占比</div>
              <div className={`font-bold text-base ${tone(mainStats.afterAvg)}`}>
                {fmtPct(mainStats.afterAvg)} · {mainStats.afterUpRate}%
              </div>
            </div>
          </div>
          <p className="text-[11px] text-[var(--muted)] mt-2 leading-relaxed">
            15 个完整周期主力合约为：{mainStats.members.join("、")}（剔除首日即峰值的 Y2201 与尚在进行的 {mainStats.members.includes("Y2705") ? "" : "Y2705"}）。
            中粮的建仓动作与价格的关系，更像<b style={{ color: t.fg }}>「卖高」</b>而不是「砸盘」。
          </p>
        </Card>

        {/* ============ 口径二 ============ */}
        <Card
          id="caliber2"
          tag="PART 02 · 口径二"
          title="全合约净空合计：加空是同步追价，之后才回落"
          desc={
            <>
              把中粮在<b>所有合约</b>上的净空加总（而不是只看某一个合约），规律立刻清晰：20 日加空幅度 d20 与同期涨跌正相关、与未来 20 日涨跌负相关——加空最猛的时候往往是短期强势尾声，随后的 20 日反而容易回落；加空停滞且规模处于高位时，后续更容易上涨。
            </>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg p-3.5" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">20 日加空幅度 × 同期 20 日涨跌</div>
              <div className="text-2xl font-bold mt-1" style={{ color: patterns.corr.d20Past20 >= 0 ? "#E24B4A" : "#1D9E75" }}>
                {patterns.corr.d20Past20 > 0 ? "+" : ""}
                {patterns.corr.d20Past20}
              </div>
              <div className="text-[10px] text-[var(--muted)] mt-1">加空的时段价格在涨（同步追价）</div>
            </div>
            <div className="rounded-lg p-3.5" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">20 日加空幅度 × 未来 20 日涨跌</div>
              <div className="text-2xl font-bold mt-1" style={{ color: patterns.corr.d20Future20 >= 0 ? "#E24B4A" : "#1D9E75" }}>
                {patterns.corr.d20Future20 > 0 ? "+" : ""}
                {patterns.corr.d20Future20}
              </div>
              <div className="text-[10px] text-[var(--muted)] mt-1">加得越猛，之后越容易回落</div>
            </div>
            <div className="rounded-lg p-3.5" style={{ background: "var(--card-hover)" }}>
              <div className="text-[10px] text-[var(--muted)]">有效样本天数</div>
              <div className="text-2xl font-bold mt-1">{patterns.baseline.n}</div>
              <div className="text-[10px] text-[var(--muted)] mt-1">全样本未来 20 日平均 {fmtPct(patterns.baseline.avgFuture20, 2)}</div>
            </div>
          </div>

          <div className="text-xs font-semibold mt-5 mb-1">按 20 日加空速度分五组：同期 20 日 vs 未来 20 日</div>
          <ReactECharts option={groupOption} style={{ height: 290 }} opts={{ renderer: "svg" }} notMerge />

          <div className="overflow-auto mt-3">
            <table className="w-full text-xs min-w-[420px]">
              <thead>
                <tr className="text-[var(--muted)] border-b border-[var(--border)]">
                  {["分组", "样本天数", "同期 20 日", "未来 20 日"].map((h, i) => (
                    <th key={h} className={`py-2 px-2 font-medium ${i === 0 ? "text-left" : "text-center"}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {patterns.quantileGroups.map((g) => (
                  <tr key={g.key} className="border-b border-[var(--border)]">
                    <td className="py-2 px-2 text-left font-medium">{g.label}</td>
                    <td className="py-2 px-2 text-center">{g.n}</td>
                    <td className={`py-2 px-2 text-center font-semibold ${tone(g.past20)}`}>{fmtPct(g.past20, 2)}</td>
                    <td className={`py-2 px-2 text-center font-semibold ${tone(g.future20)}`}>{fmtPct(g.future20, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg p-3 mt-4 text-[11px] text-[var(--muted)] leading-relaxed flex gap-2" style={{ background: "var(--card-hover)", borderLeft: `3px solid ${SEAT_AMBER}` }}>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: SEAT_AMBER }} />
            <div>
              <b style={{ color: t.fg }}>口径订正：</b>
              原始报告该段把加空 / 减仓的符号与分组标签写反了（原文称「加空最快的 20 天同期 −2.55%、未来 +2.59%」）。本页按原始逐日数据复算并订正为：
              <b style={{ color: t.fg }}>加仓最快</b>的一组同期 <b className="text-[#E24B4A]">+{patterns.quantileGroups[4]?.past20}%</b>、未来 20 日{" "}
              <b className="text-[#1D9E75]">{patterns.quantileGroups[4]?.future20}%</b>；<b style={{ color: t.fg }}>减仓最快</b>的一组同期{" "}
              <b className="text-[#1D9E75]">{patterns.quantileGroups[0]?.past20}%</b>、未来 20 日{" "}
              <b className="text-[#E24B4A]">+{patterns.quantileGroups[0]?.future20}%</b>。订正后的方向与「单合约边涨边卖」及状态法结论一致。
            </div>
          </div>
          <p className="text-[11px] text-[var(--muted)] mt-3 leading-relaxed">
            形状很清楚：加仓最快的日子对应价格强势、之后走弱；减仓最快的日子对应价格走弱、之后反弹。中粮空单是一个
            <b style={{ color: t.fg }}>反向的拥挤度指标</b>，而不是价格的领先驱动。
          </p>
        </Card>

        {/* ============ 份额视角 ============ */}
        <Card
          id="share"
          tag="份额视角"
          title="中粮空单占前 20 名空单合计的比重"
          desc="把中粮空单放回前 20 名会员的空单总量里看：比重上升说明该合约空头更集中在中粮席位，是拥挤度的另一个侧面。"
        >
          <ReactECharts option={shareOption} style={{ height: 290 }} opts={{ renderer: "svg" }} notMerge />
          <div className="flex flex-wrap gap-2 mt-3">
            {latestShare.map((s) => (
              <span key={s.sym} className="px-2.5 py-1.5 rounded bg-[var(--card-hover)] text-[11px]">
                <b>{s.sym}</b> 最新 <b style={{ color: SEAT_RED }}>{s.last == null ? "—" : `${s.last}%`}</b>
                <span className="text-[var(--muted)]"> · 区间最高 {s.max == null ? "—" : `${s.max}%`}</span>
              </span>
            ))}
          </div>
          <p className="text-[11px] text-[var(--muted)] mt-3">
            口径：中粮空单持仓 ÷ 当日该合约前 20 名会员空单合计 × 100%，近 100 个席位交易日，缺失值线性插值。
          </p>
        </Card>

        {/* ============ PART 03 状态规则 ============ */}
        <Card
          id="state"
          tag="PART 03"
          title="把「建仓放缓」变成一个可判定的状态"
          desc={
            <>
              你原本的描述里最关键的一句是「建仓到一定程度就开始减缓」。把它量化成两个条件：
              <b style={{ color: t.fg }}>净空规模处于 250 日滚动 80 分位以上</b>，且 <b style={{ color: t.fg }}>20 日加空速度回落到 120 日滚动 25 分位以下</b>。
              前者保证「已经建到高位」，后者保证「正在停滞」。其余高位且速度仍高于 25 分位为「高位+高速加空」；水位低于 30 分位为「净空低位」。
            </>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {patterns.states.map((s) => {
              const color = s.key === 1 ? SEAT_RED : s.key === 2 ? SEAT_GREEN : "#7F9FD0";
              return (
                <div key={s.key} className="rounded-lg p-4" style={{ background: "var(--card-hover)", borderTop: `3px solid ${color}` }}>
                  <div className="text-[11px] font-bold" style={{ color }}>
                    {s.label}
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className={`text-2xl font-bold ${tone(s.avgFuture20)}`}>
                      {s.avgFuture20 == null ? "—" : `${s.avgFuture20 > 0 ? "+" : ""}${s.avgFuture20}%`}
                    </span>
                    <span className="text-[10px] text-[var(--muted)]">未来 20 日平均</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-[var(--muted)]">
                    <span>{s.days} 个交易日</span>
                    {s.segments != null && <span>{s.segments} 段</span>}
                    {s.winRate != null && <span>胜率 {s.winRate}%</span>}
                  </div>
                  <div className="text-[11px] text-[var(--muted)] mt-2">{s.desc}</div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--muted)] mt-3">
            作为参照，全样本未来 20 日的平均涨跌只有 <b style={{ color: t.fg }}>{fmtPct(patterns.baseline.avgFuture20, 2)}</b>（{patterns.baseline.n} 个有效交易日）。
            也就是说，这个状态筛选确实抓到了一段有方向性的行情，而非随机噪声。
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4 items-start">
            <div>
              <div className="text-xs font-semibold mb-1">三种状态 + 全样本基准：未来 20 日平均涨跌</div>
              <ReactECharts option={stateOption} style={{ height: 270 }} opts={{ renderer: "svg" }} notMerge />
            </div>
            <div className="rounded-lg p-4" style={{ background: "var(--card-hover)", borderLeft: `3px solid ${SEAT_AMBER}` }}>
              <div className="text-xs font-bold flex items-center gap-1.5">
                <ArrowDownRight className="w-4 h-4" style={{ color: SEAT_AMBER }} />
                当前读数（{cur.date}）
              </div>
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--muted)]">中粮合计净空</span>
                  <b>{cur.netWan} 万手</b>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--muted)]">规模水位（250 日滚动分位）</span>
                  <b>{cur.lvlPct} 分位（{cur.lvl}）</b>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--muted)]">20 日加空速度（120 日滚动分位）</span>
                  <b>{cur.spdPct} 分位（{cur.spd}）</b>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--muted)]">20 日加空变动</span>
                  <b className={tone(cur.d20)}>{cur.d20Wan} 万手</b>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--muted)]">当日主力收盘</span>
                  <b>{cur.price} 元/吨</b>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-[var(--border)] text-[11px] text-[var(--muted)] leading-relaxed">
                既不是「高位 + 停滞」，也不是「高位 + 加速」，落在 <b style={{ color: t.fg }}>{cur.stateLabel}</b> 一档：历史上对应未来 20 日{" "}
                <b className={tone(patterns.states.find((s) => s.key === 3)?.avgFuture20)}>
                  {fmtPct(patterns.states.find((s) => s.key === 3)?.avgFuture20, 2)}
                </b>{" "}
                的弱偏多，信号强度很有限。
              </div>
            </div>
          </div>
        </Card>

        {/* ============ PART 04 水分 ============ */}
        <Card id="caveats" tag="PART 04" title="四个必须扣掉的水分" desc="结论要站得住，先把样本和口径的局限摊开。">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                title: "样本独立性差",
                body: `「高位 + 停滞」只有 ${patterns.states.find((s) => s.key === 2)?.days} 个交易日 / ${patterns.states.find((s) => s.key === 2)?.segments} 段（窗口相隔 ≤20 日合并），窗口高度重叠，独立周期实际只有 6–8 个，统计显著性被高估。`,
              },
              {
                title: "前 20 名截断",
                body: `约 ${sample.missingInTop20Pct ?? "—"}% 的「合约-交易日」中粮不在前 20 名（多为远月小合约），按 0 处理会造成锯齿和台阶；主力合约缺失率 12%–34%。`,
              },
              {
                title: "席位不等于主体",
                body: "中粮期货席位包含大量外部产业客户，不等于中粮集团自营或套保观点；持仓排名也不区分套保、套利、投机。",
              },
              {
                title: "外生冲击污染样本",
                body: `2022 年 Y2205 见顶后还涨 ${fmtPct(contracts05.find((c) => c.sym === "Y2205")?.afterPct)}，主要由俄乌冲突驱动，不能算进这条规律的功劳。`,
              },
            ].map((x, i) => (
              <div key={x.title} className="rounded-lg p-3.5" style={{ background: "var(--card-hover)" }}>
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px]" style={{ background: `${SEAT_AMBER}22`, color: SEAT_AMBER }}>
                    {i + 1}
                  </span>
                  {x.title}
                </div>
                <p className="text-[11px] text-[var(--muted)] leading-relaxed mt-2">{x.body}</p>
              </div>
            ))}
          </div>
        </Card>

        {/* ============ 方法 ============ */}
        <Card id="method" title="怎么用、口径与自动更新" desc="把它当成一个拥挤度与相位的辅助指标，而不是交易信号。">
          <div className="rounded-lg p-4 mb-4" style={{ background: "var(--card-hover)", borderLeft: `3px solid ${SEAT_BLUE}` }}>
            <div className="text-xs font-bold mb-1.5">怎么用</div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              净空加速、且处于高位时<b style={{ color: t.fg }}>不要逆势抄底</b>；净空停滞且处于高位时<b style={{ color: t.fg }}>偏多</b>；净空处于一年低位时<b style={{ color: t.fg }}>没有方向</b>。
              真正决定方向的，仍是基差、压榨利润、豆棕价差和库存。
            </p>
          </div>
          <div className="text-xs text-[var(--muted)] space-y-2 leading-relaxed">
            <p>
              <b style={{ color: t.fg }}>样本与数据源：</b>
              大商所每日前 20 名会员持仓（经新浪财经同步抓取），取「中粮期货」席位的多单 / 空单持仓及前 20 名合计；价格为新浪期货日线，主力价取每日成交量最大合约的收盘价。
              区间 {sample.start} — {sample.end}，{sample.contracts} 个合约、{sample.contractDays.toLocaleString()} 个合约-交易日（{sample.tradingDays} 个交易日）。
            </p>
            <p>
              <b style={{ color: t.fg }}>面板构造：</b>
              逐合约按交易日展开为工作日日历，缺失日期按时间线性插值（只填合约存续区间内），合约上市前 / 交割后留空按 0 计入合计；滚动指标只在有效窗口足够时计算。
            </p>
            <p>
              <b style={{ color: t.fg }}>指标定义：</b>
              净空规模 = 空单合计 − 多单合计（正数表示净空）；20 日加空速度 d20 = 净空规模的 20 日差分；加空速度分位 spd = d20 在 120 日滚动窗口中的百分位；规模水位 lvl = 净空规模在 250 日滚动窗口（至少 60 个样本）中的百分位；
              未来 20 日涨跌 = 主力收盘价 20 日后 / 当日 − 1。
            </p>
            <p>
              <b style={{ color: t.fg }}>状态规则：</b>
              lvl ≥ 0.8 且 spd ≤ 0.25 →「净空高位 + 加空停滞」；lvl ≥ 0.8 且 spd &gt; 0.25 →「净空高位 + 仍在高速加空」；lvl &lt; 0.3 →「净空低位」；其余不归类。
            </p>
            <p>
              <b style={{ color: t.fg }}>自动更新：</b>
              每个交易日由 GitHub Actions 自动抓取新浪最新日线与席位持仓，增量追加到原始 CSV 后全量复算本报告数据（截至 {data.fetch_date}，更新于 {data.updated_at.slice(0, 16).replace("T", " ")} UTC）。
              原始逐日数据同时并入「研究数据库」的席位研究表，可在线查询。
            </p>
            <p className="text-[11px] opacity-90">
              注：本页所有统计均由原始逐日数据实时复算，个别数值与上传的原始报告存在截止日 / 滚动窗口口径差异（如 15 个主力合约见顶后均值、状态样本天数）；报告原文口径二得分组方向已在正文明示订正。本文为数据分析，不构成投资建议；文中相关系数与分组统计均为样本内结果，未做样本外验证。
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
