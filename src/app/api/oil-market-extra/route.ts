import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * 首页 · 油脂市场扩展数据聚合接口
 *
 * 实时部分（公开免费源，无需 key）：
 *   - 外盘定价锚：新浪外盘期货（美豆油 BO / 马棕油 FCPO / 美豆 S / 美豆粕 SM / 布伦特原油 OIL / 在岸人民币）+ 东财美元指数
 *   - 油脂快讯：新浪 7×24 快讯按油脂/大豆/棕榈/生柴/USDA/MPOB 等关键词过滤
 *   - 数据发布日历：按固定发布节奏推算未来 30 天的关键报告日（MPOB、USDA WASDE、NOPA、出口销售/检验）
 * 定时更新部分（scripts/update-oil-extras.mjs → src/data/oil-extras.json）：
 *   - 大商所注册仓单（豆油/棕榈油/豆粕）
 *   - 豆棕价差 / 油粕比 120 日序列
 *   - 豆油/棕榈油期限结构（全部活跃月份）
 *   - 前 20 名会员净持仓（Y2705/P2705/M2705，近 90 个交易日）
 */

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const round = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

/* ---------------- 外盘定价锚 ---------------- */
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

const SINA_HF: { code: string; sym: string; name: string; decimals: number }[] = [
  { code: "hf_BO", sym: "BO", name: "美豆油", decimals: 2 },
  { code: "hf_FCPO", sym: "FCPO", name: "马棕油", decimals: 1 },
  { code: "hf_S", sym: "S", name: "美豆", decimals: 1 },
  { code: "hf_SM", sym: "SM", name: "美豆粕", decimals: 1 },
  { code: "hf_OIL", sym: "BRENT", name: "布伦特原油", decimals: 2 },
];

async function fetchSinaGlobal(): Promise<GlobalQuote[]> {
  const codes = [...SINA_HF.map((c) => c.code), "fx_susdcny"].join(",");
  const url = `https://hq.sinajs.cn/list=${codes}`;
  const out: GlobalQuote[] = [];
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Referer: "https://finance.sina.com.cn/", Accept: "*/*" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const buf = await res.arrayBuffer();
    const text = new TextDecoder("gbk").decode(buf);
    const map = new Map<string, string[]>();
    for (const m of text.matchAll(/hq_str_(\w+)="([^"]*)"/g)) {
      map.set(m[1], m[2].split(","));
    }
    for (const c of SINA_HF) {
      const p = map.get(c.code);
      if (!p || p.length < 13 || !p[0]) {
        out.push({ sym: c.sym, name: c.name, price: null, chgPct: null, date: null, time: null, decimals: c.decimals, ok: false });
        continue;
      }
      const price = parseFloat(p[0]);
      const prev = parseFloat(p[7]);
      out.push({
        sym: c.sym,
        name: c.name,
        price: Number.isFinite(price) ? round(price, c.decimals) : null,
        chgPct: Number.isFinite(price) && Number.isFinite(prev) && prev !== 0 ? round((price / prev - 1) * 100, 2) : null,
        date: p[12] || null,
        time: p[6] || null,
        decimals: c.decimals,
        ok: Number.isFinite(price),
      });
    }
    // 在岸人民币 USD/CNY
    const fx = map.get("fx_susdcny");
    if (fx && fx.length > 4 && fx[1]) {
      const price = parseFloat(fx[1]);
      const prev = parseFloat(fx[3]);
      out.push({
        sym: "USDCNY",
        name: "在岸人民币",
        price: Number.isFinite(price) ? round(price, 4) : null,
        chgPct: Number.isFinite(price) && Number.isFinite(prev) && prev !== 0 ? round((price / prev - 1) * 100, 2) : null,
        date: fx[fx.length - 1] || null,
        time: fx[0] || null,
        decimals: 4,
        ok: Number.isFinite(price),
      });
    } else {
      out.push({ sym: "USDCNY", name: "在岸人民币", price: null, chgPct: null, date: null, time: null, decimals: 4, ok: false });
    }
  } catch (e) {
    console.warn("oil-market-extra: 新浪外盘失败", e instanceof Error ? e.message : e);
  }
  return out;
}

