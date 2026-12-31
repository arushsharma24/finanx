import { z } from "zod";

export const portfolioColumns = {
  date: "Date",
  instrument: "Symbol or fund",
  action: "Action",
  units: "Units",
  price: "Unit price / NAV",
  usdInr: "INR per USD",
  reference: "Trade ID",
  currency: "Currency"
};

export type PortfolioColumn = keyof typeof portfolioColumns;

const column = z.number().int().min(0).max(16383).optional();
export const portfolioMapping = z.object({
  date: column, instrument: column, action: column, units: column,
  price: column, usdInr: column, reference: column, currency: column
}).strict().refine(mapping => {
  const used = Object.values(mapping).filter(value => value !== undefined);
  return new Set(used).size === used.length;
}, "Use each worksheet column at most once.");

export const portfolioLayout = z.object({
  sheet: z.string().min(1).max(100),
  headerRow: z.number().int().min(1).max(5020).optional(),
  lastRow: z.number().int().min(1).max(5020).optional(),
  stopAt: z.string().trim().max(160).optional(),
  mapping: portfolioMapping.optional()
}).strict();

export type PortfolioLayout = z.infer<typeof portfolioLayout>;
export type PortfolioMapping = z.infer<typeof portfolioMapping>;
export type PortfolioLayoutDraft = {
  sheets: string[];
  sheet: string;
  headerRow?: number;
  lastRow?: number;
  stopAt: string;
  columns: { index: number; label: string }[];
  mapping: PortfolioMapping;
  saved: boolean;
  unmatched: boolean;
};
