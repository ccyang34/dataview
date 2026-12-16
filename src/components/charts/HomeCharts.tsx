"use client";

import React, { useEffect, useMemo, useState } from "react";
import ReactECharts from "echarts-for-react";

const UP = "#E24B4A";
const DOWN = "#1D9E75";
const SOY = "#A32D2D";
const PALM = "#185FA5";
const MEAL = "#BA7517";

/** 读取 CSS 变量作为图表颜色（适配深浅主题） */
export function useThemeColors() {
  const [t, setT] = useState({ fg: "#0F172A", muted: "#64748B", border: "#E2E8F0", card: "#FFFFFF", split: "#EEF2F6" });
  useEffect(() => {
    const read = () => {
      const cs = getComputedStyle(document.documentElement);
      setT({
        fg: cs.getPropertyValue("--foreground").trim() || "#0F172A",
        muted: cs.getPropertyValue("--muted").trim() || "#64748B",
        border: cs.getPropertyValue("--border").trim() || "#E2E8F0",
        card: cs.getPropertyValue("--card").trim() || "#FFFFFF",
        split: document.documentElement.classList.contains("dark") ? "#2a3949" : "#EEF2F6",
      });
    };
    read();
    window.addEventListener("resize", read);
    const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    mq?.addEventListener?.("change", read);
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => {
      window.removeEventListener("resize", read);
      mq?.removeEventListener?.("change", read);
      obs.disconnect();
    };
  }, []);
  return t;
}

function baseOption(t: ReturnType<typeof useThemeColors>) {
  return {
    backgroundColor: "transparent",
    textStyle: { color: t.fg, fontFamily: "inherit" },
    legend: { top: 0, textStyle: { color: t.muted, fontSize: 11 } },
    grid: { left: 54, right: 18, top: 34, bottom: 30 },
  };
}

const shortDate = (d: string) => (d.length >= 10 ? d.slice(5) : d);

/* ---------------- 1. 榨利走势 ---------------- */
export interface MarginPoint {
  date: string;
  grossMargin: number;
  futuresMargin: number;
  soybeanOilPrice: number;
  soybeanMealPrice: number;
  soybeanNo2Price: number;
  soybeanOilBasis?: number;
  soybeanMealBasis?: number;
  spotOilMealRatio?: number;
  oilBasisRate?: number;
}

export function MarginTrendChart({ data }: { data: MarginPoint[] }) {
  const t = useThemeColors();
  const option = useMemo(() => {
    const dates = data.map((d) => d.date);
    return {
      ...baseOption(t),
      tooltip: {
        trigger: "axis",
        backgroundColor: t.card,
        borderColor: t.border,
        textStyle: { color: t.fg, fontSize: 12 },
        formatter: (ps: { dataIndex: number }[]) => {
          const d = data[ps[0].dataIndex];
          if (!d) return "";
          return `${d.date}<br/>现货榨利 <b>${d.grossMargin.toFixed(1)}</b> 元/吨<br/>盘面榨利 <b>${d.futuresMargin.toFixed(1)}</b> 元/吨<br/>豆油 ${d.soybeanOilPrice} · 豆粕 ${d.soybeanMealPrice} · 大豆 ${d.soybeanNo2Price}`;
        },
      },
      legend: { ...baseOption(t).legend, data: ["现货榨利", "盘面榨利"] },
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
          name: "现货榨利",
          type: "line",
          data: data.map((d) => d.grossMargin),
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 2.2, color: "#2563EB" },
          itemStyle: { color: "#2563EB" },
          areaStyle: { opacity: 0.08, color: "#2563EB" },
          markLine: {
            silent: true,
            symbol: "none",
            label: { show: false },
            lineStyle: { color: t.muted, type: "dashed", width: 1, opacity: 0.7 },
            data: [{ yAxis: 0 }],
          },
        },
        {
          name: "盘面榨利",
          type: "line",
          data: data.map((d) => d.futuresMargin),
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 1.6, color: MEAL, type: "solid" },
          itemStyle: { color: MEAL },
        },
      ],
    };
  }, [data, t]);
  return <ReactECharts option={option} style={{ height: 290, width: "100%" }} notMerge opts={{ renderer: "svg" }} />;
}

/* ---------------- 2. 主力价格走势 ---------------- */
export interface HistoryBlock {
  dates: string[];
  close: number[];
  oi: number[];
}

