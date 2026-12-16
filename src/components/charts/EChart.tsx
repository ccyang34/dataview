"use client";

import React, { useEffect, useMemo, useState } from "react";
import ReactECharts from "echarts-for-react";

/* ============================================================
 * DataView 标准图表组件（EChart）
 * ------------------------------------------------------------
 * 所有 ECharts 图表统一通过本组件渲染，自动获得：
 *  1. 深浅色主题色：直接读取 CSS 变量（--chart-* / --foreground / --card），
 *     系统深色（prefers-color-scheme）与 .dark 类两种模式都正确生效
 *  2. X 轴缩放条：日期轴 / 长类目轴（点数 ≥ 20）自动加 dataZoom
 *     （滚轮 + 拖拽 + 底部滑块），并为滑块预留底部空间；
 *     短类目轴（3~6 根柱子）不添加，避免无意义的噪音
 *  3. 日期轴时间刻度：X 轴为日期时，每个日期位置画一条小竖线刻度（axisTick），
 *     悬停时以细虚线 axisPointer 对齐日期点；缩放后日期标签自动疏密
 *  4. 统一虚线网格：Y 轴 splitLine 固定为低对比度虚线，修复深色模式下
 *     横线“浅色实线、特别刺眼”的问题；markLine 默认虚线
 *  5. 统一 tooltip / legend / 字体 / 圆角 / 过渡动效
 *
 * 用法：
 *   <EChart option={option} height={300} />
 *   <EChart option={option} height={300} zoom={false} />   // 关闭缩放条
 *   <EChart option={option} height={300} zoom />            // 强制开启
 * ============================================================ */

export interface ThemeColors {
  dark: boolean;
  fg: string;
  muted: string;
  border: string;
  card: string;
  /** 兼容旧字段：图表网格线颜色 */
  split: string;
  /** 标准网格线（虚线）颜色 */
  grid: string;
  axisLine: string;
  pointer: string;
  zoomTrack: string;
  zoomFill: string;
}

const FALLBACK_THEME: ThemeColors = {
  dark: false,
  fg: "#0F172A",
  muted: "#64748B",
  border: "#E2E8F0",
  card: "#FFFFFF",
  split: "rgba(100,116,139,0.18)",
  grid: "rgba(100,116,139,0.18)",
  axisLine: "#CBD5E1",
  pointer: "#94A3B8",
  zoomTrack: "rgba(148,163,184,0.14)",
  zoomFill: "rgba(59,130,246,0.16)",
};

/** 读取 CSS 变量作为图表颜色（适配深浅主题，系统跟随与 .dark 类均生效） */
export function useThemeColors(): ThemeColors {
  const [t, setT] = useState<ThemeColors>(FALLBACK_THEME);
  useEffect(() => {
    const read = () => {
      const cs = getComputedStyle(document.documentElement);
      const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
      const darkVar = v("--chart-mode", "");
      const dark = darkVar === "dark" || (!darkVar && document.documentElement.classList.contains("dark"));
      const grid = v("--chart-grid", dark ? "rgba(148,163,184,0.16)" : "rgba(100,116,139,0.18)");
      setT({
        dark,
        fg: v("--foreground", "#0F172A"),
        muted: v("--muted", "#64748B"),
        border: v("--border", "#E2E8F0"),
        card: v("--card", "#FFFFFF"),
        split: grid,
        grid,
        axisLine: v("--chart-axis", "#CBD5E1"),
        pointer: v("--chart-pointer", "#94A3B8"),
        zoomTrack: v("--chart-zoom-track", "rgba(148,163,184,0.14)"),
        zoomFill: v("--chart-zoom-fill", "rgba(59,130,246,0.16)"),
      });
    };
    read();
    window.addEventListener("resize", read);
    const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    mq?.addEventListener?.("change", read);
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    return () => {
      window.removeEventListener("resize", read);
      mq?.removeEventListener?.("change", read);
      obs.disconnect();
    };
  }, []);
  return t;
}

/* ---------------- 常量 ---------------- */

