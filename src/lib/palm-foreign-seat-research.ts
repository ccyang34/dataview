/** 棕榈油外资席位（摩根大通 / 高盛）持仓与价格关系研究（与 scripts/update-palm-foreign-seat-research.mjs 输出一致） */

export interface PalmMemberMeta {
  name: string;
  aliases: string[];
}

export interface PalmSample {
  start: string;
  end: string;
  contracts: number;
  contractDays: number;
  posRowsTotal: number;
  tradingDays: number;
  daysWithAll3: number;
  oiCoverageLatestPct: number | null;
  oiCoverageAvgPct: number | null;
  volCoverageLatestPct: number | null;
}

export interface PalmHighlight {
  date: string;
  jpmNetShortWan: number;
  gsNetShortWan: number;
  combinedNetShortWan: number;
  combinedShareShortPct: number;
  jpmLvlPct: number | null;
  gsLvlPct: number | null;
}

export interface PalmCurrentMember {
  long: number;
  short: number;
  netShort: number;
  netShortWan: number;
  d1: number;
  d5: number;
  d20: number;
  d1Wan: number;
  d5Wan: number;
  d20Wan: number;
  lvlPct: number | null;
  lvlPctFull: number;
  d20Pct120: number | null;
  shareShortPct: number;
  shareLongPct: number;
  longWan: number;
  shortWan: number;
}

export interface PalmCurrent {
  date: string;
  main: string;
  price: number;
  oi: number | null;
  ret1: number | null;
  p5: number | null;
  p20: number | null;
  members: Record<"jpm" | "gs" | "ubs" | "cofco", PalmCurrentMember>;
}

export interface PalmMemberSummary {
  peakNetShort: number;
  peakNetShortWan: number;
  peakNetShortDate: string;
  peakShort: number;
  peakShortWan: number;
  peakShortDate: string;
  avgNetShortWan: number;
  activeDays: number;
  firstDate: string | null;
}

export interface PalmSummary {
  members: Record<"jpm" | "gs" | "ubs" | "cofco", PalmMemberSummary>;
  combined: {
    latestNetShortWan: number;
    latestShareShortPct: number;
    peakNetShortWan: number;
    peakNetShortDate: string;
  };
}

export interface PalmLeadLag {
  lag: number;
  corr: number | null;
  n: number;
}

export interface PalmShortCorr {
  levelP20: number | null;
  levelF20: number | null;
  d5P5: number | null;
  d20P20: number | null;
  d20F20: number | null;
  n: { d5P5: number; d20P20: number };
}

export interface PalmCorr {
  levelPrice: number | null;
  levelP20: number | null;
  levelF20: number | null;
  d1Ret1: number | null;
  d5P5: number | null;
  d5F5: number | null;
  d20P20: number | null;
  d20F20: number | null;
  n: { d20P20: number; d20F20: number };
  short: PalmShortCorr;
  leadLag: PalmLeadLag[];
}

export interface PalmYearlyRow {
  year: string;
  jpm: { p20: number | null; f20: number | null; n: number };
  gs: { p20: number | null; f20: number | null; n: number };
  cofco: { p20: number | null; f20: number | null; n: number };
}

export interface PalmGroup {
  key: number;
  label: string;
  n: number;
  past20: number | null;
  future20: number | null;
  winRate: number | null;
  avgD20Wan: number | null;
  cutUpper: number | null;
}

export interface PalmZoneStat {
  days: number;
  avgFuture20: number | null;
  winRate: number | null;
}

export interface PalmLevelZones {
  high: PalmZoneStat;
  low: PalmZoneStat;
  baseline: PalmZoneStat;
}

export interface PalmLatestContract {
  contract: string;
  date: string;
  jpm_long: number;
  jpm_short: number;
  gs_long: number;
  gs_short: number;
  cofco_long: number;
  cofco_short: number;
  top20_long: number;
  top20_short: number;
  jpm_short_share_pct: number | null;
  gs_short_share_pct: number | null;
}

export interface PalmYearAvg {
  year: string;
  n: number;
  price: number;
  jpm_netWan: number | null;
  gs_netWan: number | null;
  cofco_netWan: number | null;
}

export interface PalmMemberHistory {
  long: number[];
  short: number[];
  net: number[];
  netWan: (number | null)[];
  d1: (number | null)[];
  d5: (number | null)[];
  d20: (number | null)[];
  d20Wan: (number | null)[];
  shareS: (number | null)[];
}

export interface PalmHistory {
  dates: string[];
  main: string[];
  price: number[];
  oi: (number | null)[];
  ret1: (number | null)[];
  p20: (number | null)[];
  f20: (number | null)[];
  jpm: PalmMemberHistory;
  gs: PalmMemberHistory;
  cofco: PalmMemberHistory;
  ubs: PalmMemberHistory;
}

export interface PalmRenameNote {
  member: string;
  text: string;
}

