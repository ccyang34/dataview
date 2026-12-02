import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// 持仓数据接口
interface PositionAPIResponse {
    code: number;
    data?: {
        category: string[];
        neatPosition: number[];
    };
}

/**
 * 生成候选合约。
 * - recent（默认，供原「豆油净持仓」堆积图）：当前年 ±2 年的 01/03/05/07/09/11，后续取最新 5 个。
 * - history（供「主力持仓 01/05/09」交叉面积图）：往前约 6 年交割年的 01/05/09 主力合约，全部返回。
 *   type 参数化（Y/P/M）为后续豆油/棕榈/豆粕切换预留。
 */
function buildCandidates(scope: "recent" | "history" = "recent", type = "Y"): string[] {
    const now = new Date();
    const year = now.getFullYear();
    const prefix = type.toLowerCase();
    const out: string[] = [];
    if (scope === "history") {
        // 交割年往前 5 年（含当前，另含 +1），01/05/09 三个主力月；数据实际从 2020 年起
        for (let y = year - 5; y <= year + 1; y++) {
            for (const m of ["01", "05", "09"]) out.push(`${prefix}${String(y).slice(2)}${m}`);
        }
        return out;
    }
    const months = ["01", "03", "05", "07", "09", "11"];
    for (let y = year - 2; y <= year + 1; y++) {
        for (const m of months) out.push(`${prefix}${String(y).slice(2)}${m}`);
    }
    return out;
}

async function fetchPositionFromAPI(contract: string, type = "Y"): Promise<{ contract: string; dates: string[]; positions: number[]; lastDate: string } | null> {
    const timestamp = Date.now();
    const url = `https://www.jiaoyifamen.com/tools/api//position/interest-process?t=${timestamp}&type=${encodeURIComponent(type)}&instrument=${contract}&seat=%E4%B8%AD%E7%B2%AE%E6%9C%9F%E8%B4%A7`;

    try {
        const response = await fetch(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Referer': 'https://www.jiaoyifamen.com/'
            },
            cache: 'no-store',
            signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) return null;
        const data: PositionAPIResponse = await response.json();
        if (data.code !== 200 || !data.data) return null;
        const dates = data.data.category || [];
        const positions = data.data.neatPosition || [];
        if (dates.length < 30 || dates.length !== positions.length) return null;
        return { contract, dates, positions, lastDate: dates[dates.length - 1] || "" };
    } catch (error) {
        console.error(`Error fetching position for ${contract}:`, error);
        return null;
    }
}

export async function GET(request: Request) {
    try {
        const url = new URL(request.url);
        const scope: "recent" | "history" = url.searchParams.get("scope") === "history" ? "history" : "recent";
        const type = (url.searchParams.get("type") || "Y").toUpperCase();

        // 并发探测所有候选合约
        const candidates = buildCandidates(scope, type);
        const results = (await Promise.all(candidates.map(c => fetchPositionFromAPI(c, type)))).filter(Boolean) as {
            contract: string; dates: string[]; positions: number[]; lastDate: string
        }[];

        // recent：按最后数据日期降序取最新 5 个（跟随主力滚动）；history：全部保留
        results.sort((a, b) => b.lastDate.localeCompare(a.lastDate));
        const active = scope === "history" ? results : results.slice(0, 5);
        const contracts = active.map(r => r.contract.toUpperCase());
        if (contracts.length === 0) throw new Error("No active contracts found");

        const allDatesSet = new Set<string>();
        const contractDataMap = new Map<string, Map<string, number>>();
        for (const r of active) {
            const posMap = new Map<string, number>();
            for (let i = 0; i < r.dates.length; i++) {
                const pos = Math.abs(r.positions[i] || 0); // 取绝对值：净持仓方向不影响规模堆叠
                allDatesSet.add(r.dates[i]);
                posMap.set(r.dates[i], pos);
            }
            contractDataMap.set(r.contract.toUpperCase(), posMap);
        }

        const sortedDates = Array.from(allDatesSet).sort();
        const positionData = sortedDates.map(date => {
            const row: Record<string, string | number | undefined> = { date };
            for (const contract of contracts) {
                const posMap = contractDataMap.get(contract);
                if (posMap?.has(date)) row[contract] = posMap.get(date);
            }
            return row;
        });

        return NextResponse.json({
            success: true,
            data: positionData,
            meta: {
                count: positionData.length,
                contracts,
                scope,
                type,
                earliestDate: sortedDates[0] || null,
                latestDate: sortedDates[sortedDates.length - 1] || null,
                updatedAt: new Date().toISOString()
            }
        });
    } catch (error) {
        console.error("Position API Error:", error);
        return NextResponse.json(
            { success: false, error: "Failed to fetch position data", data: [] },
            { status: 500 }
        );
    }
}
