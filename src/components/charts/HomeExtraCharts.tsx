"use client";

import React, { useMemo } from "react";
import ReactECharts from "echarts-for-react";
import { MarginPoint, useThemeColors } from "@/components/charts/HomeCharts";

const SOY = "#A32D2D";
const PALM = "#185FA5";
const MEAL = "#BA7517";

const shortDate = (d: string) => (d.length >= 10 ? d.slice(5) : d);

function baseOption(t: ReturnType<typeof useThemeColors>) {
  return {
    backgroundColor: "transparent",
    textStyle: { color: t.fg, fontFamily: "inherit" },
    legend: { top: 0, textStyle: { color: t.muted, fontSize: 11 } },
    grid: { left: 54, right: 18, top: 34, bottom: 30 },
  };
}

function unionDates(lists: string[][]): string[] {
  return [...new Set(lists.flat())].sort();
}

/* ---------------- 1. 期限结构（豆油 / 棕榈油活跃月份） ---------------- */
export interface TermPoint {
  sym: string;
  price: number;
  chgPct: number | null;
  oi: number | null;
  volume: number;
}

export function TermStructureChart({ ys, ps }: { ys: TermPoint[]; ps: TermPoint[] }) {
  const t = useThemeColors();
  const option = useMemo(() => {
    const monthOf = (sym: string) => sym.slice(1); // Y2701 -> 2701
    const months = [...new Set([...ys, ...ps].map((x) => monthOf(x.sym)))].sort();
    const mY = new Map(ys.map((x) => [monthOf(x.sym), x]));
    const mP = new Map(ps.map((x) => [monthOf(x.sym), x]));
    const ser = (name: string, m: Map<string, TermPoint>, color: string) => ({
      name,
      type: "line" as const,
      data: months.map((mo) => {
        const p = m.get(mo);
        return p ? { value: p.price, sym: p.sym, chgPct: p.chgPct } : null;
      }),
      connectNulls: true,
      symbol: "circle" as const,
      symbolSize: 6,
      lineStyle: { width: 2, color },
      itemStyle: { color },
      label: {
        show: true,
        position: "top" as const,
        color,
        fontSize: 9,
        formatter: (p: { value: number }) => (p.value == null ? "" : String(Math.round(p.value))),
      },
      labelLayout: { hideOverlap: true },
    });
    return {
      ...baseOption(t),
      tooltip: {
        trigger: "axis",
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        formatter: (ps0: { seriesName: string; data: { value?: number; chgPct?: number | null } }[]) => {
          const rows = ps0.filter((x) => x?.data?.value != null);
          if (!rows.length) return "";
          return rows
            .map(
              (x) =>
                `${x.seriesName} <b>${x.data.value}</b> 元/吨${
                  x.data.chgPct != null ? `（${x.data.chgPct > 0 ? "+" : ""}${x.data.chgPct.toFixed(2)}%）` : ""
                }`
            )
            .join("<br/>");
        },
      },
      legend: { ...baseOption(t).legend, data: ["豆油", "棕榈油"] },
      grid: { left: 52, right: 22, top: 34, bottom: 26 },
      xAxis: {
        type: "category",
        data: months,
        axisLabel: { color: t.muted, fontSize: 10 },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        scale: true,
        name: "元/吨",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [ser("豆油", mY, SOY), ser("棕榈油", mP, PALM)],
    };
  }, [ys, ps, t]);
  return <ReactECharts option={option} style={{ height: 270, width: "100%" }} notMerge opts={{ renderer: "svg" }} />;
}

/* ---------------- 2. 现货基差走势（豆油 / 豆粕） ---------------- */
export function BasisChart({ data }: { data: MarginPoint[] }) {
  const t = useThemeColors();
  const option = useMemo(() => {
    const dates = data.map((d) => d.date);
    const line = (name: string, key: "soybeanOilBasis" | "soybeanMealBasis", color: string) => ({
      name,
      type: "line" as const,
      data: data.map((d) => d[key] ?? null),
      showSymbol: false,
      smooth: 0.15,
      connectNulls: true,
      lineStyle: { width: 2, color },
      itemStyle: { color },
    });
    return {
      ...baseOption(t),
      tooltip: { trigger: "axis", backgroundColor: t.card, borderColor: t.border, textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number | null) => (v == null ? "-" : `${Number(v).toFixed(0)} 元/吨`) },
      legend: { ...baseOption(t).legend, data: ["豆油基差", "豆粕基差"] },
      grid: { left: 52, right: 16, top: 34, bottom: 26 },
      xAxis: {
        type: "category",
        data: dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.max(1, Math.floor(dates.length / 6)), formatter: shortDate },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        name: "元/吨",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [
        {
          ...line("豆油基差", "soybeanOilBasis", SOY),
          markLine: {
            silent: true,
            symbol: "none",
            label: { show: false },
            lineStyle: { color: t.muted, type: "dashed", width: 1, opacity: 0.7 },
            data: [{ yAxis: 0 }],
          },
        },
        line("豆粕基差", "soybeanMealBasis", MEAL),
      ],
    };
  }, [data, t]);
  return <ReactECharts option={option} style={{ height: 270, width: "100%" }} notMerge opts={{ renderer: "svg" }} />;
}