export interface PalmRolling {
  dates: string[];
  jpm: (number | null)[];
  gs: (number | null)[];
  cofco: (number | null)[];
}

export interface PalmBandStat {
  n: number;
  avgF20: number | null;
  absF20: number | null;
  medAbsF20: number | null;
  er20: number | null;
  winRate: number | null;
  /** 同一分区内过去 20 日平均涨跌（%），用于说明偏离是同步/滞后于价格 */
  avgPast20?: number | null;
}

export interface PalmBandTier extends PalmBandStat {
  key: string;
  label: string;
}

export interface PalmBandZone extends PalmBandStat {
  key: "above" | "inside" | "below" | string;
  label: string;
}

export interface PalmBandHorizonBlock {
  n: number;
  avgF: number | null;
  absF: number | null;
  er: number | null;
  winRate: number | null;
}

export interface PalmBandHorizon {
  h: number;
  above: PalmBandHorizonBlock;
  below: PalmBandHorizonBlock;
  calm: PalmBandHorizonBlock;
}

export interface PalmBandBootBlock {
  diff: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  nExtreme: number;
  nCalm: number;
}

export interface PalmBandOffset {
  usable: number;
  absHigher: number;
  erHigher: number;
}

export interface PalmBandEpisodes {
  days: number;
  episodes: number;
}

export interface PalmBandLatest {
  date: string;
  short: number | null;
  mid: number | null;
  upper: number | null;
  lower: number | null;
  z: number | null;
  zone: "above" | "inside" | "below";
}

export interface PalmBandMember {
  key: "jpm" | "gs" | "comb";
  name: string;
  latest: PalmBandLatest;
  tiers: PalmBandTier[];
  zones: { above: PalmBandZone; inside: PalmBandZone; below: PalmBandZone };
  horizons: PalmBandHorizon[];
  bootstrap: {
    ext: { abs: PalmBandBootBlock; er: PalmBandBootBlock };
    above: { abs: PalmBandBootBlock; er: PalmBandBootBlock };
    below: { abs: PalmBandBootBlock; er: PalmBandBootBlock };
  };
  offsets: { ext: PalmBandOffset; above: PalmBandOffset; below: PalmBandOffset };
  episodes: { above2: PalmBandEpisodes; below2: PalmBandEpisodes; extreme2: PalmBandEpisodes };
}

export interface PalmBandWindowRow {
  above: PalmBandStat;
  below: PalmBandStat;
  calm: PalmBandStat;
}

export interface PalmBandRobustness {
  window: number;
  jpm: PalmBandWindowRow;
  gs: PalmBandWindowRow;
  comb: PalmBandWindowRow;
}

export interface PalmDeviationSeries {
  dates: string[];
  jpm_short: (number | null)[];
  jpm_mid: (number | null)[];
  jpm_upper: (number | null)[];
  jpm_lower: (number | null)[];
  jpm_z: (number | null)[];
  gs_short: (number | null)[];
  gs_mid: (number | null)[];
  gs_upper: (number | null)[];
  gs_lower: (number | null)[];
  gs_z: (number | null)[];
  comb_short: (number | null)[];
  comb_mid: (number | null)[];
  comb_upper: (number | null)[];
  comb_lower: (number | null)[];
  comb_z: (number | null)[];
  fwdAbs20: (number | null)[];
  er20: (number | null)[];
}

/** 空仓数量偏离度：中轨=过去 N 日均值，上下轨=中轨 ± 2σ（布林带口径） */
export interface PalmDeviation {
  subject: string;
  unit: string;
  k: number;
  window: number;
  windows: number[];
  horizon: number;
  horizons: number[];
  blockLen: number;
  bootstrapB: number;
  baseline: PalmBandStat;
  members: Record<"jpm" | "gs" | "comb", PalmBandMember>;
  robustness: PalmBandRobustness[];
  series: PalmDeviationSeries;
}

export interface PalmForeignSeatData {
  fetch_date: string;
  updated_at: string;
  source: string;
  members: Record<"jpm" | "gs" | "ubs" | "cofco", PalmMemberMeta>;
  sample: PalmSample;
  highlight: PalmHighlight;
  summary: PalmSummary;
  current: PalmCurrent;
  correlations: Record<"jpm" | "gs" | "cofco", PalmCorr>;
  rolling: PalmRolling;
  yearly: PalmYearlyRow[];
  groups: Record<"jpm" | "gs" | "cofco", PalmGroup[]>;
  deviation: PalmDeviation;
  levelZones: Record<"jpm" | "gs" | "cofco", PalmLevelZones>;
  latestContracts: PalmLatestContract[];
  yearAvg: PalmYearAvg[];
  history: PalmHistory;
  renameNotes: PalmRenameNote[];
}

/** 配色：摩根深红、高盛金、中粮蓝 */
export const PALM_JPM = "#C0392B";
export const PALM_GS = "#C99700";
export const PALM_COFCO = "#2E5AAC";
export const PALM_GREEN = "#2E8B57";
