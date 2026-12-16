"use client";

import React, { useMemo } from "react";
import { ReportToc, TocItem } from "./ReportToc";
import { EChart, useThemeColors } from "./EChart";
import {
  SoyBandMember,
  SoyBandStat,
  SoyForeignSeatData,
  SOY_COFCO,
  SOY_GS,
  SOY_JPM,
} from "@/lib/soybean-oil-foreign-seat-research";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  Clock,
  Eye,
  Info,
  Layers,
  Scale,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";

const TOC: TocItem[] = [
  { id: "tldr", label: "核心结论与当前读数", group: "先看这里" },
  { id: "panorama", label: "五年全景：净空与价格", group: "持仓与价格" },
  { id: "corr", label: "同期相关 vs 未来相关", group: "持仓与价格" },
  { id: "rolling", label: "滚动相关与分年度", group: "持仓与价格" },
  { id: "groups", label: "五分组：过去准、未来无梯度", group: "持仓与价格" },
  { id: "deviation", label: "净空偏离度：均值±2σ 轨道与趋势", group: "持仓与价格" },
  { id: "crowding", label: "净空水位、占比与合约分布", group: "拥挤度与结构" },
  { id: "caveats", label: "五个必须扣掉的水分", group: "局限与用法" },
  { id: "method", label: "口径、怎么用与更新", group: "局限与用法" },
];

const fmtSigned = (v: number | null | undefined, d = 2) =>
  v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(d)}`;
const fmtPct = (v: number | null | undefined, d = 2) =>
  v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(d)}%`;