export const ZOOM_MIN_POINTS = 20; // 达到该点数才自动加缩放条
const ZOOM_SPACE = 26; // 为滑块预留的底部高度（px）
const PRIMARY = "#3B82F6";

type AnyObj = Record<string, any>;
export type ChartOption = AnyObj;

/* ---------------- 工具 ---------------- */

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

const DATE_PATTERNS = [
  /^\d{4}[-/.]\d{1,2}([-/.]\d{1,2})?(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/, // 2026-12-16 / 2026-12 / 2026-12-16 09:00
  /^\d{1,2}[-/.]\d{1,2}$/, // 12-16
  /^\d{4}年(?:\d{1,2}月)?/, // 2026年 / 2026年12月
];

function isDateLabel(v: unknown): boolean {
  if (v == null || typeof v === "number") return false;
  if (typeof v === "object") {
    const o = v as AnyObj;
    return isDateLabel(o.value ?? o.name ?? o.label);
  }
  const s = String(v).trim();
  return DATE_PATTERNS.some((re) => re.test(s));
}

/** X 轴类目是否为一串日期（取首 / 中 / 尾抽样，避免长序列逐项判断） */
function isDateSeries(data: unknown[]): boolean {
  if (!data.length) return false;
  const idx = [0, Math.floor(data.length / 2), data.length - 1];
  const samples = idx.map((i) => data[i]).filter((x) => x != null);
  return samples.length > 0 && samples.every(isDateLabel);
}

/** 标准缩放条：滚轮 / 触控板 / 直接拖拽缩放 + 底部滑块 */
function buildDataZoom(t: ThemeColors, xAxisIndex: number | number[], start: number, end: number): AnyObj[] {
  return [
    {
      type: "inside",
      xAxisIndex,
      start,
      end,
      // 不裁剪数据：仅由坐标系裁剪绘制区域。否则自定义系列（如轨道阴影多边形）的单个数据点
      // 在缩放窗口不包含 0 时会被过滤掉，面积直接消失。
      filterMode: "none",
      zoomOnMouseWheel: true,
      moveOnMouseWheel: false,
      moveOnMouseMove: true,
      preventDefaultMouseMove: true,
      throttle: 50,
    },
    {
      type: "slider",
      xAxisIndex,
      start,
      end,
      filterMode: "none",
      bottom: 2,
      height: 16,
      borderColor: "transparent",
      backgroundColor: t.zoomTrack,
      fillerColor: t.zoomFill,
      dataBackground: {
        lineStyle: { color: t.muted, width: 1, opacity: 0.3 },
        areaStyle: { color: t.muted, opacity: 0.08 },
      },
      selectedDataBackground: {
        lineStyle: { color: PRIMARY, width: 1, opacity: 0.5 },
        areaStyle: { color: PRIMARY, opacity: 0.12 },
      },
      handleStyle: {
        color: t.card,
        borderColor: PRIMARY,
        borderWidth: 1.5,
        shadowBlur: 2,
        shadowColor: "rgba(15,23,42,0.18)",
      },
      moveHandleStyle: { color: PRIMARY, opacity: 0.35 },
      moveHandleSize: 4,
      emphasis: {
        handleStyle: { color: PRIMARY, borderColor: PRIMARY },
        moveHandleStyle: { opacity: 0.55 },
      },
      brushSelect: false,
      showDetail: false,
      textStyle: { color: t.muted, fontSize: 9 },
      z: 10,
    },
  ];
}

export interface EnhanceOptions {
  /** true 强制加缩放条；false 关闭；"auto"（默认）日期轴或点数 ≥ 20 时添加 */
  zoom?: boolean | "auto";
  /** 日期轴是否画小竖线刻度（默认 true） */
  dateTicks?: boolean;
  zoomStart?: number;
  zoomEnd?: number;
}

/**
 * 将业务 option 增强为标准图表 option（纯函数，不修改入参原始嵌套对象）。
 * 单独导出便于测试 / 在特殊场景直接调用。
 */
export function enhanceChartOption(option: ChartOption, t: ThemeColors, opts: EnhanceOptions = {}): ChartOption {
  if (!option || typeof option !== "object") return option;
  const { zoom = "auto", dateTicks = true, zoomStart = 0, zoomEnd = 100 } = opts;
  const out: ChartOption = { ...option };

  // ---- 画布 / 字体 / 过渡 ----
  out.backgroundColor = "transparent";
  out.textStyle = { color: t.fg, fontFamily: "inherit", ...(option.textStyle ?? {}) };
  out.animationDuration = option.animationDuration ?? 400;
  out.animationEasing = option.animationEasing ?? "cubicOut";

  // ---- legend 统一：小圆角块 + 11px 灰字 ----
  const normLegend = (l: AnyObj): AnyObj => {
    if (!l || typeof l !== "object") return l;
    return {
      icon: "roundRect",
      itemWidth: 11,
      itemHeight: 7,
      itemGap: 10,
      top: 0,
      ...l,
      textStyle: { color: t.muted, fontSize: 11, ...(l.textStyle ?? {}) },
    };
  };
  if (option.legend) {
    out.legend = Array.isArray(option.legend) ? option.legend.map(normLegend) : normLegend(option.legend);
  }

  // ---- tooltip 统一：卡片底色 + 细边 + 圆角阴影 + 轻量虚线指示线 ----
  if (option.tooltip && !Array.isArray(option.tooltip)) {
    const tt: AnyObj = option.tooltip;
    const merged: AnyObj = {
      backgroundColor: t.card,
      borderColor: t.border,
      borderWidth: 1,
      padding: [8, 10],
      confine: true,
      extraCssText: "box-shadow:0 8px 24px rgba(15,23,42,.14);border-radius:10px;",
      ...tt,
    };
    merged.textStyle = { color: t.fg, fontSize: 12, ...(tt.textStyle ?? {}) };
    if (tt.trigger === "axis") {
      const ap: AnyObj = tt.axisPointer ?? {};
      merged.axisPointer = {
        type: "line",
        ...ap,
        lineStyle: {
          color: t.pointer,
          width: 1,
          type: "dashed",
          opacity: 0.8,
          ...(ap.lineStyle ?? {}),
        },
      };
    }
    out.tooltip = merged;
  }

  // ---- X 轴：日期识别、小竖线刻度、缩放条判定 ----
  const rawX = asArray(option.xAxis);
  const zoomTargets: number[] = [];
  if (rawX.length) {
    const xAxes = rawX.map((x0, i) => {
      const ax: AnyObj = { ...(x0 ?? {}) };
      const type = ax.type ?? (Array.isArray(ax.data) ? "category" : undefined);
      if (type) ax.type = type;
      if (ax.axisLine === undefined || ax.axisLine.show !== false) {
        ax.axisLine = {
          ...(ax.axisLine ?? {}),
          lineStyle: { color: t.axisLine, width: 1, ...((ax.axisLine ?? {}).lineStyle ?? {}) },
        };
      }
      if (type === "category" && Array.isArray(ax.data)) {
        const data = ax.data as unknown[];
        const dateAxis = isDateSeries(data);
        const wantZoom = zoom === true || (zoom !== false && data.length >= ZOOM_MIN_POINTS);
        if (wantZoom) zoomTargets.push(i);
        if (dateAxis && dateTicks) {
          // 日期对应的点：X 轴上一根小小的竖线刻度，和日期标签对齐
          const tick: AnyObj = ax.axisTick ?? {};
          ax.axisTick = {
            ...tick,
            show: true,
            alignWithLabel: true,
            length: tick.length ?? 3,
            lineStyle: { color: t.pointer, width: 1, opacity: 0.8, ...(tick.lineStyle ?? {}) },
          };
        }
        if (wantZoom) {
          // 缩放后按可见范围自动排布标签（固定 interval 在局部窗口里会几乎看不到日期）
          ax.axisLabel = { ...(ax.axisLabel ?? {}), interval: "auto", hideOverlap: true };
        }
      }
      return ax;
    });
    out.xAxis = Array.isArray(option.xAxis) ? xAxes : xAxes[0];
  }

  // ---- Y 轴：统一低对比度虚线网格（保留显式 show:false 的轴） ----
  const rawY = asArray(option.yAxis);
  if (rawY.length) {
    const yAxes = rawY.map((y0) => {
      if (!y0 || typeof y0 !== "object") return y0;
      const ax: AnyObj = { ...y0 };
      const sl: AnyObj | undefined = ax.splitLine;
      if (sl && sl.show === false) return ax;
      ax.splitLine = {
        show: true,
        ...(sl ?? {}),
        lineStyle: {
          ...((sl ?? {}).lineStyle ?? {}),
          color: t.grid,
          width: 1,
          type: "dashed",
          opacity: 1,
        },
      };
      return ax;
    });
    out.yAxis = Array.isArray(option.yAxis) ? yAxes : yAxes[0];
  }

  // ---- markLine 默认虚线（避免实线横线压在数据上） ----
  if (Array.isArray(option.series)) {
    out.series = option.series.map((s0) => {
      if (!s0 || typeof s0 !== "object") return s0;
      const s: AnyObj = { ...s0 };
      const ml = s.markLine;
      if (ml && typeof ml === "object" && !Array.isArray(ml)) {
        s.markLine = {
          ...ml,
          lineStyle: { type: "dashed", width: 1, opacity: 0.65, ...(ml.lineStyle ?? {}) },
        };
      }
      return s;
    });
  }

  // ---- 网格：① 图例 + Y 轴名称同时存在时下压顶部，避免窄屏压字 ② 缩放条预留底部空间 ----
  const hasOwnZoom = Array.isArray(option.dataZoom) && option.dataZoom.length > 0;
  const zoomEnabled = !hasOwnZoom && zoomTargets.length > 0;
  if (zoomEnabled) {
    out.dataZoom = buildDataZoom(t, zoomTargets.length === 1 ? zoomTargets[0] : zoomTargets, zoomStart, zoomEnd);
  }
  const hasLegend = !!option.legend && (!Array.isArray(option.legend) || option.legend.length > 0);
  const yHasNames = rawY.some((y) => y && typeof y === "object" && y.name);
  const gridTopMin = hasLegend && yHasNames ? 54 : 0;
  const rawGrid = asArray(option.grid);
  if ((zoomEnabled || gridTopMin) && rawGrid.length) {
    const grids = rawGrid.map((g0) => {
      const g: AnyObj = { ...(g0 ?? {}) };
      if (gridTopMin) g.top = Math.max(typeof g.top === "number" ? g.top : 0, gridTopMin);
      if (zoomEnabled) {
        const bottom = typeof g.bottom === "number" ? g.bottom : 28;
        g.bottom = bottom + ZOOM_SPACE;
      }
      return g;
    });
    out.grid = Array.isArray(option.grid) ? grids : grids[0];
  }

  return out;
}

/* ---------------- 标准组件 ---------------- */

export interface EChartProps {
  option: ChartOption;
  /** 容器高度（px），默认 300 */
  height?: number | string;
  className?: string;
  style?: React.CSSProperties;
  zoom?: boolean | "auto";
  dateTicks?: boolean;
  renderer?: "svg" | "canvas";
  notMerge?: boolean;
  onEvents?: Record<string, (...args: any[]) => void>;
  loading?: boolean;
}

export function EChart({
  option,
  height = 300,
  className,
  style,
  zoom = "auto",
  dateTicks = true,
  renderer = "svg",
  notMerge = true,
  onEvents,
  loading,
}: EChartProps) {
  const t = useThemeColors();
  const enhanced = useMemo(
    () => enhanceChartOption(option, t, { zoom, dateTicks }),
    [option, t, zoom, dateTicks]
  );
  const opts = useMemo(() => ({ renderer }), [renderer]);
  return (
    <ReactECharts
      option={enhanced}
      className={className}
      style={{ height, width: "100%", ...style }}
      notMerge={notMerge}
      opts={opts}
      onEvents={onEvents}
      showLoading={loading}
    />
  );
}

export default EChart;
