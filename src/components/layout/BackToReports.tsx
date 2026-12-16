import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** 研究报告页顶部的「← 研究报告」返回入口 */
export function BackToReports() {
  return (
    <Link
      href="/analysis"
      className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)] hover:text-[var(--primary)] transition-colors mb-3"
    >
      <ArrowLeft className="w-3.5 h-3.5" /> 研究报告
    </Link>
  );
}
