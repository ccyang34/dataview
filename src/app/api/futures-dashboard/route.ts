import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * 首页期货研究 Dashboard 聚合接口
 *
 * 组成：
 *  1) 实时行情：新浪期货日线 JSONP，抓主力/近月合约（豆油 Y、棕榈油 P、豆粕 M 的 2705 / 2701）
 *     → 最新收盘、涨跌幅、持仓量（OI）及其日变化、近 120 日收盘/持仓序列
 *  2) 静态研究成果：oil-shape-research.json（形态验证、2705 形态预判、持仓峰减仓进度）
 *  3) 数据更新时间：各研究 JSON 的 fetch_date / generated_at
 *
 * 榨利（/api/crush-margin?recent=N）与席位持仓（/api/position?type=Y|P）由首页前端并行获取。
 */

interface DailyRow {
  d: string;
  c: number;
  p: number; // 持仓量
}

const CONTRACTS = [
  { sym: "Y2705", name: "豆油 2705", oil: "豆油", main: true },
  { sym: "Y2701", name: "豆油 2701", oil: "豆油", main: false },
  { sym: "P2705", name: "棕榈油 2705", oil: "棕榈油", main: true },
  { sym: "P2701", name: "棕榈油 2701", oil: "棕榈油", main: false },
  { sym: "M2705", name: "豆粕 2705", oil: "豆粕", main: true },
  { sym: "M2701", name: "豆粕 2701", oil: "豆粕", main: false },
] as const;

const HISTORY_DAYS = 120;

const round = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

async function fetchDaily(sym: string): Promise<DailyRow[]> {
  const url = `https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_${sym}=/InnerFuturesNewService.getDailyKLine?symbol=${sym}&_=${Date.now()}`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        Referer: "https://finance.sina.com.cn/",
        Accept: "*/*",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const text = await res.text();
    const m = text.match(/=\s*\((\[[\s\S]*?\])\)/);
    if (!m) return [];
    const arr = JSON.parse(m[1]);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((it: Record<string, unknown>) => ({
        d: String(it.d),
        c: parseFloat(String(it.c)),
        p: parseFloat(String(it.p)),
      }))
      .filter((x: DailyRow) => x.d && Number.isFinite(x.c));
  } catch (e) {
    console.warn(`futures-dashboard: ${sym} 拉取失败`, e instanceof Error ? e.message : e);
    return [];
  }
}

function readJson<T>(file: string): T | null {
  try {
    const p = path.join(process.cwd(), "src", "data", file);
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const [results, shape, database] = await Promise.all([
      Promise.all(
        CONTRACTS.map(async (c) => ({ ...c, rows: await fetchDaily(c.sym) }))
      ),
      Promise.resolve(
        readJson<{
          fetch_date?: string;
          updated_at?: string;
          shapeValidation?: { total: number; aboveStart: number; pullback: number; peakBeforeEnd: number };
          forecast?: {
            verdict?: string;
            contracts?: Record<
              string,
              { price: number; quantile: number; offHigh: number; verdict: string; high?: number; low?: number; asof?: string }
            >;
          };
          oiDecline?: {
            current?: {
              sym: string;
              peakDate: string;
              progress: number;
              declined: number;
              priceFromPeak: number;
              oiPeak: number;
              oiNow: number;
              after: number;
            }[];
          };
        }>("oil-shape-research.json")
      ),
      Promise.resolve(readJson<{ generated_at?: string; tables?: unknown[] }>("oil-database-meta.json")),
    ]);

    const quotes = results.map(({ sym, name, oil, main, rows }) => {
      if (rows.length === 0) return { sym, name, oil, main, ok: false as const };
      const last = rows[rows.length - 1];
      const prev = rows.length > 1 ? rows[rows.length - 2] : null;
      const chgPct = prev ? round((last.c / prev.c - 1) * 100, 2) : null;
      const oiChg = prev && Number.isFinite(last.p) && Number.isFinite(prev.p) ? last.p - prev.p : null;
      const oiChgPct = prev && prev.p ? round((last.p / prev.p - 1) * 100, 2) : null;
      return {
        sym,
        name,
        oil,
        main,
        ok: true as const,
        date: last.d,
        price: round(last.c, 0),
        chgPct,
        oi: Number.isFinite(last.p) ? last.p : null,
        oiChg: oiChg == null ? null : Math.round(oiChg),
        oiChgPct,
      };
    });

    // 主力合约近 120 日序列（价格 / 持仓）
    const history: Record<
      string,
      { dates: string[]; close: number[]; oi: number[] }
    > = {};
    for (const { sym, rows, main } of results) {
      if (!main || rows.length === 0) continue;
      const tail = rows.slice(-HISTORY_DAYS);
      history[sym] = {
        dates: tail.map((r) => r.d),
        close: tail.map((r) => round(r.c, 0)),
        oi: tail.map((r) => (Number.isFinite(r.p) ? Math.round(r.p) : 0)),
      };
    }

    const sv = shape?.shapeValidation;
    const fc = shape?.forecast?.contracts ?? {};
    const cur = shape?.oiDecline?.current ?? [];

    return NextResponse.json({
      success: true,
      updatedAt: new Date().toISOString(),
      quotes,
      history,
      shape: {
        fetchDate: shape?.fetch_date ?? null,
        validation: sv
          ? { total: sv.total, aboveStart: sv.aboveStart, pullback: sv.pullback, peakBeforeEnd: sv.peakBeforeEnd }
          : null,
        verdict: shape?.forecast?.verdict ?? null,
        contracts: {
          Y2705: fc.Y2705 ?? null,
          P2705: fc.P2705 ?? null,
        },
        oiCurrent: cur,
      },
      updates: {
        soybeanOil: readJson<{ fetch_date?: string }>("soybean-oil-y01.json")?.fetch_date ?? null,
        palmOil: readJson<{ fetch_date?: string }>("palm-oil-p01.json")?.fetch_date ?? null,
        shapeResearch: shape?.fetch_date ?? null,
        database: database?.generated_at?.slice(0, 10) ?? null,
        databaseTables: database?.tables?.length ?? null,
      },
    });
  } catch (error) {
    console.error("futures-dashboard error:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