async function fetchUsdIndex(): Promise<GlobalQuote> {
  const base: GlobalQuote = { sym: "UDI", name: "美元指数", price: null, chgPct: null, date: null, time: null, decimals: 2, ok: false };
  try {
    const res = await fetch(
      "https://push2.eastmoney.com/api/qt/stock/get?secid=100.UDI&fields=f43,f170,f58,f60,f169,f86",
      { headers: { "User-Agent": UA }, cache: "no-store", signal: AbortSignal.timeout(8000) }
    );
    const j = await res.json();
    const d = j?.data;
    if (!d || typeof d.f43 !== "number") return base;
    const price = d.f43 / 100;
    const prev = typeof d.f60 === "number" ? d.f60 / 100 : null;
    return {
      ...base,
      price: round(price, 2),
      chgPct: prev ? round((price / prev - 1) * 100, 2) : typeof d.f170 === "number" ? round(d.f170 / 100, 2) : null,
      ok: true,
    };
  } catch {
    return base;
  }
}

/* ---------------- 油脂快讯（东财关键词资讯，新浪 7×24 兜底） ---------------- */
const NEWS_RE = /(大豆|豆油|豆粕|棕榈|油脂|食用油|菜籽|菜油|粮油|豆类|USDA|MPOB|生物柴油|生柴|CBOT|芝加哥期货|压榨|南美|阿根廷|巴西)/i;

interface NewsItem {
  title: string;
  time: string;
  date: string;
  url: string | null;
}

async function fetchEastmoneyNews(kw: string): Promise<(NewsItem & { _sort: string })[]> {
  const param = {
    uid: "",
    keyword: kw,
    type: ["cmsArticleWebOld"],
    client: "web",
    clientType: "web",
    clientVersion: "curr",
    param: {
      cmsArticleWebOld: {
        searchScope: "default",
        sort: "time",
        pageIndex: 1,
        pageSize: 8,
        preTag: "",
        postTag: "",
      },
    },
  };
  const url = `https://search-api-web.eastmoney.com/search/jsonp?cb=cb&param=${encodeURIComponent(JSON.stringify(param))}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Referer: "https://so.eastmoney.com/" },
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  const text = await res.text();
  const m = text.match(/cb\(([\s\S]*)\)\s*;?\s*$/);
  if (!m) return [];
  const j = JSON.parse(m[1]);
  const list = j?.result?.cmsArticleWebOld;
  if (!Array.isArray(list)) return [];
  return list.map((x: Record<string, unknown>) => {
    const raw = String(x.date ?? "");
    const [dPart, tPart] = raw.split(" ");
    return {
      title: String(x.title ?? "").replace(/<[^>]+>/g, "").trim(),
      date: (dPart ?? "").slice(5, 10),
      time: (tPart ?? "").slice(0, 5),
      url: x.url ? String(x.url) : null,
      _sort: raw,
    } as NewsItem & { _sort: string };
  });
}

async function fetchSinaRollNews(): Promise<(NewsItem & { _sort?: string })[]> {
  const url = `https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2509&k=&num=50&page=1&_=${Date.now()}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Referer: "https://finance.sina.com.cn/" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const j = await res.json();
    const list = j?.result?.data;
    if (!Array.isArray(list)) return [];
    const fmt = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const fmtD = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit" });
    const out: (NewsItem & { _sort?: string })[] = [];
    for (const it of list) {
      const title = String(it.title ?? "").replace(/<[^>]+>/g, "").trim();
      if (!title || !NEWS_RE.test(title)) continue;
      const ts = parseInt(String(it.ctime ?? "0"), 10) * 1000;
      if (!ts) continue;
      const d = new Date(ts);
      const dateStr = fmtD.format(d).replace("/", "-");
      out.push({ title, time: fmt.format(d), date: dateStr, url: it.url ? String(it.url) : null, _sort: dateStr + " " + fmt.format(d) });
      if (out.length >= 8) break;
    }
    return out;
  } catch {
    return [];
  }
}

const NEWS_KEYWORDS = ["豆油", "棕榈油", "豆粕", "大豆", "油脂", "菜籽油"];

