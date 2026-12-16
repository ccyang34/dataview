/** 中粮期货席位·豆油持仓与价格关系研究（与 scripts/update-dce-seat-research.mjs 输出一致） */

export interface SeatSample {
  start: string;
  end: string;
  contracts: number;
  contractDays: number;
  tradingDays: number;
  missingInTop20Pct: number | null;
}

export interface SeatHighlight {
  date: string;
  netWan: number;
  stateKey: number;
  stateLabel: string;
  lvlPct: number;
  spdPct: number;
}

export interface SeatSummary {
  latest: { date: string; short: number; long: number; net: number; netShort: number; netWan: number };
  peakShort: { value: number; wan: number; date: string };
  peakNet: { value: number; wan: number; date: string };
  ratioMedian: number;
  yearlyPeaks: { year: number; value: number; wan: number; date: string }[];
}

export interface SeatSeries {
  dates: string[];
  price: number[];
  net: number[];
  d20: (number | null)[];
  spd: (number | null)[];
  lvl: (number | null)[];
  future20: (number | null)[];
  past20: (number | null)[];
  state: (number | null)[];
  mainContract: string[];
}

export interface SeatStructure {
  monthly: { month: string; short: number; long: number; net: number }[];
  weekly: { dates: string[]; f01: number[]; f05: number[]; f09: number[]; other: number[]; total: number[] };
  stallRanges: { start: string; end: string }[];
}

export interface SeatStateStat {
  key: number;
  label: string;
  shortLabel: string;
  days: number;
  segments: number | null;
  avgFuture20: number | null;
  winRate: number | null;
  desc: string;
}

export interface SeatCurrent {
  date: string;
  price: number;
  net: number;
  netWan: number;
  d20: number;
  d20Wan: number;
  lvl: number;
  lvlPct: number;
  spd: number;
  spdPct: number;
  stateKey: number;
  stateLabel: string;
  stateShort: string;
  stateDesc: string;
  short: number;
  long: number;
}

export interface SeatPatterns {
  corr: { d20Past20: number; d20Future20: number };
  quantileGroups: { label: string; key: number; n: number; past20: number; future20: number }[];
  states: SeatStateStat[];
  baseline: { n: number; avgFuture20: number };
  current: SeatCurrent;
}

export interface SeatContract05 {
  sym: string;
  startDate: string | null;
  peakDate: string;
  peakShort: number;
  peakShortWan: number;
  buildPct: number | null;
  afterPct: number | null;
  isCurrent: boolean;
  lastDate: string;
  lastClose: number | null;
}

export interface SeatContractRow {
  contract: string;
  firstDate: string;
  lastDate: string;
  days: number;
  lastShort: number | null;
  lastLong: number | null;
  lastNet: number | null;
  peakShort: number;
  peakShortDate: string;
  peakShortWan: number;
  buildPct: number | null;
  afterPct: number | null;
  isMainEver: number;
}

export interface SeatShare {
  dates: string[];
  series: { sym: string; values: (number | null)[] }[];
}

export interface DceSeatResearchData {
  fetch_date: string;
  updated_at: string;
  source: string;
  sample: SeatSample;
  highlight: SeatHighlight;
  summary: SeatSummary;
  series: SeatSeries;
  structure: SeatStructure;
  patterns: SeatPatterns;
  contracts05: SeatContract05[];
  mainStats: { count: number; buildAvg: number; buildUpRate: number; afterAvg: number; afterUpRate: number; members: string[] };
  share: SeatShare;
  y2705Series: { dates: string[]; price: number[]; net: (number | null)[]; short: (number | null)[] };
  contracts: SeatContractRow[];
  stateNames?: Record<string, { label: string; shortLabel: string; desc: string }>;
}

export const SEAT_RED = "#C0392B";
export const SEAT_GREEN = "#2E8B57";
export const SEAT_BLUE = "#2E5AAC";
export const SEAT_AMBER = "#E08214";