export function PriceTrendChart({ y, p }: { y: HistoryBlock | null; p: HistoryBlock | null }) {
  const t = useThemeColors();
  const option = useMemo(() => {
    const dates = (y ?? p)?.dates ?? [];
    return {
      ...baseOption(t),
      tooltip: { trigger: "axis", backgroundColor: t.card, borderColor: t.border, textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number) => (v == null ? "-" : Number(v).toFixed(0) + " 元/吨") },
      legend: { ...baseOption(t).legend, data: ["豆油 2705", "棕榈油 2705"] },
      grid: { left: 54, right: 16, top: 34, bottom: 26 },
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
        name: "元/吨",
        nameTextStyle: { color: t.muted, fontSize: 10 },
        axisLabel: { color: t.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: t.split } },
      },
      series: [
        { name: "豆油 2705", type: "line", data: y?.close ?? [], showSymbol: false, smooth: 0.15, lineStyle: { width: 2, color: SOY }, itemStyle: { color: SOY } },
        { name: "棕榈油 2705", type: "line", data: p?.close ?? [], showSymbol: false, smooth: 0.15, lineStyle: { width: 2, color: PALM }, itemStyle: { color: PALM } },
      ],
    };
  }, [y, p, t]);
  return <ReactECharts option={option} style={{ height: 290, width: "100%" }} notMerge opts={{ renderer: "svg" }} />;
}

/* ---------------- 3. 主力持仓量走势（OI，万手） ---------------- */
export function OiTrendChart({ y, p }: { y: HistoryBlock | null; p: HistoryBlock | null }) {
  const t = useThemeColors();
  const option = useMemo(() => {
    const dates = (y ?? p)?.dates ?? [];
    const wan = (arr?: number[]) => (arr ?? []).map((v) => Math.round((v / 10000) * 10) / 10);
    return {
      ...baseOption(t),
      tooltip: { trigger: "axis", backgroundColor: t.card, borderColor: t.border, textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number) => (v == null ? "-" : Number(v).toFixed(1) + " 万手") },
      legend: { ...baseOption(t).legend, data: ["豆油 2705 持仓", "棕榈油 2705 持仓"] },
      grid: { left: 46, right: 16, top: 34, bottom: 26 },
      xAxis: {
        type: "category",
        data: dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.max(1, Math.floor(dates.length / 6)), formatter: shortDate },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: { type: "value", name: "万手", nameTextStyle: { color: t.muted, fontSize: 10 }, axisLabel: { color: t.muted, fontSize: 10 }, splitLine: { lineStyle: { color: t.split } } },
      series: [
        { name: "豆油 2705 持仓", type: "line", data: wan(y?.oi), showSymbol: false, smooth: 0.15, lineStyle: { width: 2, color: SOY }, itemStyle: { color: SOY }, areaStyle: { opacity: 0.06, color: SOY } },
        { name: "棕榈油 2705 持仓", type: "line", data: wan(p?.oi), showSymbol: false, smooth: 0.15, lineStyle: { width: 2, color: PALM }, itemStyle: { color: PALM }, areaStyle: { opacity: 0.06, color: PALM } },
      ],
    };
  }, [y, p, t]);
  return <ReactECharts option={option} style={{ height: 270, width: "100%" }} notMerge opts={{ renderer: "svg" }} />;
}

/* ---------------- 4. 中粮席位净持仓走势 ---------------- */
export interface SeatSeries {
  dates: string[];
  soy: (number | null)[];
  palm: (number | null)[];
}

export function SeatPositionChart({ data }: { data: SeatSeries }) {
  const t = useThemeColors();
  const option = useMemo(() => {
    const unit = (arr: (number | null)[]) => arr.map((v) => (v == null ? null : Math.round(v / 1000) / 10));
    return {
      ...baseOption(t),
      tooltip: { trigger: "axis", backgroundColor: t.card, borderColor: t.border, textStyle: { color: t.fg, fontSize: 12 },
        valueFormatter: (v: number | null) => (v == null ? "-" : Number(v).toFixed(1) + " 万手") },
      legend: { ...baseOption(t).legend, data: ["豆油 2705", "棕榈油 2705"] },
      grid: { left: 46, right: 16, top: 34, bottom: 26 },
      xAxis: {
        type: "category",
        data: data.dates,
        axisLabel: { color: t.muted, fontSize: 10, interval: Math.max(1, Math.floor(data.dates.length / 6)), formatter: shortDate },
        axisLine: { lineStyle: { color: t.border } },
        axisTick: { show: false },
      },
      yAxis: { type: "value", name: "万手（净持仓）", nameTextStyle: { color: t.muted, fontSize: 10 }, axisLabel: { color: t.muted, fontSize: 10 }, splitLine: { lineStyle: { color: t.split } } },
      series: [
        { name: "豆油 2705", type: "line", data: unit(data.soy), showSymbol: false, connectNulls: true, smooth: 0.15, lineStyle: { width: 2, color: SOY }, itemStyle: { color: SOY } },
        { name: "棕榈油 2705", type: "line", data: unit(data.palm), showSymbol: false, connectNulls: true, smooth: 0.15, lineStyle: { width: 2, color: PALM }, itemStyle: { color: PALM } },
      ],
    };
  }, [data, t]);
  return <ReactECharts option={option} style={{ height: 270, width: "100%" }} notMerge opts={{ renderer: "svg" }} />;
}

export const CHART_COLORS = { UP, DOWN, SOY, PALM, MEAL };