/* ---------------- 3. 豆棕价差 + 油粕比（双轴） ---------------- */
export interface SpreadsData {
  dates: string[];
  Y: (number | null)[];
  P: (number | null)[];
  M: (number | null)[];
  yp: (number | null)[];
  ym: (number | null)[];
}

export function SpreadRatioChart({ spreads, margin }: { spreads: SpreadsData | null; margin: MarginPoint[] | null }) {
  const t = useThemeColors();
  const option = useMemo(() => {
    const dates = spreads?.dates ?? [];
    const ypMap = new Map<string, number>();
    dates.forEach((d, i) => {
      const v = spreads?.yp[i];
      if (v != null) ypMap.set(d, v);
    });
    const ratioMap = new Map<string, number>();
    for (const m of margin ?? []) {
      if (m.spotOilMealRatio != null) ratioMap.set(m.date, m.spotOilMealRatio);
    }
    const allDates = unionDates([dates, ...(margin ?? []).map((m) => [m.date])]);
    return {
      ...baseOption(t),
      tooltip: { trigger: "axis", backgroundColor: t.card, borderColor: t.border, textStyle: { color: t.fg, fontSize: 12 } },
      legend: { ...baseOption(t).legend, data: ["豆棕价差（Y2705−P2705）", "油粕比"] },
      grid: { left: 54, right: 46, top: 34, bottom: 26 },
      xAxis: {
        type: "category",
        data: allDates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.max(1, Math.floor(allDates.length / 6)), formatter: shortDate },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: [
        {
          type: "value",
          name: "价差 元/吨",
          nameTextStyle: { color: t.muted, fontSize: 10 },
          axisLabel: { color: t.muted, fontSize: 10 },
          splitLine: { lineStyle: { color: t.split } },
        },
        {
          type: "value",
          name: "油粕比",
          nameTextStyle: { color: t.muted, fontSize: 10 },
          axisLabel: { color: t.muted, fontSize: 10, formatter: (v: number) => v.toFixed(2) },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "豆棕价差（Y2705−P2705）",
          type: "bar",
          yAxisIndex: 0,
          data: allDates.map((d) => (ypMap.has(d) ? ypMap.get(d) : null)),
          itemStyle: {
            color: "#3B8EA5",
            opacity: 0.82,
            borderRadius: [2, 2, 0, 0],
          },
          barMaxWidth: 8,
        },
        {
          name: "油粕比",
          type: "line",
          yAxisIndex: 1,
          data: allDates.map((d) => (ratioMap.has(d) ? ratioMap.get(d) : null)),
          showSymbol: false,
          smooth: 0.15,
          connectNulls: true,
          lineStyle: { width: 2, color: "#B45309" },
          itemStyle: { color: "#B45309" },
        },
      ],
    };
  }, [spreads, margin, t]);
  return <ReactECharts option={option} style={{ height: 270, width: "100%" }} notMerge opts={{ renderer: "svg" }} />;
}

/* ---------------- 4. 大商所注册仓单（豆油 / 棕榈油 / 豆粕） ---------------- */
export interface WarehouseData {
  dates: string[];
  Y: (number | null)[];
  P: (number | null)[];
  M: (number | null)[];
}