const fmtInt = (v: number | null | undefined) => (v == null ? "—" : Math.round(v).toLocaleString("zh-CN"));
const fmtWan = (v: number | null | undefined, d = 2) => (v == null ? "—" : `${v.toFixed(d)} 万手`);
const f2 = (v: number | null | undefined) => (v == null ? "—" : v.toFixed(2));
const f3 = (v: number | null | undefined) => (v == null ? "—" : v.toFixed(3));
const fz = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}σ`);
const shortDate = (d: string) => (d.length >= 10 ? d.slice(5) : d);
const signTone = (v: number | null | undefined) =>
  v == null ? "text-[var(--muted)]" : v > 0 ? "text-[#C0392B]" : v < 0 ? "text-[#2E8B57]" : "text-[var(--muted)]";
const numTone = (v: number | null | undefined) =>
  v == null ? "text-[var(--muted)]" : v > 0 ? "text-[#E24B4A]" : v < 0 ? "text-[#1D9E75]" : "text-[var(--muted)]";
/** #RRGGBB -> rgba()，用于轨道区域浅色填充 */
const hexA = (hex: string, a: number) => {
  const h = hex.replace("#", "");
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
};

function summarize(arr: (number | null)[]) {
  const vals = arr.filter((v): v is number => v != null && Number.isFinite(v));
  if (!vals.length) return { n: 0, min: null, max: null, median: null, posPct: null, latest: null };
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return {
    n: vals.length,
    min: Math.min(...vals),
    max: Math.max(...vals),
    median,
    posPct: (vals.filter((v) => v > 0).length / vals.length) * 100,
    latest: arr[arr.length - 1] != null ? (arr[arr.length - 1] as number) : null,
  };
}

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

function Th({ children, right, className = "" }: { children: React.ReactNode; right?: boolean; className?: string }) {
  return (
    <th className={`py-1.5 px-2 font-medium whitespace-nowrap ${right ? "text-right" : "text-left"} ${className}`}>{children}</th>
  );
}
function Td({
  children,
  right,
  className = "",
}: {
  children: React.ReactNode;
  right?: boolean;
  className?: string;
}) {
  return (
    <td className={`py-1.5 px-2 whitespace-nowrap ${right ? "text-right tabular-nums" : ""} ${className}`}>{children}</td>
  );
}

export function SoyForeignSeatCharts({ data }: { data: SoyForeignSeatData }) {
  const t = useThemeColors();
  const { sample, summary, current, correlations, rolling, yearly, groups, deviation, levelZones, latestContracts, yearAvg, history } = data;
  const cur = current.members;
  const jpm = cur.jpm;
  const gs = cur.gs;
  const cofco = cur.cofco;
  const cj = correlations.jpm;
  const cg = correlations.gs;
  const cc = correlations.cofco;
  const both = summary.combined;
  const zonesJ = levelZones.jpm;
  const zonesG = levelZones.gs;
  const zonesBase = zonesJ.baseline;
  const devBase = deviation.baseline;
  const devJ = deviation.members.jpm;
  const devG = deviation.members.gs;
  const devC = deviation.members.comb;
  const devAll = [devJ, devG, devC];
  const zoneText = (z: "above" | "inside" | "below") =>
    z === "above" ? "上轨外（净空拥挤）" : z === "below" ? "下轨外（净空极低）" : "轨内（±2σ 内）";

  const rollJ = useMemo(() => summarize(rolling.jpm), [rolling]);
  const rollG = useMemo(() => summarize(rolling.gs), [rolling]);
  const rollC = useMemo(() => summarize(rolling.cofco), [rolling]);

  const latestMain = useMemo(() => latestContracts[0] ?? null, [latestContracts]);
  const sharePeak250 = useMemo(() => {
    const n = history.dates.length;
    const from = Math.max(0, n - 250);
    let best = { v: -1, date: "" };
    for (let i = from; i < n; i++) {
      const v = (history.jpm.shareS[i] ?? 0) + (history.gs.shareS[i] ?? 0);
      if (v > best.v) best = { v, date: history.dates[i] };
    }
    return best;
  }, [history]);
  const futureLags = useMemo(() => {
    const mx = (arr: typeof cj.leadLag) =>
      Math.max(...arr.filter((x) => x.lag > 0).map((x) => Math.abs(x.corr ?? 0)));
    return { jpm: mx(cj.leadLag), gs: mx(cg.leadLag) };
  }, [cj, cg]);

  /* ================= 图 1：五年全景 ================= */
  const panoramaOption = useMemo(() => {
    const dates = history.dates;
    const combined = history.jpm.netWan.map((v, i) =>
      v == null || history.gs.netWan[i] == null ? null : +(v + (history.gs.netWan[i] as number)).toFixed(2)
    );
    return {
      backgroundColor: "transparent",
      textStyle: { color: t.fg, fontFamily: "inherit" },
      tooltip: {
        trigger: "axis",
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0]?.dataIndex;
          if (i == null) return "";
          return [
            `<b>${dates[i]}</b> · ${history.main[i]}`,
            `主力收盘：${fmtInt(history.price[i])} 元/吨`,
            `摩根净空：${fmtSigned(history.jpm.netWan[i])} 万手`,
            `高盛净空：${fmtSigned(history.gs.netWan[i])} 万手`,
            `两家合计：${fmtSigned(combined[i])} 万手`,
          ].join("<br/>");
        },
      },
      legend: {
        data: ["主力收盘价", "摩根净空", "高盛净空", "两家合计净空"],
        top: 0,
        textStyle: { color: t.muted, fontSize: 11 },
        itemWidth: 14,
        itemHeight: 8,
      },
      grid: { left: 56, right: 56, top: 40, bottom: 46 },
      xAxis: {
        type: "category",
        data: dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.floor(dates.length / 6), formatter: shortDate },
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
          name: "主力收盘价",
          type: "line",
          data: history.price,
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.5, color: t.fg },
          itemStyle: { color: t.fg },
          z: 4,
        },
        {
          name: "摩根净空",
          type: "line",
          data: history.jpm.netWan,
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.5, color: SOY_JPM },
          itemStyle: { color: SOY_JPM },
          areaStyle: { color: SOY_JPM, opacity: 0.08 },
          z: 3,
        },
        {
          name: "高盛净空",
          type: "line",
          data: history.gs.netWan,
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.5, color: SOY_GS },
          itemStyle: { color: SOY_GS },
          z: 2,
        },
        {
          name: "两家合计净空",
          type: "line",
          data: combined,
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.2, type: "dashed", color: SOY_COFCO },
          itemStyle: { color: SOY_COFCO },
          z: 1,
        },
      ],
    };
  }, [history, t]);

  /* ================= 图 2：同期 vs 未来 相关系数 ================= */
  const corrOption = useMemo(() => {
    const labels = ["1日变化\nvs 当日", "5日变化\nvs 同期", "5日变化\nvs 未来", "20日变化\nvs 同期", "20日变化\nvs 未来"];
    const keys = ["d1Ret1", "d5P5", "d5F5", "d20P20", "d20F20"] as const;
    const mk = (id: string, name: string, c: typeof cj, color: string) => ({
      id,
      name,
      type: "bar",
      barMaxWidth: 26,
      barGap: "25%",
      itemStyle: { color, borderRadius: 2 },
      data: keys.map((k) => c[k] ?? null),
      label: {
        show: true,
        position: "top",
        color: t.muted,
        fontSize: 9,
        formatter: (p: { value: number | null }) => (p.value == null ? "" : p.value.toFixed(2)),
      },
    });
    return {
      baseOption: {
        backgroundColor: "transparent",
        textStyle: { color: t.fg, fontFamily: "inherit" },
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          backgroundColor: t.card,
          borderColor: t.border,
          textStyle: { color: t.fg, fontSize: 12 },
          valueFormatter: (v: number | null) => (v == null ? "—" : v.toFixed(3)),
        },
        legend: { data: ["摩根大通", "高盛", "中粮（对照）"], top: 0, textStyle: { color: t.muted, fontSize: 11 } },
        grid: { left: 48, right: 16, top: 42, bottom: 54 },
        xAxis: {
          type: "category",
          data: labels,
          axisLabel: { color: t.muted, fontSize: 9, interval: 0, lineHeight: 12 },
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
        },
        yAxis: {
          type: "value",
          name: "相关系数",
          min: -0.8,
          max: 0.8,
          interval: 0.4,
          nameTextStyle: { color: t.muted, fontSize: 10 },
          axisLabel: { color: t.muted, fontSize: 10 },
          splitLine: { lineStyle: { color: t.split } },
        },
        series: [
          mk("jpm", "摩根大通", cj, SOY_JPM),
          mk("gs", "高盛", cg, SOY_GS),
          mk("cofco", "中粮（对照）", cc, SOY_COFCO),
        ],
      },
      // 窄屏（手机）每个分组只有 ~56px，三家数值标签并排会互相压字：只保留主题对象摩根大通的标签，
      // 高盛/中粮的数值在 tooltip 与下方 8 列数据表中完整可读
      media: [
        {
          query: { maxWidth: 480 },
          option: {
            grid: { left: 44, right: 8 },
            series: [
              { id: "jpm", barMaxWidth: 15, barGap: "10%" },
              { id: "gs", barMaxWidth: 15, barGap: "10%", label: { show: false } },
              { id: "cofco", barMaxWidth: 15, barGap: "10%", label: { show: false } },
            ],
          },
        },
      ],
    };
  }, [cj, cg, cc, t]);

  /* ================= 图 3：滚动 250 日相关 ================= */
  const rollingOption = useMemo(() => {
    const mk = (name: string, arr: (number | null)[], color: string) => ({
      name,
      type: "line",
      data: arr,
      showSymbol: false,
      connectNulls: true,
      lineStyle: { width: 1.6, color },
      itemStyle: { color },
    });
    return {
      backgroundColor: "transparent",
      textStyle: { color: t.fg, fontFamily: "inherit" },
      tooltip: {
        trigger: "axis",
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number | null) => (v == null ? "—" : v.toFixed(3)),
      },
      legend: { data: ["摩根大通", "高盛", "中粮（对照）"], top: 0, textStyle: { color: t.muted, fontSize: 11 } },
      grid: { left: 48, right: 18, top: 38, bottom: 42 },
      xAxis: {
        type: "category",
        data: rolling.dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.floor(rolling.dates.length / 6), formatter: shortDate },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        name: "250日滚动相关",
        min: -1,
        max: 1,
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [
        {
          ...mk("摩根大通", rolling.jpm, SOY_JPM),
          markLine: {
            silent: true,
            symbol: "none",
            data: [{ yAxis: 0 }],
            lineStyle: { color: t.muted, type: "dashed", width: 1 },
            label: { show: false },
          },
        },
        mk("高盛", rolling.gs, SOY_GS),
        mk("中粮（对照）", rolling.cofco, SOY_COFCO),
      ],
    };
  }, [rolling, t]);

  /* ================= 图 4：五分组（过去 / 未来） ================= */
  const groupOption = useMemo(() => {
    const makeOption = (field: "past20" | "future20", axisName: string) => {
      const cats = ["第1组", "第2组", "第3组", "第4组", "第5组"];
      const vals = [...groups.jpm, ...groups.gs, ...groups.cofco]
        .map((g) => g[field])
        .filter((v): v is number => v != null);
      const lo = Math.min(0, ...vals);
      const hi = Math.max(0, ...vals);
      const span = Math.max(1, hi - lo);
      const mk = (name: string, rows: typeof groups.jpm, color: string) => ({
        name,
        type: "bar",
        barMaxWidth: 18,
        itemStyle: { color, borderRadius: 2 },
        data: rows.map((g) => g[field]),
        label: {
          show: true,
          position: "top",
          color: t.muted,
          fontSize: 9,
          formatter: (p: { value: number | null }) => (p.value == null ? "" : `${p.value > 0 ? "+" : ""}${p.value.toFixed(1)}`),
        },
      });
      return {
        backgroundColor: "transparent",
        textStyle: { color: t.fg, fontFamily: "inherit" },
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          backgroundColor: t.card,
          borderColor: t.border,
          textStyle: { color: t.fg, fontSize: 12 },
          formatter: (ps: { seriesName: string; dataIndex: number; value: number | null }[]) => {
            const i = ps[0]?.dataIndex ?? 0;
            const lines = [`<b>${groups.jpm[i].label}</b>`];
            for (const p of ps) {
              const rows = p.seriesName === "摩根大通" ? groups.jpm : p.seriesName === "高盛" ? groups.gs : groups.cofco;
              const g = rows[i];
              lines.push(
                `${p.seriesName}：${fmtPct(p.value)}（胜率 ${g.winRate ?? "—"}% · 净空变化 ${fmtSigned(g.avgD20Wan)} 万手）`
              );
            }
            return lines.join("<br/>");
          },
        },
        legend: { data: ["摩根大通", "高盛", "中粮（对照）"], top: 0, textStyle: { color: t.muted, fontSize: 11 } },
        grid: { left: 48, right: 14, top: 40, bottom: 40 },
        xAxis: {
          type: "category",
          data: cats,
          axisLabel: {
            color: t.muted,
            fontSize: 10,
            interval: 0,
            lineHeight: 13,
            formatter: (v: string) => (v === "第1组" ? "第1组\n减空最多" : v === "第5组" ? "第5组\n加空最多" : v),
          },
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
        },
        yAxis: {
          type: "value",
          name: axisName,
          min: Math.floor(lo - span * 0.22),
          max: Math.ceil(hi + span * 0.22),
          nameTextStyle: { color: t.muted, fontSize: 10 },
          axisLabel: { color: t.muted, fontSize: 10, formatter: "{value}%" },
          splitLine: { lineStyle: { color: t.split } },
        },
        series: [mk("摩根大通", groups.jpm, SOY_JPM), mk("高盛", groups.gs, SOY_GS), mk("中粮（对照）", groups.cofco, SOY_COFCO)],
      };
    };
    return {
      past: makeOption("past20", "过去20日涨跌"),
      future: makeOption("future20", "未来20日涨跌"),
    };
  }, [groups, t]);

  /* ================= 图 5：空单占前20空单比重（近250日） ================= */
  const shareOption = useMemo(() => {
    const n = history.dates.length;
    const from = Math.max(0, n - 250);
    const dates = history.dates.slice(from);
    const mk = (name: string, arr: (number | null)[], color: string) => ({
      name,
      type: "line",
      data: arr.slice(from),
      showSymbol: false,
      connectNulls: true,
      lineStyle: { width: 1.6, color },
      itemStyle: { color },
    });
    return {
      backgroundColor: "transparent",
      textStyle: { color: t.fg, fontFamily: "inherit" },
      tooltip: {
        trigger: "axis",
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number | null) => (v == null ? "—" : `${v.toFixed(2)}%`),
      },
      legend: { data: ["摩根空单占比", "高盛空单占比"], top: 0, textStyle: { color: t.muted, fontSize: 11 } },
      grid: { left: 46, right: 16, top: 36, bottom: 36 },
      xAxis: {
        type: "category",
        data: dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.floor(dates.length / 5), formatter: shortDate },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        name: "占前20空单 %",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10, formatter: "{value}%" },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [mk("摩根空单占比", history.jpm.shareS, SOY_JPM), mk("高盛空单占比", history.gs.shareS, SOY_GS)],
    };
  }, [history, t]);

  const yearlyRows = yearly.filter((y) => y.jpm.n >= 50);

  /* ================= 图 6：净空单与 20 日均值 ± 2σ 轨道（轨内区域着色，右轴主力收盘价） ================= */
  const devBandOption = useMemo(() => {
    const S = deviation.series;
    const mk = (m: SoyBandMember, color: string) => {
      const w = (v: number | null) => (v == null ? null : Math.round(v / 100) / 100); // 手 → 万手
      const net = S[`${m.key}_net`].map(w);
      const mid = S[`${m.key}_mid`].map(w);
      const upper = S[`${m.key}_upper`].map(w);
      const lower = S[`${m.key}_lower`].map(w);
      // 轨道阴影：净空有正有负，ECharts 堆叠面积会把正负分开堆导致错位；
      // 改用 custom series 直接按 (i, lower) / (i, upper) 的真实坐标画多边形，和上下轨线严格重合；
      // 数据缺口处分段，不跨缺口连线。坐标轴用显式 min/max 避免 0 把负值区间压扁。
      const validVals = [...net, ...mid, ...upper, ...lower].filter((v): v is number => v != null);
      const lo0 = validVals.length ? Math.min(...validVals) : 0;
      const hi0 = validVals.length ? Math.max(...validVals) : 1;
      const span = hi0 - lo0 || 1;
      const yMin = Math.round((lo0 - span * 0.08) * 100) / 100;
      const yMax = Math.round((hi0 + span * 0.14) * 100) / 100;
      const nPts = S.dates.length;
      const bandRuns: number[][] = [];
      {
        let run: number[] = [];
        for (let i = 0; i < nPts; i++) {
          if (lower[i] != null && upper[i] != null) run.push(i);
          else if (run.length) { if (run.length >= 2) bandRuns.push(run); run = []; }
        }
        if (run.length >= 2) bandRuns.push(run);
      }
      const zs = S[`${m.key}_z`];
      const price = history.price;
      return {
        backgroundColor: "transparent",
        textStyle: { color: t.fg, fontFamily: "inherit" },
        tooltip: {
          trigger: "axis",
          backgroundColor: t.card,
          borderColor: t.border,
          textStyle: { color: t.fg, fontSize: 12 },
          formatter: (ps: { dataIndex: number }[]) => {
            const i = ps[0]?.dataIndex ?? 0;
            const z = zs[i];
            const zone =
              z == null
                ? "—"
                : z >= deviation.k
                  ? "上轨外（净空拥挤）"
                  : z <= -deviation.k
                    ? "下轨外（净空极低）"
                    : "轨内（±2σ 内）";
            return [
              `<b>${S.dates[i]}</b>`,
              `${m.name}净空：${net[i] == null ? "—" : net[i] + " 万手"}`,
              `中轨（20日均值）：${mid[i] ?? "—"} 万手`,
              `上轨 +2σ：${upper[i] ?? "—"} 万手 · 下轨 −2σ：${lower[i] ?? "—"} 万手`,
              `偏离度 z：${z == null ? "—" : `${z > 0 ? "+" : ""}${z.toFixed(2)}σ`} · ${zone}`,
              `主力收盘：${price[i] == null ? "—" : Math.round(price[i]) + " 元/吨"}`,
            ].join("<br/>");
          },
        },
        legend: {
          data: ["净空", "中轨（20日均值）", "上轨 +2σ", "下轨 −2σ", "主力收盘"],
          top: 0,
          itemGap: 8,
          textStyle: { color: t.muted, fontSize: 10 },
        },
        grid: { left: 52, right: 52, top: 64, bottom: 26 },
        xAxis: {
          type: "category",
          data: S.dates,
          boundaryGap: false,
          axisLabel: { color: t.muted, fontSize: 10 },
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
        },
        yAxis: [
          {
            type: "value",
            name: "净空（万手）",
            nameTextStyle: { color: t.muted, fontSize: 10 },
            min: yMin,
            max: yMax,
            axisLabel: { color: t.muted, fontSize: 10 },
            splitLine: { lineStyle: { color: t.split } },
          },
          {
            type: "value",
            name: "元/吨",
            nameTextStyle: { color: t.muted, fontSize: 10 },
            scale: true,
            axisLabel: { color: t.muted, fontSize: 10 },
            splitLine: { show: false },
          },
        ],
        series: [
          {
            name: "__band",
            type: "custom",
            yAxisIndex: 0,
            data: [[0]],
            clip: true,
            silent: true,
            legendHoverLink: false,
            z: 1,
            renderItem: (_params: unknown, api: { coord: (v: [number, number]) => number[] }) => {
              const children: {
                type: "polygon";
                shape: { points: number[][] };
                style: { fill: string };
              }[] = [];
              for (const run of bandRuns) {
                const points: number[][] = [];
                for (const i of run) points.push(api.coord([i, lower[i] as number]));
                for (let k = run.length - 1; k >= 0; k--) {
                  points.push(api.coord([run[k], upper[run[k]] as number]));
                }
                children.push({
                  type: "polygon",
                  shape: { points },
                  style: { fill: hexA(color, 0.18) },
                });
              }
              return { type: "group", children };
            },
          },
          {
            name: "净空",
            type: "line",
            data: net,
            yAxisIndex: 0,
            symbol: "none",
            connectNulls: true,
            lineStyle: { width: 1.5, color },
            itemStyle: { color },
            z: 4,
          },
          {
            name: "中轨（20日均值）",
            type: "line",
            data: mid,
            yAxisIndex: 0,
            symbol: "none",
            connectNulls: true,
            lineStyle: { width: 1.1, color: t.muted, type: "dashed" },
            itemStyle: { color: t.muted },
            z: 3,
          },
          {
            name: "上轨 +2σ",
            type: "line",
            data: upper,
            yAxisIndex: 0,
            symbol: "none",
            connectNulls: true,
            lineStyle: { width: 1, color: "#C0392B", type: "dotted", opacity: 0.75 },
            itemStyle: { color: "#C0392B" },
            z: 2,
          },
          {
            name: "下轨 −2σ",
            type: "line",
            data: lower,
            yAxisIndex: 0,
            symbol: "none",
            connectNulls: true,
            lineStyle: { width: 1, color: "#2E8B57", type: "dotted", opacity: 0.75 },
            itemStyle: { color: "#2E8B57" },
            z: 2,
          },
          {
            name: "主力收盘",
            type: "line",
            data: price,
            yAxisIndex: 1,
            symbol: "none",
            showSymbol: false,
            connectNulls: true,
            lineStyle: { width: 1.3, color: t.fg, opacity: 0.55 },
            itemStyle: { color: t.fg },
            z: 2,
          },
        ],
      };
    };
    return { jpm: mk(devJ, SOY_JPM), gs: mk(devG, SOY_GS) };
  }, [deviation, devJ, devG, history.price, t]);

  /* ================= 图 7：按 |z| 分档 → 未来 20 日绝对涨跌 / 趋势效率 ================= */
  const devTierOption = useMemo(() => {
    const tierLabels = ["常态\n|z|<0.5", "0.5–1σ", "1–1.5σ", "1.5–2σ", "极端\n≥2σ"];
    const defs = [
      { name: "摩根净空", sig: devJ, color: SOY_JPM },
      { name: "高盛净空", sig: devG, color: SOY_GS },
      { name: "两家合计净空", sig: devC, color: t.fg },
    ];
    const make = (mode: "abs" | "er") => {
      const base = mode === "abs" ? devBase.absF20 : devBase.er20;
      return {
        backgroundColor: "transparent",
        textStyle: { color: t.fg, fontFamily: "inherit" },
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          backgroundColor: t.card,
          borderColor: t.border,
          textStyle: { color: t.fg, fontSize: 12 },
          formatter: (ps: { seriesName: string; dataIndex: number }[]) => {
            const i = ps[0]?.dataIndex ?? 0;
            const lines = [`<b>${tierLabels[i].replace(/\n/g, " ")}</b>`];
            for (const p of ps) {
              const d = defs.find((x) => x.name === p.seriesName);
              const tr = d?.sig.tiers[i];
              lines.push(
                `${p.seriesName}：${
                  mode === "abs" ? `|f20| ${f2(tr?.absF20)}%（中位 ${f2(tr?.medAbsF20)}%）` : `ER ${f3(tr?.er20)}`
                } · n=${tr?.n} · 平均 ${fmtPct(tr?.avgF20)} · 胜率 ${tr?.winRate}%`
              );
            }
            return lines.join("<br/>");
          },
        },
        legend: { data: defs.map((d) => d.name), top: 0, textStyle: { color: t.muted, fontSize: 11 } },
        grid: { left: 46, right: 14, top: 46, bottom: 36 },
        xAxis: {
          type: "category",
          data: tierLabels,
          axisLabel: { color: t.muted, fontSize: 9, interval: 0, lineHeight: 12 },
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
        },
        yAxis: {
          type: "value",
          name: mode === "abs" ? "未来20日 |涨跌| %" : "趋势效率 ER（越高越单边）",
          nameTextStyle: { color: t.muted, fontSize: 10 },
          axisLabel: { color: t.muted, fontSize: 10, formatter: mode === "abs" ? "{value}%" : "{value}" },
          splitLine: { lineStyle: { color: t.split } },
        },
        series: defs.map((d, di) => ({
          name: d.name,
          type: "bar",
          barMaxWidth: 14,
          itemStyle: { color: d.color, borderRadius: 2 },
          data: d.sig.tiers.map((tr) => (mode === "abs" ? tr.absF20 : tr.er20)),
          ...(di === 0
            ? {
                markLine: {
                  silent: true,
                  symbol: "none",
                  data: [{ yAxis: base }],
                  lineStyle: { color: t.fg, type: "dashed" as const, width: 1, opacity: 0.5 },
                  label: {
                    position: "insideEndTop" as const,
                    color: t.muted,
                    fontSize: 9,
                    formatter: mode === "abs" ? `全样本 ${f2(base)}%` : `全样本 ${f3(base)}`,
                  },
                },
              }
            : {}),
        })),
      };
    };
    return { abs: make("abs"), er: make("er") };
  }, [devBase, devJ, devG, devC, t]);

  return (
    <div className="flex flex-col lg:flex-row gap-6">
      <ReportToc items={TOC} />

      <div className="flex-1 min-w-0">
        {/* ================= 核心结论 ================= */}
        <section id="tldr" className="mb-4" style={{ scrollMarginTop: 92 }}>
          <div className="card p-4 sm:p-6 relative overflow-hidden">
            <div
              className="absolute -right-16 -top-16 w-56 h-56 rounded-full pointer-events-none"
              style={{ background: `radial-gradient(circle, ${SOY_JPM}22, transparent 70%)` }}
            />
            <div className="flex items-center gap-2 text-[var(--muted)] text-[10px] sm:text-xs font-semibold tracking-widest uppercase">
              <Building2 className="w-4 h-4" style={{ color: SOY_JPM }} />
              Soybean Oil · Foreign Member Position Research
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight mt-2 leading-tight">
              豆油的外资席位：
              <span style={{ color: SOY_JPM }}>持仓跟着价格走</span>，还是价格跟着持仓走？
            </h1>
            <p className="text-xs sm:text-sm text-[var(--muted)] mt-3 leading-relaxed max-w-4xl">
              用大商所前 20 名会员持仓里「摩根大通」「高盛（原乾坤期货）」两个外资席位的逐日数据（{sample.start} 至 {sample.end}，
              {sample.contracts} 个 01 / 05 / 09 合约、{sample.contractDays.toLocaleString()} 个合约-交易日），检验市场上流传的说法：
              <b className="text-[var(--foreground)]">外资持仓变化与豆油价格相关性很高</b>。
              结论是——相关确实高，但方向是「价格 → 持仓」：<b className="text-[var(--foreground)]">涨了减空（或减多）、跌了加空，同步甚至略滞后，对未来 20 日涨跌没有预测力</b>。而且在豆油上，外资长期是<b className="text-[var(--foreground)]">净多</b>一方，中粮才是空头主力。
            </p>
            <div className="flex flex-wrap gap-2 mt-4 text-[11px] text-[var(--muted)]">
              <span className="px-2 py-1 rounded bg-[var(--card-hover)]">样本区间 {sample.start} — {sample.end}</span>
              <span className="px-2 py-1 rounded bg-[var(--card-hover)]">大商所每日前 20 名会员持仓</span>
              <span className="px-2 py-1 rounded bg-[var(--card-hover)]">
                01/05/09 交割月（最新占豆油持仓 {sample.oiCoverageLatestPct}%）
              </span>
              <span className="px-2 py-1 rounded bg-[var(--card-hover)]">有效交易日 {sample.tradingDays}</span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
              <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
                <div className="text-[10px] text-[var(--muted)]">摩根大通 · 净空（最新）</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: SOY_JPM }}>
                    {jpm.netShortWan}
                  </span>
                  <span className="text-[10px] text-[var(--muted)]">万手</span>
                </div>
                <div className="text-[10px] text-[var(--muted)] mt-1">
                  {current.date} · 250 日水位 {jpm.lvlPct ?? "—"}% · 近 5 日 {fmtSigned(jpm.d5Wan)} 万手
                </div>
              </div>
              <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
                <div className="text-[10px] text-[var(--muted)]">高盛 · 净空（最新）</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: SOY_GS }}>
                    {gs.netShortWan}
                  </span>
                  <span className="text-[10px] text-[var(--muted)]">万手</span>
                </div>
                <div className="text-[10px] text-[var(--muted)] mt-1">
                  {current.date} · 250 日水位 {gs.lvlPct ?? "—"}% · 近 5 日 {fmtSigned(gs.d5Wan)} 万手
                </div>
              </div>
              <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
                <div className="text-[10px] text-[var(--muted)]">两家合计 · 占前 20 空单</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-xl sm:text-2xl font-bold tracking-tight">{both.latestShareShortPct}%</span>
                </div>
                <div className="text-[10px] text-[var(--muted)] mt-1">
                  合计净空 {both.latestNetShortWan} 万手（占前 20 多单 {(jpm.shareLongPct + gs.shareLongPct).toFixed(2)}%）
                </div>
              </div>
              <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
                <div className="text-[10px] text-[var(--muted)]">20 日净空变化 × 未来 20 日涨跌</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-xl sm:text-2xl font-bold tracking-tight">≈ 0</span>
                </div>
                <div className="text-[10px] text-[var(--muted)] mt-1">
                  摩根 {fmtSigned(cj.d20F20)} · 高盛 {fmtSigned(cg.d20F20)}（同期 {fmtSigned(cj.d20P20)} / {fmtSigned(cg.d20P20)}）
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
            <div className="card p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: SOY_JPM }}>
                <TrendingUp className="w-4 h-4" /> 同期很准：涨了减空
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed mt-2">
                20 日净空变化与<b>同期</b> 20 日涨跌的相关系数：摩根 <b className="text-[var(--foreground)]">{fmtSigned(cj.d20P20)}</b>、高盛{" "}
                <b className="text-[var(--foreground)]">{fmtSigned(cg.d20P20)}</b>（负号 = 涨时减空、跌时加空）。
                <br />
                两家强度很接近（5 日 {fmtSigned(cj.d5P5)} vs {fmtSigned(cg.d5P5)}）；只看单边空单时，高盛 5 日 / 20 日同步都略紧于摩根（{fmtSigned(cj.short.d5P5, 3)} /{" "}
                {fmtSigned(cj.short.d20P20, 3)} vs {fmtSigned(cg.short.d5P5, 3)} / {fmtSigned(cg.short.d20P20, 3)}，见 PART 02 对照表）。
                <br />
                五分组里净空降得最多的一组此前 20 日平均 <b className={numTone(groups.jpm[0].past20)}>{fmtPct(groups.jpm[0].past20)}</b>，净空加得最多的一组平均{" "}
                <b className={numTone(groups.jpm[4].past20)}>{fmtPct(groups.jpm[4].past20)}</b>（摩根）。
              </p>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: SOY_COFCO }}>
                <Scale className="w-4 h-4" /> 未来没用：不是领先指标
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed mt-2">
                20 日净空变化与<b>未来 20 日</b>涨跌相关仅 <b className="text-[var(--foreground)]">{fmtSigned(cj.d20F20)}</b> /{" "}
                <b className="text-[var(--foreground)]">{fmtSigned(cg.d20F20)}</b>；变化领先 1–5 日的相关绝对值全部 ≤{" "}
                {Math.max(futureLags.jpm, futureLags.gs).toFixed(2)}。
                <br />
                五分组未来 20 日收益没有单调梯度；把外资调仓当「领先信号」在统计上站不住。
                <br />
                偏离度检验（PART 05）：净空单（空单 − 多单）偏离到均值 ± 2σ 轨道外后，未来 20 日趋势效率没有稳定升高——主口径三家上轨外 ER 略低于轨内、下轨外略高，但自助法置信区间全部跨 0，且换成 120 / 250 日窗口方向直接翻转；高偏离不是趋势起点。
              </p>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: SOY_GS }}>
                <Eye className="w-4 h-4" /> 高水位 ≠ 看跌信号
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed mt-2">
                两家合计净空 {both.latestNetShortWan} 万手（净多）、占前 20 空单 {both.latestShareShortPct}%；摩根、高盛均已转为净多（{jpm.netShortWan} / {gs.netShortWan} 万手），
                但净空规模处自身一年区间高位（水位 {jpm.lvlPct}% / {gs.lvlPct}%），说明净多在收缩。
                <br />
                历史上净空水位 ≥80% 之后 20 日，摩根平均 {fmtPct(zonesJ.high.avgFuture20)}（胜率 {zonesJ.high.winRate}%）、高盛 {fmtPct(zonesG.high.avgFuture20)}（{zonesG.high.winRate}%），基线{" "}
                {fmtPct(zonesBase.avgFuture20)}——高水位之后并不系统性下跌，摩根反而偏强。
              </p>
            </div>
          </div>

          {/* 当前读数 */}
          <div className="rounded-lg p-4 mt-3" style={{ background: "var(--card)", borderLeft: `3px solid ${SOY_GS}` }}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <Info className="w-4 h-4" style={{ color: SOY_GS }} />
                当前读数（{current.date} · 主力 {current.main} 收 {fmtInt(current.price)} 元/吨 · 当日 {fmtPct((current.ret1 ?? 0) * 100)} · 近 5 日 {fmtPct((current.p5 ?? 0) * 100)}）
              </div>
              <span className="text-[10px] text-[var(--muted)]">自动复算 · {data.source}</span>
            </div>
            <div className="overflow-x-auto mt-3">
              <table className="w-full text-[11px]">
                <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <Th>席位</Th>
                    <Th right>多单</Th>
                    <Th right>空单</Th>
                    <Th right>净空</Th>
                    <Th right>250日水位</Th>
                    <Th right>近1日变化</Th>
                    <Th right>近5日变化</Th>
                    <Th right>近20日变化</Th>
                    <Th right>占前20空单</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {[
                    { name: "摩根大通", m: jpm, color: SOY_JPM },
                    { name: "高盛", m: gs, color: SOY_GS },
                    { name: "中粮（对照）", m: cofco, color: SOY_COFCO },
                  ].map(({ name, m, color }) => (
                    <tr key={name}>
                      <Td className="font-semibold" >
                        <span style={{ color }}>{name}</span>
                      </Td>
                      <Td right>{fmtInt(m.long)}</Td>
                      <Td right>{fmtInt(m.short)}</Td>
                      <Td right className="font-semibold">{fmtSigned(m.netShortWan)}</Td>
                      <Td right className="font-semibold">{m.lvlPct ?? "—"}%</Td>
                      <Td right className={signTone(m.d1Wan)}>{fmtSigned(m.d1Wan)}</Td>
                      <Td right className={signTone(m.d5Wan)}>{fmtSigned(m.d5Wan)}</Td>
                      <Td right className={signTone(m.d20Wan)}>{fmtSigned(m.d20Wan)}</Td>
                      <Td right>{m.shareShortPct}%</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-[var(--muted)] mt-3 leading-relaxed">
              当前摩根净空 {jpm.netShortWan} 万手（净多；250 日净空水位 {jpm.lvlPct}%），高盛 {gs.netShortWan} 万手（净多；水位 {gs.lvlPct}%）；两家合计净空 {both.latestNetShortWan} 万手、占前 20 空单{" "}
              {both.latestShareShortPct}%。两家净空规模都远低于各自峰值（摩根 {summary.members.jpm.peakNetShortWan} 万手 · {summary.members.jpm.peakNetShortDate}，高盛 {summary.members.gs.peakNetShortWan} 万手 ·{" "}
              {summary.members.gs.peakNetShortDate}）；近 5 日摩根继续减多（净空 {fmtSigned(jpm.d5Wan)} 万手，更偏净多）、高盛加空（净空 {fmtSigned(gs.d5Wan)} 万手，仍净多 {fmtWan(Math.abs(gs.netShortWan))}），
              两家方向相反。中粮（对照）当前净空 {cofco.netShortWan} 万手（占前 20 空单 {cofco.shareShortPct}%），是豆油前 20 里最大的空头——
              <b className="text-[var(--foreground)]">豆油上外资长期是净多一方，中粮才是空头主力</b>。
            </p>
          </div>
        </section>

        {/* ================= PART 01 五年全景 ================= */}
        <Card
          id="panorama"
          tag="PART 01"
          title="五年全景：外资在豆油上长期净多，中粮才是空头主力"
          desc={
            <>
              把五年逐日数据画在一起（价格左轴，净空右轴，正数 = 净空、负数 = 净多）。两个事实一眼可见：① 外资并非豆油的天然空头——摩根 2022 / 2023 平均净空{" "}
              {fmtWan(yearAvg.find((y) => y.year === "2022")?.jpm_netWan)} / {fmtWan(yearAvg.find((y) => y.year === "2023")?.jpm_netWan)}，2024 年降到{" "}
              {fmtWan(yearAvg.find((y) => y.year === "2024")?.jpm_netWan)}，2025 / 2026 转为净多 {fmtWan(yearAvg.find((y) => y.year === "2025")?.jpm_netWan)} /{" "}
              {fmtWan(yearAvg.find((y) => y.year === "2026")?.jpm_netWan)}；高盛自 2023 年上榜后一路净多，2024 / 2025 / 2026 平均{" "}
              {fmtWan(yearAvg.find((y) => y.year === "2024")?.gs_netWan)} / {fmtWan(yearAvg.find((y) => y.year === "2025")?.gs_netWan)} /{" "}
              {fmtWan(yearAvg.find((y) => y.year === "2026")?.gs_netWan)}（负 = 净多）；中粮常年在净空一侧，2026 平均 +{fmtWan(yearAvg.find((y) => y.year === "2026")?.cofco_netWan)}。② 净空规模与价格水平几乎无关（摩根{" "}
              {fmtSigned(cj.levelPrice, 3)}、高盛 {fmtSigned(cg.levelPrice, 3)}），与过去 20 日涨跌负相关更强（{fmtSigned(cj.levelP20, 3)} / {fmtSigned(cg.levelP20, 3)}）——不是绝对价格高低，而是「最近跌了 / 涨不动」才驱动净空上升。
            </>
          }
        >
          <div className="h-[340px]">
            <EChart option={panoramaOption} height={"100%"} />
          </div>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-[11px]">
              <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                <tr>
                  <Th>年份</Th>
                  <Th right>主力均价（元/吨）</Th>
                  <Th right>摩根平均净空（万手）</Th>
                  <Th right>高盛平均净空（万手）</Th>
                  <Th right>中粮平均净空（万手）</Th>
                  <Th>解读</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {yearAvg.map((y) => (
                  <tr key={y.year}>
                    <Td className="font-semibold">{y.year}</Td>
                    <Td right>{fmtInt(y.price)}</Td>
                    <Td right className={signTone(y.jpm_netWan)}>{fmtSigned(y.jpm_netWan)}</Td>
                    <Td right className={signTone(y.gs_netWan)}>{fmtSigned(y.gs_netWan)}</Td>
                    <Td right className={signTone(y.cofco_netWan)}>{fmtSigned(y.cofco_netWan)}</Td>
                    <Td className="text-[var(--muted)]">
                      {y.year === "2021"
                        ? "样本仅 12 月"
                        : (y.jpm_netWan ?? 0) > 0 || (y.gs_netWan ?? 0) > 0
                        ? "外资平均净空"
                        : "外资平均净多"}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-[10px] text-[var(--muted)] mt-2">
            表中为净空（空单 − 多单），负数 = 净多；2021 年仅 12 月 {yearAvg[0]?.n} 个交易日，不具代表性。
          </div>
        </Card>

        {/* ================= PART 02 相关性 ================= */}
        <Card
          id="corr"
          tag="PART 02"
          title="同期相关 vs 未来相关：看到的只是「同步镜像」"
          desc={
            <>
              统一定义：净空 = 空单 − 多单，变化为正 = 加空 / 减多。把 1 / 5 / 20 日净空变化分别与「同期」和「未来」同长度涨跌配对。
              同期相关强（摩根 {fmtSigned(cj.d20P20)}、高盛 {fmtSigned(cg.d20P20)}），未来相关几乎为 0（{fmtSigned(cj.d20F20)} / {fmtSigned(cg.d20F20)}）；
              中粮作为对照方向相反（同期 {fmtSigned(cc.d20P20)}）。这是典型的「追随价格」而非「领先价格」。
            </>
          }
        >
          <div className="h-[320px]">
            <EChart option={corrOption} height={"100%"} />
          </div>
          <p className="md:hidden text-[10px] text-[var(--muted)] -mt-1">窄屏仅标注摩根大通柱值以免压字；高盛、中粮数值见下方表（或点按柱子看提示）。</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[11px] font-semibold">领先滞后：未来 1–5 日 ≈ 0</div>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                20 日净空变化 vs 第 t+lag 日涨跌：摩根、高盛在 lag = +1 … +5 的相关系数绝对值最大仅 {Math.max(futureLags.jpm, futureLags.gs).toFixed(3)}；
                显著为负的只出现在 lag ≤ 0（当日与过去）。持仓变化之后，价格没有可辨认的延续方向。
              </p>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[11px] font-semibold">净空水平：与绝对价格几乎无关，跟过去 20 日反向</div>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                净空规模（水平）与主力收盘：摩根 {fmtSigned(cj.levelPrice)}、高盛 {fmtSigned(cg.levelPrice)}（≈0）；与过去 20 日涨跌：{fmtSigned(cj.levelP20)} /{" "}
                {fmtSigned(cg.levelP20)}；与未来 20 日涨跌：{fmtSigned(cj.levelF20)} / {fmtSigned(cg.levelF20)}（弱正、量级很小）。
              </p>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[11px] font-semibold">中粮是另一套逻辑</div>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                同期相关 {fmtSigned(cc.d20P20, 3)}、未来 20 日 {fmtSigned(cc.d20F20, 3)}：中粮的净空往往在价格上涨时增加、下跌时减少（高抛低吸的套保节奏），
                与外资「追涨杀跌」的同步调仓方向相反。
              </p>
            </div>
          </div>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-[11px]">
              <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                <tr>
                  <Th>席位</Th>
                  <Th right>净空水平 × 价格</Th>
                  <Th right>1日变化 × 当日</Th>
                  <Th right>5日变化 × 同期5日</Th>
                  <Th right>5日变化 × 未来5日</Th>
                  <Th right>20日变化 × 同期20日</Th>
                  <Th right>20日变化 × 未来20日</Th>
                  <Th right>样本数（20日）</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {[
                  { name: "摩根大通", c: cj, color: SOY_JPM },
                  { name: "高盛", c: cg, color: SOY_GS },
                  { name: "中粮（对照）", c: cc, color: SOY_COFCO },
                ].map(({ name, c, color }) => (
                  <tr key={name}>
                    <Td className="font-semibold" >
                      <span style={{ color }}>{name}</span>
                    </Td>
                    <Td right>{fmtSigned(c.levelPrice, 3)}</Td>
                    <Td right>{fmtSigned(c.d1Ret1, 3)}</Td>
                    <Td right>{fmtSigned(c.d5P5, 3)}</Td>
                    <Td right>{fmtSigned(c.d5F5, 3)}</Td>
                    <Td right className="font-semibold">{fmtSigned(c.d20P20, 3)}</Td>
                    <Td right className="font-semibold">{fmtSigned(c.d20F20, 3)}</Td>
                    <Td right>{c.n.d20P20}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-[10px] text-[var(--muted)] mt-2">
            相关系数为 Pearson 简单相关，只用双方都有效的交易日；重叠的前后 20 日窗口会低估标准误，因此本报告不把它当显著性检验，只看方向与量级。
          </div>

          {/* 补充口径：只看单边空单（剔除多单） */}
          <div className="mt-4 rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
            <div className="text-xs font-semibold">补充口径：只看单边空单（剔除多单），高盛是否更紧？</div>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              把多单拿掉、只用「空单存量」与「空单变化」和价格配对：高盛在 5 日、20 日同步以及空单水平上都比摩根略紧（{fmtSigned(cg.short.d5P5, 3)} / {fmtSigned(cg.short.d20P20, 3)} /{" "}
              {fmtSigned(cg.short.levelP20, 3)} vs {fmtSigned(cj.short.d5P5, 3)} / {fmtSigned(cj.short.d20P20, 3)} / {fmtSigned(cj.short.levelP20, 3)}），差距 0.04~0.15 个相关系数，
              在重叠样本下分不出实质高下。未来 20 日一项两家都接近 0（高盛 {fmtSigned(cg.short.levelF20, 3)}、摩根 {fmtSigned(cj.short.levelF20, 3)}），仍是弱相关；结论不变：都是同步镜像，不是领先信号。
            </p>
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-[11px]">
                <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <Th>单边空单口径</Th>
                    <Th right>摩根大通</Th>
                    <Th right>高盛</Th>
                    <Th right className="hidden sm:table-cell">差值（高盛 − 摩根）</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {[
                    { label: "空单变化 5 日 × 同期 5 日", a: cj.short.d5P5, b: cg.short.d5P5 },
                    { label: "空单变化 20 日 × 同期 20 日", a: cj.short.d20P20, b: cg.short.d20P20 },
                    { label: "空单水平 × 过去 20 日涨跌", a: cj.short.levelP20, b: cg.short.levelP20 },
                    { label: "空单水平 × 未来 20 日涨跌", a: cj.short.levelF20, b: cg.short.levelF20 },
                  ].map(({ label, a, b }) => {
                    const diff = a != null && b != null ? b - a : null;
                    return (
                      <tr key={label}>
                        <Td>{label}</Td>
                        <Td right>{fmtSigned(a, 3)}</Td>
                        <Td right>{fmtSigned(b, 3)}</Td>
                        <Td right className="hidden sm:table-cell">{diff == null ? "—" : `${diff > 0 ? "+" : ""}${diff.toFixed(3)}`}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="text-[10px] text-[var(--muted)] mt-2 leading-relaxed">
              读数：负号越强 = 该口径下与价格越同步（涨时减空 / 跌时加空）；差值 = 高盛 − 摩根（窄屏只显示两列）。对照主口径（净空 = 空单 − 多单）：20 日变化 vs 同期
              摩根 {fmtSigned(cj.d20P20, 3)} / 高盛 {fmtSigned(cg.d20P20, 3)}；250 日滚动相关中位 摩根 {rollJ.median?.toFixed(2)} / 高盛{" "}
              {rollG.median?.toFixed(2)}，两家几乎一致。样本 n = {cj.short.n.d5P5}（5 日变化）/ {cj.short.n.d20P20}（20 日变化）。
            </div>
          </div>
        </Card>

        {/* ================= PART 03 滚动相关与分年度 ================= */}
        <Card
          id="rolling"
          tag="PART 03"
          title="滚动相关与分年度：同期负相关五年稳定，未来方向飘忽"
          desc={
            <>
              滚动 250 日窗口里，「20 日净空变化 vs 同期 20 日涨跌」的相关：摩根 {rollJ.n} 个窗口中 {rollJ.posPct?.toFixed(0)}% 为正，
              <b className="text-[var(--foreground)]">{(100 - (rollJ.posPct ?? 0)).toFixed(0)}% 为负</b>（{rollJ.min?.toFixed(2)} ~ {rollJ.max?.toFixed(2)}，中位 {rollJ.median?.toFixed(2)}）；高盛{" "}
              {(100 - (rollG.posPct ?? 0)).toFixed(0)}% 为负（{rollG.min?.toFixed(2)} ~ {rollG.max?.toFixed(2)}，中位 {rollG.median?.toFixed(2)}）；中粮{" "}
              {rollC.posPct?.toFixed(0)}% 的窗口为正（中位 {fmtSigned(rollC.median, 2)}）。分年度看，摩根 2022–2026、高盛 2023–2026（上榜起）每一年的同期相关都为负，而「未来 20 日」相关的符号因席位与年份而异
              （摩根 2024 转正后 2025 / 2026 又转负，高盛 2024–2026 持续为正），没有一致方向。
            </>
          }
        >
          <div className="h-[310px]">
            <EChart option={rollingOption} height={"100%"} />
          </div>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-[11px]">
              <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                <tr>
                  <Th>年份</Th>
                  <Th right>摩根 · 同期</Th>
                  <Th right>摩根 · 未来</Th>
                  <Th right>高盛 · 同期</Th>
                  <Th right>高盛 · 未来</Th>
                  <Th right>中粮 · 同期</Th>
                  <Th right>中粮 · 未来</Th>
                  <Th right>有效样本</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {yearlyRows.map((y) => (
                  <tr key={y.year}>
                    <Td className="font-semibold">{y.year}</Td>
                    <Td right className={numTone(y.jpm.p20)}>{fmtSigned(y.jpm.p20)}</Td>
                    <Td right className={numTone(y.jpm.f20)}>{fmtSigned(y.jpm.f20)}</Td>
                    <Td right className={numTone(y.gs.p20)}>{fmtSigned(y.gs.p20)}</Td>
                    <Td right className={numTone(y.gs.f20)}>{fmtSigned(y.gs.f20)}</Td>
                    <Td right className={numTone(y.cofco.p20)}>{fmtSigned(y.cofco.p20)}</Td>
                    <Td right className={numTone(y.cofco.f20)}>{fmtSigned(y.cofco.f20)}</Td>
                    <Td right>{y.jpm.n}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-[10px] text-[var(--muted)] mt-2">2021 年样本仅 3 个有效交易日，不列入分年度表。</div>
        </Card>

        {/* ================= PART 04 五分组 ================= */}
        <Card
          id="groups"
          tag="PART 04"
          title="五分组：过去 20 日方向清楚，未来 20 日没有梯度"
          desc={
            <>
              按 20 日净空变化从低到高把交易日等分成五组（第 1 组 = 净空降得最多 / 减空加多最多，第 5 组 = 净空加得最多 / 加空减多最多）。
              如果外资调仓是领先指标，第 5 组的「未来 20 日」收益应该显著低于第 1 组；实际是：摩根过去 20 日收益从{" "}
              {fmtPct(groups.jpm[0].past20)} 落到 {fmtPct(groups.jpm[4].past20)}（极差{" "}
              {(groups.jpm[0].past20! - groups.jpm[4].past20!).toFixed(1)} 个百分点，中间第 3 组 {fmtPct(groups.jpm[2].past20)} 有小幅回升），高盛从 {fmtPct(groups.gs[0].past20)} 到{" "}
              {fmtPct(groups.gs[4].past20)}（极差 {(groups.gs[0].past20! - groups.gs[4].past20!).toFixed(1)} 个百分点，第 3 组无样本）；但「未来 20 日」五组收益在 0 附近乱跳、没有单调梯度；中粮则完全相反
              （过去 20 日从 {fmtPct(groups.cofco[0].past20)} 升到 {fmtPct(groups.cofco[4].past20)}）。
            </>
          }
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-semibold mb-1">过去 20 日涨跌（按 20 日净空变化分组）</div>
              <div className="h-[290px]">
                <EChart option={groupOption.past} height={"100%"} />
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold mb-1">未来 20 日涨跌（分组后观察，应单调才叫领先）</div>
              <div className="h-[290px]">
                <EChart option={groupOption.future} height={"100%"} />
              </div>
            </div>
          </div>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-[11px]">
              <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                <tr>
                  <Th>分组（净空变化）</Th>
                  <Th right>摩根 · 过去</Th>
                  <Th right>摩根 · 未来（胜率）</Th>
                  <Th right>高盛 · 过去</Th>
                  <Th right>高盛 · 未来（胜率）</Th>
                  <Th right>中粮 · 过去</Th>
                  <Th right>中粮 · 未来（胜率）</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {groups.jpm.map((g, i) => (
                  <tr key={g.key}>
                    <Td className="font-medium">{g.label}</Td>
                    <Td right className={numTone(groups.jpm[i].past20)}>{fmtPct(groups.jpm[i].past20)}</Td>
                    <Td right>
                      <span className={numTone(groups.jpm[i].future20)}>{fmtPct(groups.jpm[i].future20)}</span>
                      <span className="text-[var(--muted)]">（{groups.jpm[i].winRate}%）</span>
                    </Td>
                    <Td right className={numTone(groups.gs[i].past20)}>{fmtPct(groups.gs[i].past20)}</Td>
                    <Td right>
                      <span className={numTone(groups.gs[i].future20)}>{fmtPct(groups.gs[i].future20)}</span>
                      <span className="text-[var(--muted)]">（{groups.gs[i].winRate}%）</span>
                    </Td>
                    <Td right className={numTone(groups.cofco[i].past20)}>{fmtPct(groups.cofco[i].past20)}</Td>
                    <Td right>
                      <span className={numTone(groups.cofco[i].future20)}>{fmtPct(groups.cofco[i].future20)}</span>
                      <span className="text-[var(--muted)]">（{groups.cofco[i].winRate}%）</span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-[10px] text-[var(--muted)] mt-2">
            每组约 {groups.jpm[0].n} 个交易日；全样本未来 20 日平均涨跌 {fmtPct(zonesBase.avgFuture20)}，胜率 {zonesBase.winRate}%。
          </div>
        </Card>

        {/* ================= PART 05 净空单偏离度（均值 ± 2σ 轨道）与未来趋势 ================= */}
        <Card
          id="deviation"
          tag="PART 05"
          title="净空单偏离度（均值 ± 2σ 轨道）：偏离轨道≠走出趋势，窗口一长方向还翻转"
          desc={
            <>
              口径按「均值走势 ± {deviation.k}σ 上下轨」重做：对摩根 / 高盛 / 两家合计的
              <b className="text-[var(--foreground)]">净空单（空单 − 多单，已扣掉两家自己的多单；正 = 净空、负 = 净多）</b>逐日序列，中轨 = 过去 {deviation.window} 个席位交易日均值，上轨 = 中轨 + {deviation.k}σ、下轨 = 中轨 −{" "}
              {deviation.k}σ（σ 为同期总体标准差，布林带经典 20 日 / 2 倍参数），上下轨之间是常态区；偏离度 z =（净空 − 中轨）/ σ，z ≥ +{deviation.k} 即突破上轨（净空拥挤 / 净多收缩到极致），z ≤ −{deviation.k}{" "}
              即跌破下轨（净空极低 / 净多高企）；另以 {deviation.windows.filter((w) => w !== deviation.window).join(" / ")} 日窗口做稳健性对照。未来 20 日趋势用平均绝对涨跌 |f20| 与趋势效率 ER（0 = 来回震荡，1 = 单边到底），全样本{" "}
              {devBase.n} 天基线 |f20| {f2(devBase.absF20)}%、ER {f3(devBase.er20)}。检验结果：偏离轨道并不带出趋势——
              <b className="text-[var(--foreground)]">上轨外（净空拥挤）之后未来 20 日波动收敛、方向不一致</b>（|f20| 摩根 {f2(devJ.zones.above.absF20)}% vs 轨内 {f2(devJ.zones.inside.absF20)}%，合计 ER {f3(devC.zones.above.er20)} vs {f3(devC.zones.inside.er20)}，平均收益摩根 {fmtPct(devJ.zones.above.avgF20)} / 高盛 {fmtPct(devG.zones.above.avgF20)}），
              <b className="text-[var(--foreground)]">下轨外（净空极低 / 净多高企）之后偏修复反弹但波动更大</b>（合计平均 {fmtPct(devC.zones.below.avgF20)}、胜率 {devC.zones.below.winRate}%，|f20| {f2(devC.zones.below.absF20)}%、ER {f3(devC.zones.below.er20)} 反高于轨内）；所有主口径 Δ|f20|、ΔER 的 95% 置信区间全部跨 0。
            </>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[11px] font-semibold">直接回答：偏离轨道 ≠ 走出趋势</div>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                上轨外 z≥+{deviation.k}（净空拥挤 / 净多收缩到极致）：摩根未来 20 日 |f20| {f2(devJ.zones.above.absF20)}% vs 轨内 {f2(devJ.zones.inside.absF20)}%、平均{" "}
                {fmtPct(devJ.zones.above.avgF20)}、胜率 {devJ.zones.above.winRate}%、ER {f3(devJ.zones.above.er20)} vs {f3(devJ.zones.inside.er20)}；高盛 |f20| {f2(devG.zones.above.absF20)}% vs{" "}
                {f2(devG.zones.inside.absF20)}%、平均 {fmtPct(devG.zones.above.avgF20)}、胜率 {devG.zones.above.winRate}%、ER {f3(devG.zones.above.er20)} vs {f3(devG.zones.inside.er20)}；合计 ER{" "}
                {f3(devC.zones.above.er20)} vs {f3(devC.zones.inside.er20)}。对常态区 |z|&lt;0.5 的差：摩根 Δ|f20| {fmtSigned(devJ.bootstrap.above.abs.diff, 2)}%
                （95%CI {f2(devJ.bootstrap.above.abs.ciLow)} ~ {f2(devJ.bootstrap.above.abs.ciHigh)}）、ΔER {fmtSigned(devJ.bootstrap.above.er.diff, 3)}（{f3(devJ.bootstrap.above.er.ciLow)} ~{" "}
                {f3(devJ.bootstrap.above.er.ciHigh)}），均跨 0；高盛与合计同样跨 0。未来 40 日也不放大（合计上轨外 |f40| {f2(devC.horizons[3].above.absF)}% vs 常态 {f2(devC.horizons[3].calm.absF)}%）。
                <br />
                下轨外 z≤−{deviation.k}（净空极低 / 净多高企）：合计未来 20 日平均 {fmtPct(devC.zones.below.avgF20)}、胜率 {devC.zones.below.winRate}%，摩根 {fmtPct(devJ.zones.below.avgF20)}（{devJ.zones.below.winRate}%）、高盛{" "}
                {fmtPct(devG.zones.below.avgF20)}（{devG.zones.below.winRate}%）；但 |f20| {f2(devC.zones.below.absF20)}%、ER {f3(devC.zones.below.er20)} 都高于轨内（{f2(devC.zones.inside.absF20)}% /{" "}
                {f3(devC.zones.inside.er20)}）——是波动放大下的偏多修复，不是低波单边趋势；自助法 Δ 同样跨 0。40 日看三家下轨外平均仍为正（摩根 {fmtPct(devJ.horizons[3].below.avgF)}、高盛 {fmtPct(devG.horizons[3].below.avgF)}、合计{" "}
                {fmtPct(devC.horizons[3].below.avgF)}）、胜率 {devJ.horizons[3].below.winRate}% / {devG.horizons[3].below.winRate}% / {devC.horizons[3].below.winRate}%，但 |f40| 与 ER 并不比轨内高。
              </p>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[11px] font-semibold">为什么：净空偏离是「追着价格走」的结果</div>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                上轨外时过去 20 日平均涨跌：摩根 {fmtPct(devJ.zones.above.avgPast20)}、高盛 {fmtPct(devG.zones.above.avgPast20)}、合计 {fmtPct(devC.zones.above.avgPast20)}（过去 20 日跌了 / 涨不动，净空才被推到区间上沿）；下轨外时过去 20 日平均{" "}
                {fmtPct(devJ.zones.below.avgPast20)} / {fmtPct(devG.zones.below.avgPast20)} / {fmtPct(devC.zones.below.avgPast20)}（涨完净空回落、净多回升到下轨外）。净空是同步 / 滞后变量：等它偏离到 ±2σ
                轨道外，价格那一段往往已经走完。不重叠 20 日子样本里结果基本五五开：极端 |z|≥{deviation.k} 组未来 20 日 |f20| 高于常态组的次数 摩根 {devJ.offsets.ext.absHigher}/{devJ.offsets.ext.usable}、高盛{" "}
                {devG.offsets.ext.absHigher}/{devG.offsets.ext.usable}、合计 {devC.offsets.ext.absHigher}/{devC.offsets.ext.usable}；ER 高于常态组 {devJ.offsets.ext.erHigher}/{devJ.offsets.ext.usable}、{devG.offsets.ext.erHigher}/{devG.offsets.ext.usable}、{" "}
                {devC.offsets.ext.erHigher}/{devC.offsets.ext.usable}——没有稳定优势。
              </p>
            </div>
            <div className="rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
              <div className="text-[11px] font-semibold">当前轨道读数（{devJ.latest.date}）</div>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                摩根净空 {fmtInt(devJ.latest.net)} 手（负 = 净多），中轨 {fmtInt(devJ.latest.mid)} / 上轨 {fmtInt(devJ.latest.upper)} / 下轨 {fmtInt(devJ.latest.lower)}，z {fz(devJ.latest.z)}——{zoneText(devJ.latest.zone)}，靠下轨一侧（净空偏低 / 净多偏高）。
                高盛净空 {fmtInt(devG.latest.net)} 手（负 = 净多），中轨 {fmtInt(devG.latest.mid)} / 上轨 {fmtInt(devG.latest.upper)} / 下轨 {fmtInt(devG.latest.lower)}，z {fz(devG.latest.z)}——{zoneText(devG.latest.zone)}，紧贴上轨（净空相对自身一年区间偏高、净多在收缩）。合计净空{" "}
                {fmtInt(devC.latest.net)} 手，z {fz(devC.latest.z)}（{zoneText(devC.latest.zone)}）。
              </p>
            </div>
          </div>

          <div className="mt-4">
            <div className="text-xs font-semibold mb-1">净空单（空单 − 多单）与 {deviation.window} 日均值 ± {deviation.k}σ 轨道（左轴净空 万手；右轴主力收盘价 元/吨；阴影 = 轨内常态区；红色点线 = 上轨 +2σ，绿色点线 = 下轨 −2σ）</div>
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-medium mb-1">
                  <span style={{ color: SOY_JPM }}>摩根大通</span> · 净空单与 20 日轨道
                </div>
                <div className="h-[340px]">
                  <EChart option={devBandOption.jpm} height={"100%"} />
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium mb-1">
                  <span style={{ color: SOY_GS }}>高盛（原乾坤期货）</span> · 净空单与 20 日轨道
                </div>
                <div className="h-[340px]">
                  <EChart option={devBandOption.gs} height={"100%"} />
                </div>
              </div>
            </div>
            <div className="text-[10px] text-[var(--muted)] mt-1">
              横轴为交易日，可拖底部滑块或滚轮缩放；悬停看当日净空、中轨、上下轨、z 与主力收盘价。单位：左轴万手、右轴元/吨。
            </div>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <div className="text-xs font-semibold mb-1">按 |z| 分档：未来 20 日平均绝对涨跌 |f20|</div>
              <div className="h-[300px]">
                <EChart option={devTierOption.abs} height={"100%"} />
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold mb-1">按 |z| 分档：未来 20 日趋势效率 ER（越高越单边）</div>
              <div className="h-[300px]">
                <EChart option={devTierOption.er} height={"100%"} />
              </div>
            </div>
          </div>
          <div className="text-[10px] text-[var(--muted)] mt-1">
            虚线为全样本基线（|f20| {f2(devBase.absF20)}%、ER {f3(devBase.er20)}）；三根柱为摩根 / 高盛 / 两家合计净空各自的 |z| 分档。
          </div>

          {/* 分档明细表 */}
          <div className="mt-4">
            <div className="text-xs font-semibold mb-1.5">分档明细：单元格 = 未来 20 日平均绝对涨跌 |f20|% / 趋势效率 ER（n 为交易日数）</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <Th>主体（{deviation.window} 日轨）</Th>
                    <Th right>常态 |z|&lt;0.5</Th>
                    <Th right>0.5–1σ</Th>
                    <Th right>1–1.5σ</Th>
                    <Th right>1.5–2σ</Th>
                    <Th right>极端 ≥2σ</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {devAll.map((m) => (
                    <tr key={m.key}>
                      <Td className="font-medium">
                        <span style={{ color: m.key === "jpm" ? SOY_JPM : m.key === "gs" ? SOY_GS : "var(--foreground)" }}>{m.name}净空</span>
                      </Td>
                      {m.tiers.map((tier, i) => (
                        <Td right key={tier.key} className={i === 4 ? "bg-[var(--card-hover)] font-semibold" : ""}>
                          {f2(tier.absF20)}% <span className="text-[var(--muted)] font-normal">/ {f3(tier.er20)}</span>
                          <div className="text-[9px] text-[var(--muted)] font-normal">n={tier.n}</div>
                        </Td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="text-[10px] text-[var(--muted)] mt-1.5 leading-relaxed">
              读法：同一行从左到右是 |z| 从常态到极端；若「偏离度越高 → 越容易走出趋势」，最右列的 ER 应明显高于最左列。实际上三家最右列 ER（{f3(devJ.tiers[4].er20)} / {f3(devG.tiers[4].er20)} / {f3(devC.tiers[4].er20)}）只比常态列（{f3(devJ.tiers[0].er20)} /{" "}
              {f3(devG.tiers[0].er20)} / {f3(devC.tiers[0].er20)}）高约 0.01，最高 ER 反而落在 0.5–1.5σ 的中间档（摩根 {f3(devJ.tiers[1].er20)}、高盛 {f3(devG.tiers[2].er20)}、合计 {f3(devC.tiers[1].er20)}）——偏离度与未来趋势没有单调递增关系。
            </div>
          </div>

          {/* 分区方向表 */}
          <div className="mt-4">
            <div className="text-xs font-semibold mb-1.5">轨道分区方向：上轨外（净空拥挤）vs 轨内 vs 下轨外（净空极低）</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <Th>主体</Th>
                    <Th right>上轨外 z≥+{deviation.k}</Th>
                    <Th right>轨内 −{deviation.k}&lt;z&lt;+{deviation.k}</Th>
                    <Th right>下轨外 z≤−{deviation.k}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {devAll.map((m) => (
                    <tr key={m.key}>
                      <Td className="font-medium">
                        <span style={{ color: m.key === "jpm" ? SOY_JPM : m.key === "gs" ? SOY_GS : "var(--foreground)" }}>{m.name}净空</span>
                      </Td>
                      {(["above", "inside", "below"] as const).map((zk) => {
                        const z = m.zones[zk];
                        return (
                          <Td right key={zk} className={zk === "above" ? "bg-[var(--card-hover)]" : ""}>
                            <span className={numTone(z.avgF20)}>{fmtPct(z.avgF20)}</span>
                            <span className="text-[var(--muted)]"> · 胜率 {z.winRate ?? "—"}% · n={z.n}</span>
                            <div className="text-[10px] text-[var(--muted)]">
                              |f20| {f2(z.absF20)}% · ER {f3(z.er20)} · 过去20日 {fmtPct(z.avgPast20)}
                            </div>
                          </Td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="text-[10px] text-[var(--muted)] mt-1.5 leading-relaxed">
              方向：下轨外之后三家未来 20 日平均涨跌全为正（{fmtPct(devJ.zones.below.avgF20)} / {fmtPct(devG.zones.below.avgF20)} / {fmtPct(devC.zones.below.avgF20)}）、胜率 {devJ.zones.below.winRate}% /{" "}
              {devG.zones.below.winRate}% / {devC.zones.below.winRate}%，|f20|（{f2(devJ.zones.below.absF20)}% / {f2(devG.zones.below.absF20)}% / {f2(devC.zones.below.absF20)}%）与 ER（{f3(devJ.zones.below.er20)} / {f3(devG.zones.below.er20)} /{" "}
              {f3(devC.zones.below.er20)}）都高于轨内（{f3(devJ.zones.inside.er20)} / {f3(devG.zones.inside.er20)} / {f3(devC.zones.inside.er20)}）——是「净多回升 + 波动放大」下的偏多修复，幅度不构成单边趋势。上轨外平均收益{" "}
              {fmtPct(devJ.zones.above.avgF20)} / {fmtPct(devG.zones.above.avgF20)} / {fmtPct(devC.zones.above.avgF20)}（一负两正）、胜率 {devJ.zones.above.winRate}% / {devG.zones.above.winRate}% /{" "}
              {devC.zones.above.winRate}%、ER 全部低于轨内——净空拥挤之后波动收敛、方向不一致。
            </div>
          </div>

          {/* 稳健性自助法表 */}
          <div className="mt-4">
            <div className="text-xs font-semibold mb-1.5">稳健性：轨道外 vs 常态 |z|&lt;0.5，未来 20 日差值与 20 日块自助法 95% 置信区间</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <Th>主体 / 对比</Th>
                    <Th right>Δ|f20|（95%CI）</Th>
                    <Th right>ΔER（95%CI）</Th>
                    <Th right>不重叠子样本胜出（|f20| / ER）</Th>
                    <Th right>轨道外段数</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {devAll.flatMap((m) =>
                    (["ext", "above", "below"] as const).map((ck, i) => {
                      const cmpLabel = ck === "ext" ? `极端 |z|≥${deviation.k}` : ck === "above" ? `上轨外 z≥+${deviation.k}` : `下轨外 z≤−${deviation.k}`;
                      const bs = m.bootstrap[ck];
                      const off = m.offsets[ck];
                      const ep = ck === "ext" ? m.episodes.extreme2 : ck === "above" ? m.episodes.above2 : m.episodes.below2;
                      const sigAbs = bs.abs.ciLow != null && bs.abs.ciHigh != null && (bs.abs.ciLow > 0 || bs.abs.ciHigh < 0);
                      const sigEr = bs.er.ciLow != null && bs.er.ciHigh != null && (bs.er.ciLow > 0 || bs.er.ciHigh < 0);
                      return (
                        <tr key={`${m.key}-${ck}`} className={i === 0 ? "border-t border-[var(--border)]" : ""}>
                          <Td className="font-medium">
                            {i === 0 ? (
                              <span style={{ color: m.key === "jpm" ? SOY_JPM : m.key === "gs" ? SOY_GS : "var(--foreground)" }}>{m.name}</span>
                            ) : (
                              ""
                            )}
                            <span className="text-[var(--muted)] font-normal"> {cmpLabel}</span>
                          </Td>
                          <Td right className={sigAbs ? "font-semibold text-[var(--foreground)]" : ""}>
                            {fmtSigned(bs.abs.diff, 2)}% <span className="text-[var(--muted)] font-normal">[{f2(bs.abs.ciLow)}, {f2(bs.abs.ciHigh)}]</span>
                          </Td>
                          <Td right className={sigEr ? "font-semibold text-[var(--foreground)]" : ""}>
                            {fmtSigned(bs.er.diff, 3)} <span className="text-[var(--muted)] font-normal">[{f3(bs.er.ciLow)}, {f3(bs.er.ciHigh)}]</span>
                          </Td>
                          <Td right>
                            {off.absHigher}/{off.usable} · {off.erHigher}/{off.usable}
                          </Td>
                          <Td right>
                            {ep.episodes} 段 <span className="text-[var(--muted)]">/ {ep.days} 天</span>
                          </Td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="text-[10px] text-[var(--muted)] mt-1.5 leading-relaxed">
              粗体 = 置信区间不跨 0。Δ = 轨道外 − 常态区（|z|&lt;0.5）；不重叠子样本 = 20 个步长为 20 日的子样本中「轨道外高于常态」的个数（如 5/18 表示 18 个可用子样本里 5 个更高、13 个更低）；轨道外段数按连续满足条件的交易日段去重，提示原始天数因窗口重叠被放大。
            </div>
          </div>

          {/* 多窗口稳健性 */}
          <div className="mt-4">
            <div className="text-xs font-semibold mb-1.5">多窗口稳健性：{deviation.windows.join(" / ")} 日均值 ± {deviation.k}σ 轨道（单元格 = |f20|% / ER · 平均涨跌 · 胜率）</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <Th>窗口</Th>
                    <Th>主体</Th>
                    <Th right>上轨外 z≥+{deviation.k}</Th>
                    <Th right>下轨外 z≤−{deviation.k}</Th>
                    <Th right>常态 |z|&lt;0.5</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {deviation.robustness.flatMap((r, ri) =>
                    (["jpm", "gs", "comb"] as const).map((mk, mi) => {
                      const x = r[mk];
                      const fmtCell = (s: SoyBandStat) =>
                        s.n === 0 ? (
                          <span className="text-[var(--muted)]">—（n=0）</span>
                        ) : (
                          <>
                            {f2(s.absF20)}% <span className="text-[var(--muted)]">/ {f3(s.er20)}</span>
                            <div className="text-[9px] text-[var(--muted)]">
                              n={s.n} · 平均 {fmtPct(s.avgF20)} · 胜率 {s.winRate}%
                            </div>
                          </>
                        );
                      return (
                        <tr key={`${r.window}-${mk}`} className={mi === 0 && ri > 0 ? "border-t border-[var(--border)]" : ""}>
                          <Td className="font-medium">{mi === 0 ? `${r.window} 日` : ""}</Td>
                          <Td>
                            <span style={{ color: mk === "jpm" ? SOY_JPM : mk === "gs" ? SOY_GS : "var(--foreground)" }}>{deviation.members[mk].name}</span>
                          </Td>
                          <Td right className={r.window === deviation.window ? "bg-[var(--card-hover)]" : ""}>
                            {fmtCell(x.above)}
                          </Td>
                          <Td right className={r.window === deviation.window ? "bg-[var(--card-hover)]" : ""}>
                            {fmtCell(x.below)}
                          </Td>
                          <Td right>{fmtCell(x.calm)}</Td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="text-[10px] text-[var(--muted)] mt-1.5 leading-relaxed">
              主口径（{deviation.window} 日）底色高亮。逐行对照同窗口常态列：20 日窗口上轨外 ER 三家均略低（{f3(deviation.robustness[0].jpm.above.er20)} / {f3(deviation.robustness[0].gs.above.er20)} /{" "}
              {f3(deviation.robustness[0].comb.above.er20)} vs 常态 {f3(deviation.robustness[0].jpm.calm.er20)} / {f3(deviation.robustness[0].gs.calm.er20)} / {f3(deviation.robustness[0].comb.calm.er20)}），60 日高盛略高、两家略低，
              但 120 / 250 日窗口上轨外 ER 三家全部明显更高（{f3(deviation.robustness[2].jpm.above.er20)}~{f3(deviation.robustness[3].comb.above.er20)} vs 常态 {f3(deviation.robustness[3].gs.calm.er20)}~{f3(deviation.robustness[3].jpm.calm.er20)}）——方向随窗口翻转，不能得出「净空突破上轨 → 走出趋势」的稳定结论。
              下轨外平均收益在 20 / 60 日窗口多为正（20 日三家 {fmtPct(deviation.robustness[0].jpm.below.avgF20)} ~ {fmtPct(deviation.robustness[0].comb.below.avgF20)}），120 / 250 日转弱甚至转负（250 日摩根 {fmtPct(deviation.robustness.find((r) => r.window === 250)?.jpm.below.avgF20)}、高盛{" "}
              {fmtPct(deviation.robustness.find((r) => r.window === 250)?.gs.below.avgF20)}、合计 {fmtPct(deviation.robustness.find((r) => r.window === 250)?.comb.below.avgF20)}），说明同样只是短窗效应。
            </div>
          </div>

          {/* 当前轨道读数 */}
          <div className="rounded-lg p-4 mt-4" style={{ background: "var(--card)", borderLeft: `3px solid ${SOY_JPM}` }}>
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Info className="w-4 h-4" style={{ color: SOY_JPM }} />
              当前轨道读数（{devJ.latest.date}，{deviation.window} 日均值 ± {deviation.k}σ）
            </div>
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-[11px]">
                <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <Th>主体</Th>
                    <Th right>净空单（手）</Th>
                    <Th right>中轨（均值）</Th>
                    <Th right>上轨 +{deviation.k}σ</Th>
                    <Th right>下轨 −{deviation.k}σ</Th>
                    <Th right>偏离度 z</Th>
                    <Th right>所处区域</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {devAll.map((m) => (
                    <tr key={m.key}>
                      <Td className="font-semibold">
                        <span style={{ color: m.key === "jpm" ? SOY_JPM : m.key === "gs" ? SOY_GS : "var(--foreground)" }}>{m.name}</span>
                      </Td>
                      <Td right>{fmtInt(m.latest.net)}</Td>
                      <Td right>{fmtInt(m.latest.mid)}</Td>
                      <Td right>{fmtInt(m.latest.upper)}</Td>
                      <Td right>{fmtInt(m.latest.lower)}</Td>
                      <Td right className={m.latest.zone !== "inside" ? "font-semibold" : ""}>
                        {fz(m.latest.z)}
                      </Td>
                      <Td right>{zoneText(m.latest.zone)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-[var(--muted)] mt-2.5 leading-relaxed">
              读数怎么看：摩根净空 {fmtInt(devJ.latest.net)} 手（负 = 净多），中轨 {fmtInt(devJ.latest.mid)}、上轨 {fmtInt(devJ.latest.upper)}、下轨 {fmtInt(devJ.latest.lower)}，z {fz(devJ.latest.z)}——{zoneText(devJ.latest.zone)}、靠下轨一侧；历史上摩根上轨外之后 20 日平均{" "}
              {fmtPct(devJ.zones.above.avgF20)}、胜率 {devJ.zones.above.winRate}%、ER {f3(devJ.zones.above.er20)}（轨内 {f3(devJ.zones.inside.er20)}），下轨外之后平均 {fmtPct(devJ.zones.below.avgF20)}、胜率 {devJ.zones.below.winRate}%。高盛净空{" "}
              {fmtInt(devG.latest.net)} 手，中轨 {fmtInt(devG.latest.mid)}、上轨 {fmtInt(devG.latest.upper)}、下轨 {fmtInt(devG.latest.lower)}，z {fz(devG.latest.z)}——{zoneText(devG.latest.zone)}、紧贴上轨（净多在收缩）；历史上高盛上轨外之后 20 日平均{" "}
              {fmtPct(devG.zones.above.avgF20)}、胜率 {devG.zones.above.winRate}%，下轨外之后平均 {fmtPct(devG.zones.below.avgF20)}、胜率 {devG.zones.below.winRate}%。两家合计净空 {fmtInt(devC.latest.net)} 手，z {fz(devC.latest.z)}（
              {zoneText(devC.latest.zone)}）。两家当前都在轨内，均未触发 ±2σ 的极端读数。
            </p>
          </div>

          <div className="text-[10px] text-[var(--muted)] mt-3 leading-relaxed">
            统计口径：中轨 = 过去 {deviation.window} 个席位交易日净空单的简单均值；σ = 同期总体标准差（除以 N，布林带惯例）；上轨 = 中轨 + {deviation.k}σ、下轨 = 中轨 − {deviation.k}σ；窗口内至少{" "}
            {Math.ceil(deviation.window * 0.8)} 个有效值才计算（早期不足则留空）。偏离度 z =（净空单 − 中轨）/ σ；z ≥ +{deviation.k} 记上轨外、z ≤ −{deviation.k} 记下轨外、其余为轨内，常态区按 |z|&lt;0.5
            单列。净空单取各席位在 01 / 05 / 09 合约上（空单 − 多单）的逐日合计（手，正 = 净空、负 = 净多），两家合计 = 摩根 + 高盛；因为两家也做多，已扣掉多单，<b>不是单边空仓数量</b>。未来 20 日涨跌 f20 按主力连续日线（同一合约对前一交易日）对数收益累乘，|f20| = |f20|%；
            趋势效率 ER = |未来 20 日对数收益之和| / 未来 20 日各日绝对对数收益之和（0–1，越高越单边）。块自助法按 {deviation.blockLen} 日块重抽 {deviation.bootstrapB} 次（固定种子），置信区间取 2.5%–97.5% 分位；多窗口稳健性用同一套净空单序列，只把均值 /
            标准差窗口换成 {deviation.windows.join(" / ")} 日。窗口重叠使相邻交易日样本高度相关，读数时看方向一致性与不重叠子样本胜出比例，不当独立显著性检验。
          </div>
        </Card>

        {/* ================= PART 06 拥挤度与结构 ================= */}
        <Card
          id="crowding"
          tag="PART 06"
          title="净空水位、占比与合约分布：净多收缩，但高水位不是看跌信号"
          desc={
            <>
              净空「水位」= 该席位净空规模在过去 250 个有效交易日中的分位，越高 = 净空相对自身一年区间越偏高（对当前净多的外资而言 = 净多收缩得越明显）。最新读数：摩根 {jpm.netShortWan} 万手（净多；{jpm.lvlPct ?? "—"}% 分位、全样本{" "}
              {jpm.lvlPctFull}% 分位；五年净空峰值 {summary.members.jpm.peakNetShortWan} 万手 · {summary.members.jpm.peakNetShortDate}）、高盛 {gs.netShortWan} 万手（净多；{gs.lvlPct ?? "—"}% 分位、全样本 {gs.lvlPctFull}% 分位；峰值{" "}
              {summary.members.gs.peakNetShortWan} 万手 · {summary.members.gs.peakNetShortDate}）。两家合计净空 {both.latestNetShortWan} 万手（历史峰值 +{both.peakNetShortWan} 万手 · {both.peakNetShortDate}），占前 20 空单 {both.latestShareShortPct}%。
            </>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-semibold mb-1">净空水位 ≥80% 之后，未来 20 日涨跌（%）</div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                    <tr>
                      <Th>席位</Th>
                      <Th right>高水位（≥80%）</Th>
                      <Th right>低水位（&lt;30%）</Th>
                      <Th right>全样本基线</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {[
                      { name: "摩根大通", z: zonesJ, color: SOY_JPM },
                      { name: "高盛", z: zonesG, color: SOY_GS },
                      { name: "中粮（对照）", z: levelZones.cofco, color: SOY_COFCO },
                    ].map(({ name, z, color }) => (
                      <tr key={name}>
                        <Td className="font-semibold" >
                          <span style={{ color }}>{name}</span>
                        </Td>
                        <Td right>
                          <span className={numTone(z.high.avgFuture20)}>{fmtPct(z.high.avgFuture20)}</span>
                          <span className="text-[var(--muted)]"> · {z.high.winRate}% · {z.high.days}天</span>
                        </Td>
                        <Td right>
                          <span className={numTone(z.low.avgFuture20)}>{fmtPct(z.low.avgFuture20)}</span>
                          <span className="text-[var(--muted)]"> · {z.low.winRate}% · {z.low.days}天</span>
                        </Td>
                        <Td right>
                          {fmtPct(z.baseline.avgFuture20)}
                          <span className="text-[var(--muted)]"> · {z.baseline.winRate}% · {z.baseline.days}天</span>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-[var(--muted)] mt-2 leading-relaxed">
                高水位（净空分位 ≥80%）之后未来 20 日：摩根平均 {fmtPct(zonesJ.high.avgFuture20)}、胜率 {zonesJ.high.winRate}%（基线 {fmtPct(zonesBase.avgFuture20)}、{zonesBase.winRate}%），反而偏强；高盛 {fmtPct(zonesG.high.avgFuture20)}、胜率{" "}
                {zonesG.high.winRate}%，与基线接近；低水位之后两家平均 {fmtPct(zonesJ.low.avgFuture20)} / {fmtPct(zonesG.low.avgFuture20)}、胜率 {zonesJ.low.winRate}% / {zonesG.low.winRate}%，略偏弱。
                水位只说明「外资净空相对自身区间高不高」，不能当反转或看跌信号。
              </p>
            </div>
            <div>
              <div className="text-xs font-semibold mb-1">空单占前 20 空单比重（近 250 个交易日）</div>
              <div className="h-[250px]">
                <EChart option={shareOption} height={"100%"} />
              </div>
              <p className="text-[11px] text-[var(--muted)] mt-2 leading-relaxed">
                最新占比：摩根 {jpm.shareShortPct}%、高盛 {gs.shareShortPct}%，合计 {both.latestShareShortPct}%；近 250 个交易日两家合计占比峰值{" "}
                {sharePeak250.v.toFixed(1)}%（{sharePeak250.date}）。
              </p>
            </div>
          </div>

          <div className="mt-4">
            <div className="text-xs font-semibold mb-1.5">最新交易日（{current.date}）分合约明细</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                  <tr>
                    <Th>合约</Th>
                    <Th right>摩根 多 / 空</Th>
                    <Th right>高盛 多 / 空</Th>
                    <Th right>中粮 多 / 空</Th>
                    <Th right>前 20 多单</Th>
                    <Th right>前 20 空单</Th>
                    <Th right>摩根占前 20 空单</Th>
                    <Th right>高盛占前 20 空单</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {latestContracts.map((c) => (
                    <tr key={c.contract}>
                      <Td className="font-semibold">{c.contract}</Td>
                      <Td right>{fmtInt(c.jpm_long)} / {fmtInt(c.jpm_short)}</Td>
                      <Td right>{fmtInt(c.gs_long)} / {fmtInt(c.gs_short)}</Td>
                      <Td right>{fmtInt(c.cofco_long)} / {fmtInt(c.cofco_short)}</Td>
                      <Td right>{fmtInt(c.top20_long)}</Td>
                      <Td right>{fmtInt(c.top20_short)}</Td>
                      <Td right className="font-semibold">{c.jpm_short_share_pct ?? "—"}%</Td>
                      <Td right className="font-semibold">{c.gs_short_share_pct ?? "—"}%</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {latestMain && (
              <p className="text-[11px] text-[var(--muted)] mt-2 leading-relaxed">
                高盛空单全部在 {latestMain.contract}（{fmtInt(latestMain.gs_short)} 手，占该合约前 20 空单 {latestMain.gs_short_share_pct}%）；摩根 {latestMain.contract} 空单 {fmtInt(latestMain.jpm_short)} 手（{latestMain.jpm_short_share_pct}%）
                {latestContracts
                  .filter((c) => c.contract !== latestMain.contract && ((c.jpm_short ?? 0) > 0 || (c.gs_short ?? 0) > 0))
                  .map((c) => `，${c.contract} 另有摩根 ${fmtInt(c.jpm_short)} 手（${c.jpm_short_share_pct ?? "—"}%）/ 高盛 ${fmtInt(c.gs_short)} 手（${c.gs_short_share_pct ?? "—"}%）`)
                  .join("")}
                。
                中粮在 {latestMain.contract} 同时持有 {fmtInt(latestMain.cofco_long)} 手多单与 {fmtInt(latestMain.cofco_short)} 手空单，净空 {fmtInt((latestMain.cofco_short ?? 0) - (latestMain.cofco_long ?? 0))} 手，是绝对的空头主力，与两家外资的净多方向相反。
              </p>
            )}
          </div>
        </Card>

        {/* ================= PART 07 水分 ================= */}
        <Card id="caveats" tag="PART 07" title="五个必须扣掉的水分" desc="结论要站得住，先把样本和口径的局限摊开。">
          <div className="space-y-3">
            {[
              {
                icon: Building2,
                title: "① 席位名里的「（代客）」：不等于外资自营观点",
                body: "新浪与大商所披露的是期货公司会员名下的持仓汇总，含代客与自营，客户结构不可见。摩根大通、高盛席位的头寸可能是其产业/基金客户的套保或投机盘，不能直接等同于「高盛研究看空」。",
              },
              {
                icon: Eye,
                title: "② 只看得见前 20 名：掉出榜按 0 计",
                body: "每日只披露前 20 名会员。某席位某合约不在榜上时本报告按 0 计入，实际持仓被低估；「不在榜」不等于「平仓」。反过来，单日大额进出榜也会造成净空跳变。",
              },
              {
                icon: Layers,
                title: "③ 只覆盖 01 / 05 / 09 三个交割月",
                body: `样本只抓 Y 的 01/05/09 合约，最新一日占豆油全合约持仓 ${sample.oiCoverageLatestPct}%（样本均值 ${sample.oiCoverageAvgPct}%）、成交量约 ${sample.volCoverageLatestPct}%；其他月份与套利头寸未计入，因此「净空」是主力三合约口径而非全品种口径。`,
              },
              {
                icon: AlertTriangle,
                title: "④ 数据缺口、改名与参照席位",
                body: `新浪席位页个别交易日（或个别合约）返回空表或不在前 20 名，本报告按缺失剔除、不用 0 填充：样本内共 ${sample.contractDays.toLocaleString()} 个合约-交易日、${sample.tradingDays} 个有效交易日（区间全部交易日约 ${sample.tradingDays} 天，全部在样本内）。名称合并：摩根大通期货 → 摩根大通（约 2024-06 起）；乾坤期货 → 高盛期货（2026-04-15 起）；高盛 2023-03 才首次进入豆油前 20，此前按无持仓处理。瑞银期货持仓零星，仅作参照、不纳入结论。`,
              },
              {
                icon: Scale,
                title: "⑤ 相关不是因果，滚动窗口重叠",
                body: `「涨 → 减空」可以解释为外资追涨杀跌，也可以解释为外资看见涨才调仓（反向因果），本报告只能说明两者同步。20 日变化与未来 20 日收益用的是重叠窗口，相关系数的标准误被低估；所有数字均为描述统计，不构成交易信号或投资建议。`,
              },
            ].map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex items-start gap-2.5 rounded-lg p-3" style={{ background: "var(--card-hover)" }}>
                <Icon className="w-4 h-4 shrink-0 mt-0.5" style={{ color: SOY_JPM }} />
                <div>
                  <div className="text-xs font-bold">{title}</div>
                  <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* ================= PART 08 方法 ================= */}
        <Card id="method" title="口径、怎么用与自动更新" desc="把它当成「外资情绪 / 拥挤度温度计」，而不是交易信号。">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] leading-relaxed">
            <div>
              <div className="text-xs font-bold mb-1.5 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-[var(--primary)]" /> 统计口径
              </div>
              <ul className="space-y-1.5 text-[var(--muted)] list-disc pl-4">
                <li>数据源：新浪财经同步的大商所前 20 名会员持仓页 + 新浪期货日线（Y 全部月份用于识别主力）。</li>
                <li>样本：{sample.start} 至 {sample.end}，{sample.contracts} 个 01/05/09 合约、{sample.contractDays.toLocaleString()} 个有效合约-交易日、{sample.tradingDays} 个有效交易日。</li>
                <li>净空 = 空单 − 多单（正 = 净空）；每个交易日把各 01/05/09 合约上的多 / 空单加总。</li>
                <li>主力连续价：当日成交量最大合约的收盘价；日收益用同一合约前一交易日收盘价（避免换月跳空）。</li>
                <li>p20 / f20：过去 / 未来 20 个交易日主力日收益的累乘；d1 / d5 / d20：净空的 1 / 5 / 20 日差分。</li>
                <li>五分组：按 d20 五等分；水位 lvl：净空在过去 250 个有效交易日（至少 60 日）中的分位。</li>
                <li>
                  净空单偏离度：净空（空单 − 多单，已扣多单）逐日合计（手），中轨 = 过去 {deviation.window} 个席位交易日均值，上下轨 = 中轨 ± {deviation.k}σ（同期总体标准差），z =（净空 − 中轨）/ σ；z ≥ +2 上轨外（净空拥挤）、z ≤ −2 下轨外（净空极低 / 转净多）、其余轨内，|z|&lt;0.5 为常态区；另用 {deviation.windows.join(" / ")} 日窗口做稳健性对照。
                </li>
              </ul>
            </div>
            <div>
              <div className="text-xs font-bold mb-1.5 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[var(--primary)]" /> 怎么用 & 自动更新
              </div>
              <ul className="space-y-1.5 text-[var(--muted)] list-disc pl-4">
                <li>
                  <b className="text-[var(--foreground)]">当情绪 / 拥挤度看</b>：净空水位 + 占前 20 空单比重 + 净空单偏离度轨道。净空突破中轨 +2σ 只说明净空相对自身一年区间拥挤（净多在收缩），历史统计没有稳定的趋势起点：20 日略偏震荡、120 / 250 日反而更单边，方向随窗口翻转；不构成反转或趋势启动信号。
                </li>
                <li>
                  <b className="text-[var(--foreground)]">当同步确认看</b>：若价格上涨而外资减空（净空下降），说明这波上涨有外资空头回补 / 多头参与；若价格下跌而外资加空（如当前高盛近 5 日），说明外资在追跌；若价格下跌而外资反而减空（如当前摩根近 5 日），说明外资净多在收缩、多空分歧加大。
                </li>
                <li>
                  <b className="text-[var(--foreground)]">不要单用</b>：方向仍由产地供应、库存、基差、豆棕价差与出口需求决定；外资持仓是结果与情绪，不是原因。
                </li>
                <li>
                  自动更新：<code className="text-[var(--foreground)]">.github/workflows/soybean-oil-foreign-seat-research-update.yml</code> 于交易日 16:55（北京时间）抓取并提交，随后 19:00 重建数据库。
                </li>
                <li>
                  本地复算：<code className="text-[var(--foreground)]">node scripts/update-soybean-oil-foreign-seat-research.mjs --no-fetch</code>；原始数据在{" "}
                  <code className="text-[var(--foreground)]">src/data/soybean-oil-seat/</code>。
                </li>
                <li>
                  同时写入研究数据库表：<code className="text-[var(--foreground)]">soy_seat_daily / soy_seat_corr / soy_seat_short_corr / soy_seat_groups / soy_seat_yearly / soy_seat_zones / soy_seat_current / soy_seat_contracts / soy_seat_rolling / soy_seat_summary / soy_seat_short_band / soy_seat_short_band_zones / soy_seat_short_band_tests / soy_seat_short_band_daily / soy_seat_short_band_windows</code>。
                </li>
              </ul>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[var(--border)] flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-[var(--muted)]">
            <span>数据截至 {data.fetch_date}</span>
            <span>复算时间 {data.updated_at}</span>
            <span className="inline-flex items-center gap-1"><ArrowUpRight className="w-3 h-3 text-[#C0392B]" /> 红 = 净空增加 / 上涨</span>
            <span className="inline-flex items-center gap-1"><ArrowDownRight className="w-3 h-3 text-[#2E8B57]" /> 绿 = 净空减少 / 下跌</span>
            <span className="inline-flex items-center gap-1"><ShieldAlert className="w-3 h-3" /> 仅供研究，不构成投资建议</span>
          </div>
        </Card>
      </div>
    </div>
  );
}
