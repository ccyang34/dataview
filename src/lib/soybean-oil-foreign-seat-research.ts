/** 豆油外资席位（摩根大通 / 高盛）持仓与价格关系研究（与 scripts/update-soybean-oil-foreign-seat-research.mjs 输出一致） */

export interface SoyMemberMeta {
  name: string;
  aliases: string[];
}

export interface SoySample {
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

export interface SoyHighlight {
  date: string;
  jpmNetShortWan: number;
  gsNetShortWan: number;
  combinedNetShortWan: number;
  combinedShareShortPct: number;
  jpmLvlPct: number | null;
  gsLvlPct: number | null;
}

export interface SoyCurrentMember {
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

export interface SoyCurrent {
  date: string;
  main: string;
  price: number;
  oi: number | null;
  ret1: number | null;
  p5: number | null;
  p20: number | null;
  members: Record<"jpm" | "gs" | "ubs" | "cofco", SoyCurrentMember>;
}

export interface SoyMemberSummary {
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

export interface SoySummary {
  members: Record<"jpm" | "gs" | "ubs" | "cofco", SoyMemberSummary>;
  combined: {
    latestNetShortWan: number;
    latestShareShortPct: number;
    peakNetShortWan: number;
    peakNetShortDate: string;
  };
}

export interface SoyLeadLag {
  lag: number;
  corr: number | null;
  n: number;
}

export interface SoyShortCorr {
  levelP20: number | null;
  levelF20: number | null;
  d5P5: number | null;
  d20P20: number | null;
  d20F20: number | null;
  n: { d5P5: number; d20P20: number };
}

export interface SoyCorr {
  levelPrice: number | null;
  levelP20: number | null;
  levelF20: number | null;
  d1Ret1: number | null;
  d5P5: number | null;
  d5F5: number | null;
  d20P20: number | null;
  d20F20: number | null;
  n: { d20P20: number; d20F20: number };
  short: SoyShortCorr;
  leadLag: SoyLeadLag[];
}

export interface SoyYearlyRow {
  year: string;
  jpm: { p20: number | null; f20: number | null; n: number };
  gs: { p20: number | null; f20: number | null; n: number };
  cofco: { p20: number | null; f20: number | null; n: number };
}

export interface SoyGroup {
  key: number;
  label: string;
  n: number;
  past20: number | null;
  future20: number | null;
  winRate: number | null;
  avgD20Wan: number | null;
  cutUpper: number | null;
}

export interface SoyZoneStat {
  days: number;
  avgFuture20: number | null;
  winRate: number | null;
}

export interface SoyLevelZones {
  high: SoyZoneStat;
  low: SoyZoneStat;
  baseline: SoyZoneStat;
}

export interface SoyLatestContract {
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

export interface SoyYearAvg {
  year: string;
  n: number;
  price: number;
  jpm_netWan: number | null;
  gs_netWan: number | null;
  cofco_netWan: number | null;
}

export interface SoyMemberHistory {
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

export interface SoyHistory {
  dates: string[];
  main: string[];
  price: number[];
  oi: (number | null)[];
  ret1: (number | null)[];
  p20: (number | null)[];
  f20: (number | null)[];
  jpm: SoyMemberHistory;
  gs: SoyMemberHistory;
  cofco: SoyMemberHistory;
  ubs: SoyMemberHistory;
}

export interface SoyRenameNote {
  member: string;
  text: string;
}

export interface SoyRolling {
  dates: string[];
  jpm: (number | null)[];
  gs: (number | null)[];
  cofco: (number | null)[];
}

export interface SoyBandStat {
  n: number;
  avgF20: number | null;
  absF20: number | null;
  medAbsF20: number | null;
  er20: number | null;
  winRate: number | null;
  /** 同一分区内过去 20 日平均涨跌（%），用于说明偏离是同步/滞后于价格 */
  avgPast20?: number | null;
}

export interface SoyBandTier extends SoyBandStat {
  key: string;
  label: string;
}

export interface SoyBandZone extends SoyBandStat {
  key: "above" | "inside" | "below" | string;
  label: string;
}

export interface SoyBandHorizonBlock {
  n: number;
  avgF: number | null;
  absF: number | null;
  er: number | null;
  winRate: number | null;
}

export interface SoyBandHorizon {
  h: number;
  above: SoyBandHorizonBlock;
  below: SoyBandHorizonBlock;
  calm: SoyBandHorizonBlock;
}

export interface SoyBandBootBlock {
  diff: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  nExtreme: number;
  nCalm: number;
}

export interface SoyBandOffset {
  usable: number;
  absHigher: number;
  erHigher: number;
}

export interface SoyBandEpisodes {
  days: number;
  episodes: number;
}

export interface SoyBandLatest {
  date: string;
  net: number | null;
  mid: number | null;
  upper: number | null;
  lower: number | null;
  z: number | null;
  zone: "above" | "inside" | "below";
}

export interface SoyBandMember {
  key: "jpm" | "gs" | "comb";
  name: string;
  latest: SoyBandLatest;
  tiers: SoyBandTier[];
  zones: { above: SoyBandZone; inside: SoyBandZone; below: SoyBandZone };
  horizons: SoyBandHorizon[];
  bootstrap: {
    ext: { abs: SoyBandBootBlock; er: SoyBandBootBlock };
    above: { abs: SoyBandBootBlock; er: SoyBandBootBlock };
    below: { abs: SoyBandBootBlock; er: SoyBandBootBlock };
  };
  offsets: { ext: SoyBandOffset; above: SoyBandOffset; below: SoyBandOffset };
  episodes: { above2: SoyBandEpisodes; below2: SoyBandEpisodes; extreme2: SoyBandEpisodes };
}

export interface SoyBandWindowRow {
  above: SoyBandStat;
  below: SoyBandStat;
  calm: SoyBandStat;
}

export interface SoyBandRobustness {
  window: number;
  jpm: SoyBandWindowRow;
  gs: SoyBandWindowRow;
  comb: SoyBandWindowRow;
}

export interface SoyDeviationSeries {
  dates: string[];
  jpm_net: (number | null)[];
  jpm_mid: (number | null)[];
  jpm_upper: (number | null)[];
  jpm_lower: (number | null)[];
  jpm_z: (number | null)[];
  gs_net: (number | null)[];
  gs_mid: (number | null)[];
  gs_upper: (number | null)[];
  gs_lower: (number | null)[];
  gs_z: (number | null)[];
  comb_net: (number | null)[];
  comb_mid: (number | null)[];
  comb_upper: (number | null)[];
  comb_lower: (number | null)[];
  comb_z: (number | null)[];
  fwdAbs20: (number | null)[];
  er20: (number | null)[];
}

/** 净空单偏离度：中轨=过去 N 日均值，上下轨=中轨 ± 2σ（布林带口径） */
export interface SoyDeviation {
  subject: string;
  unit: string;
  k: number;
  window: number;
  windows: number[];
  horizon: number;
  horizons: number[];
  blockLen: number;
  bootstrapB: number;
  baseline: SoyBandStat;
  members: Record<"jpm" | "gs" | "comb", SoyBandMember>;
  robustness: SoyBandRobustness[];
  series: SoyDeviationSeries;
}

export interface SoyForeignSeatData {
  fetch_date: string;
  updated_at: string;
  source: string;
  members: Record<"jpm" | "gs" | "ubs" | "cofco", SoyMemberMeta>;
  sample: SoySample;
  highlight: SoyHighlight;
  summary: SoySummary;
  current: SoyCurrent;
  correlations: Record<"jpm" | "gs" | "cofco", SoyCorr>;
  rolling: SoyRolling;
  yearly: SoyYearlyRow[];
  groups: Record<"jpm" | "gs" | "cofco", SoyGroup[]>;
  deviation: SoyDeviation;
  levelZones: Record<"jpm" | "gs" | "cofco", SoyLevelZones>;
  latestContracts: SoyLatestContract[];
  yearAvg: SoyYearAvg[];
  history: SoyHistory;
  renameNotes: SoyRenameNote[];
}

/** 配色：摩根深红、高盛金、中粮蓝 */
export const SOY_JPM = "#C0392B";
export const SOY_GS = "#C99700";
export const SOY_COFCO = "#2E5AAC";
export const SOY_GREEN = "#2E8B57";