export function WarehouseChart({ data }: { data: WarehouseData }) {
  const t = useThemeColors();
  const option = useMemo(() => {
    const dates = data.dates ?? [];
    // 手 → 万吨（1 手 = 10 吨）
    const wan = (arr: (number | null)[] | undefined) =>
      (arr ?? []).map((v) => (v == null ? null : Math.round((v * 10) / 1000) / 10));
    const line = (name: string, vals: (number | null)[], color: string) => ({
      name,
      type: "line" as const,
      data: vals,
      showSymbol: false,
      smooth: 0.15,
      connectNulls: true,
      lineStyle: { width: 2, color },
      itemStyle: { color },
    });
    return {
      ...baseOption(t),
      tooltip: { trigger: "axis", backgroundColor: t.card, borderColor: t.border, textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number | null) => (v == null ? "-" : `${Number(v).toFixed(1)} 万吨`) },
      legend: { ...baseOption(t).legend, data: ["豆油仓单", "棕榈油仓单", "豆粕仓单"] },
      grid: { left: 46, right: 16, top: 34, bottom: 26 },
      xAxis: {
        type: "category",
        data: dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.max(1, Math.floor(dates.length / 6)), formatter: shortDate },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        scale: true,
        name: "万吨",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [
        line("豆油仓单", wan(data.Y), SOY),
        line("棕榈油仓单", wan(data.P), PALM),
        line("豆粕仓单", wan(data.M), MEAL),
      ],
    };
  }, [data, t]);
  return <ReactECharts option={option} style={{ height: 270, width: "100%" }} notMerge opts={{ renderer: "svg" }} />;
}

/* ---------------- 5. 前 20 会员净持仓（主力合约，多−空） ---------------- */
export interface SeatTop20Symbol {
  dates: string[];
  long: number[];
  short: number[];
  net: number[];
}
export type SeatTop20Data = Record<string, SeatTop20Symbol>;

export function SeatTop20Chart({ data }: { data: SeatTop20Data }) {
  const t = useThemeColors();
  const option = useMemo(() => {
    const keys = ["Y2705", "P2705", "M2705"];
    const names: Record<string, string> = { Y2705: "豆油 2705", P2705: "棕榈油 2705", M2705: "豆粕 2705" };
    const colors: Record<string, string> = { Y2705: SOY, P2705: PALM, M2705: MEAL };
    const lists = keys.map((k) => data?.[k]?.dates ?? []);
    const allDates = unionDates(lists).slice(-60);
    const line = (k: string) => {
      const sym = data?.[k];
      const map = new Map<string, number>();
      sym?.dates?.forEach((d, i) => {
        if (sym.net[i] != null) map.set(d, Math.round((sym.net[i] / 10000) * 100) / 100);
      });
      return {
        name: names[k],
        type: "line" as const,
        data: allDates.map((d) => (map.has(d) ? map.get(d) : null)),
        showSymbol: false,
        smooth: 0.15,
        connectNulls: true,
        lineStyle: { width: 2, color: colors[k] },
        itemStyle: { color: colors[k] },
      };
    };
    return {
      ...baseOption(t),
      tooltip: { trigger: "axis", backgroundColor: t.card, borderColor: t.border, textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number | null) => (v == null ? "-" : `${v > 0 ? "+" : ""}${Number(v).toFixed(2)} 万手`) },
      legend: { ...baseOption(t).legend, data: keys.map((k) => names[k]) },
      grid: { left: 52, right: 18, top: 34, bottom: 26 },
      xAxis: {
        type: "category",
        data: allDates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.max(1, Math.floor(allDates.length / 8)), formatter: shortDate },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        name: "万手（多−空）",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: keys.map((k) => ({
        ...line(k),
        markLine:
          k === "Y2705"
            ? {
                silent: true,
                symbol: "none",
                label: { show: false },
                lineStyle: { color: t.muted, type: "dashed" as const, width: 1, opacity: 0.7 },
                data: [{ yAxis: 0 }],
              }
            : undefined,
      })),
    };
  }, [data, t]);
  return <ReactECharts option={option} style={{ height: 290, width: "100%" }} notMerge opts={{ renderer: "svg" }} />;
}
