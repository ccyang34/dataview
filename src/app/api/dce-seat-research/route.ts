import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * 中粮期货席位 · 豆油持仓研究数据
 * 数据文件由 .github/workflows/dce-seat-research-update.yml 定时更新并提交入库。
 * ?lite=1 只返回首页卡片需要的摘要，避免首页加载完整逐日序列。
 */
export async function GET(request: Request) {
  try {
    const lite = new URL(request.url).searchParams.get("lite") === "1";
    const file = path.join(process.cwd(), "src", "data", "dce-seat-research.json");
    if (!fs.existsSync(file)) {
      return NextResponse.json(
        { success: false, error: "数据文件尚未生成，请先运行 scripts/update-dce-seat-research.mjs" },
        { status: 404 }
      );
    }
    const data = JSON.parse(fs.readFileSync(file, "utf-8"));
    if (lite) {
      return NextResponse.json({
        success: true,
        data: {
          fetch_date: data.fetch_date,
          updated_at: data.updated_at,
          highlight: data.highlight,
          sample: data.sample,
        },
      });
    }
    return NextResponse.json({
      success: true,
      data,
      meta: {
        fetch_date: data.fetch_date,
        updated_at: data.updated_at,
        source: data.source,
      },
    });
  } catch (error) {
    console.error("dce-seat-research API error:", error);
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}
