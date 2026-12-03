// GS-801 Identifying Industries drill: nine unlabeled common-size statements, (A) to (I), and nine industries to match.
// The figures are rounded public-record benchmarks for each industry's typical structure (sector-level shapes, not
// any one company's filing; verify before reuse). Pure data: no React, DOM or storage.

export const INDUSTRY_IDS = [
  "commercial_bank", "branded_cpg", "supermarket", "steel_minimill", "internet_search", "automaker_finance", "global_pharma", "semiconductor", "airline",
] as const;
export type IndustryId = (typeof INDUSTRY_IDS)[number];
export const isIndustryId = (v: unknown): v is IndustryId => typeof v === "string" && (INDUSTRY_IDS as readonly string[]).includes(v);

export const INDUSTRY_LABEL: Record<IndustryId, string> = {
  commercial_bank: "Commercial bank",
  branded_cpg: "Branded confectionery / CPG",
  supermarket: "Supermarket",
  steel_minimill: "Steel mini-mill",
  internet_search: "Internet search and ads",
  automaker_finance: "Automaker with a finance arm",
  global_pharma: "Global pharma",
  semiconductor: "Semiconductor",
  airline: "Commercial airline",
};

export const COLUMN_IDS = ["A", "B", "C", "D", "E", "F", "G", "H", "I"] as const;
export type ColumnId = (typeof COLUMN_IDS)[number];
export const isColumnId = (v: unknown): v is ColumnId => typeof v === "string" && (COLUMN_IDS as readonly string[]).includes(v);

/** Common-size rows: balance sheet as % of total assets, income statement as % of revenue. */
export const BALANCE_ROWS = [
  "Cash and securities", "Receivables and loans", "Inventory", "Property, plant and equipment", "Intangibles and other",
  "Current liabilities and deposits", "Long-term debt", "Other liabilities", "Shareholders' equity",
] as const;
export const INCOME_ROWS = ["Cost of revenue", "Selling, general and admin", "Research and development", "Operating income", "Net income"] as const;

export interface LineupColumn {
  id: ColumnId;
  industryId: IndustryId;
  /** Nine values in BALANCE_ROWS order; assets sum to 100 and so do liabilities plus equity. */
  balance: readonly number[];
  /** Five values in INCOME_ROWS order. */
  income: readonly number[];
  assetTurnover: number;
  /** The Financial Signature Key line shown once the drill is solved. */
  signature: string;
}

export const LINEUP_SOURCE = "Public-record benchmark: rounded sector shapes from annual filings; verify before reuse.";

export const LINEUP: readonly LineupColumn[] = [
  { id: "A", industryId: "semiconductor", balance: [30, 8, 10, 40, 12, 12, 10, 6, 72], income: [45, 10, 20, 25, 21], assetTurnover: 0.6,
    signature: "Fabs dominate assets, R&D near a fifth of revenue and a fat operating margin on almost no debt." },
  { id: "B", industryId: "supermarket", balance: [5, 3, 25, 50, 17, 35, 20, 10, 35], income: [74, 22, 0, 3.5, 2], assetTurnover: 2.8,
    signature: "Inventory and stores are the assets; razor-thin margins live on the highest asset turnover in the set." },
  { id: "C", industryId: "commercial_bank", balance: [25, 60, 0, 1, 14, 75, 10, 5, 10], income: [25, 40, 0, 30, 22], assetTurnover: 0.06,
    signature: "Loans are the assets and deposits the liabilities; equity near a tenth and turnover near zero." },
  { id: "D", industryId: "global_pharma", balance: [15, 10, 6, 12, 57, 18, 25, 17, 40], income: [28, 30, 18, 24, 18], assetTurnover: 0.45,
    signature: "Acquired intangibles swamp the balance sheet; low cost of goods pays for heavy selling and R&D." },
  { id: "E", industryId: "steel_minimill", balance: [15, 15, 20, 40, 10, 12, 18, 10, 60], income: [82, 5, 0, 12, 9], assetTurnover: 1.3,
    signature: "Mills and scrap inventory, cost of goods above four fifths of revenue and almost no overhead or R&D." },
  { id: "F", industryId: "internet_search", balance: [40, 12, 0, 25, 23, 15, 5, 8, 72], income: [43, 20, 15, 27, 23], assetTurnover: 0.65,
    signature: "A cash pile, no inventory, data centers as the plant and an operating margin above a quarter." },
  { id: "G", industryId: "branded_cpg", balance: [5, 8, 10, 20, 57, 22, 25, 18, 35], income: [60, 25, 1, 15, 10], assetTurnover: 0.7,
    signature: "Brands carried as goodwill, a quarter of revenue spent selling and steady mid-teens operating margins." },
  { id: "H", industryId: "automaker_finance", balance: [12, 45, 6, 20, 17, 30, 45, 15, 10], income: [85, 8, 4, 4, 3], assetTurnover: 0.6,
    signature: "Finance receivables bloat assets and debt together, so equity is thin and margins are low." },
  { id: "I", industryId: "airline", balance: [15, 4, 2, 55, 24, 30, 30, 25, 15], income: [75, 10, 0, 8, 5], assetTurnover: 0.8,
    signature: "Aircraft are the assets; tickets sold ahead sit in current liabilities and leases in other liabilities." },
];

/** The answer for one column. */
export const answerOf = (col: ColumnId): IndustryId => (LINEUP.find((c) => c.id === col) as LineupColumn).industryId;

/** Concepts the drill credits when solved. */
export const LINEUP_CONCEPT_IDS = ["a500-12-ratios-dupont", "a500-04-balance-sheet-working-capital", "a500-16-forensic-distress-manipulation-scores"] as const;
export const LINEUP_XP = 150;
export const LINEUP_GROUP_SIZE = 3;
