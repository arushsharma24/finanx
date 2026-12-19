export const importMappingFields = ["date", "description", "debit", "credit", "amount", "direction", "investmentActivity"] as const;

export type ImportColumnMapping = {
  date?: string;
  description?: string;
  debit?: string;
  credit?: string;
  amount?: string;
  direction?: string;
  investmentActivity?: string;
  positiveIsCredit?: boolean;
  dateOrder?: "DMY" | "MDY";
};