async function fetchOilNews(): Promise<NewsItem[]> {
  try {
    const batches = await Promise.all(NEWS_KEYWORDS.map(fetchEastmoneyNews));
    const seen = new Set<string>();
    const out: (NewsItem & { _sort: string })[] = [];
    for (const item of batches.flat()) {
      if (!item.title || !NEWS_RE.test(item.title)) continue;
      const key = item.title;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
    if (out.length) {
      out.sort((a, b) => (a._sort < b._sort ? 1 : -1));
      return out.slice(0, 8).map(({ title, time, date, url }) => ({ title, time, date, url }));
    }
  } catch (e) {
    console.warn("oil-market-extra: 东财资讯失败", e instanceof Error ? e.message : e);
  }
  try {
    const fallback = await fetchSinaRollNews();
    return fallback.slice(0, 8).map(({ title, time, date, url }) => ({ title, time, date, url }));
  } catch {
    return [];
  }
}

/* ---------------- 数据发布日历 ---------------- */
interface CalendarItem {
  date: string;
  daysUntil: number;
  label: string;
  desc: string;
}

function buildCalendar(): CalendarItem[] {
  // 以北京时间今天为基准
  const nowSh = new Date(Date.now() + 8 * 3600 * 1000);
  const todayUtc = Date.UTC(nowSh.getUTCFullYear(), nowSh.getUTCMonth(), nowSh.getUTCDate());
  const DAY = 86400000;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const idx = (t: number) => Math.round((t - Date.UTC(nowSh.getUTCFullYear(), nowSh.getUTCMonth(), nowSh.getUTCDate())) / DAY);
  const items: CalendarItem[] = [];

  // 每月固定日期的报告（MPOB 10 日 / WASDE 约 12 日 / NOPA 约 15 日）
  const monthly = (day: number, label: string, desc: string) => {
    const y = nowSh.getUTCFullYear();
    const m = nowSh.getUTCMonth();
    let t = Date.UTC(y, m, day);
    if (t < todayUtc) t = Date.UTC(y, m + 1, day);
    return { date: iso(t), daysUntil: idx(t), label, desc };
  };
  items.push(monthly(10, "MPOB 棕榈油月报", "马来西亚库存 / 产量 / 出口"));
  items.push(monthly(12, "USDA 月度供需报告", "WASDE：美豆 / 豆油 / 豆粕平衡表"));
  items.push(monthly(15, "NOPA 压榨月报", "美国大豆压榨量"));

  // 每周报告：周一 出口检验，周四 出口销售
  const weekly = (dow: number, label: string, desc: string) => {
    const curDow = nowSh.getUTCDay(); // 0 Sun
    let delta = (dow - curDow + 7) % 7;
    if (delta === 0) delta = 7;
    const t = todayUtc + delta * DAY;
    return { date: iso(t), daysUntil: delta, label, desc };
  };
  items.push(weekly(1, "USDA 周度出口检验", "美豆 / 豆油出口检验量"));
  items.push(weekly(4, "USDA 周度出口销售", "美豆 / 豆油 / 豆粕净销售"));

  return items.sort((a, b) => a.daysUntil - b.daysUntil).slice(0, 6);
}

/* ---------------- 读取定时更新的扩展数据 ---------------- */
function readExtras() {
  try {
    const p = path.join(process.cwd(), "src", "data", "oil-extras.json");
    if (!fs.existsSync(p)) return null;
    const d = JSON.parse(fs.readFileSync(p, "utf-8"));
    return {
      fetchDate: d.fetch_date ?? null,
      updatedAt: d.updated_at ?? null,
      warehouse: d.warehouse ?? null,
      spreads: d.spreads ?? null,
      termStructure: d.termStructure ?? null,
      seatTop20: d.seatTop20 ?? null,
    };
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const [sina, udi, news] = await Promise.all([fetchSinaGlobal(), fetchUsdIndex(), fetchOilNews()]);
    // 顺序：美豆油、马棕油、美豆、美豆粕、布伦特、美元指数、在岸人民币
    const global = [...sina.slice(0, 5), udi, ...sina.slice(5)];
    return NextResponse.json({
      success: true,
      updatedAt: new Date().toISOString(),
      global,
      news,
      calendar: buildCalendar(),
      extras: readExtras(),
    });
  } catch (error) {
    console.error("oil-market-extra error:", error);
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}
