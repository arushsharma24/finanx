import type {
  Account,
  Category,
  ConfidenceLevel,
  MonthlyAdjustment,
  SharedAdjustment,
  Transaction,
  TransactionDirection,
  TransactionType
} from "@prisma/client";

export type ReportingPeriod = {
  startDate: Date;
  endDate: Date;
  label: string;
};

export type NormalizedCandidateTransaction = {
  date: Date;
  amount: number;
  direction: TransactionDirection;
  rawDescription: string;
  merchantName?: string | null;
  normalizedDescription: string;
  type: TransactionType;
  confidence: ConfidenceLevel;
};

export type TransactionWithRelations = Transaction & {
  account: Account;
  category: Category | null;
};

export type SummaryInput = {
  transactions: TransactionWithRelations[];
  sharedAdjustments: SharedAdjustment[];
  monthlyAdjustments: MonthlyAdjustment[];
};

export type MonthlySummary = {
  incomeTotal: number;
  expenseTotal: number;
  investmentTotal: number;
  transferTotal: number;
  reimbursementTotal: number;
  refundTotal: number;
  sharedAdjustmentTotal: number;
  leftover: number;
  savingsRate: number;
  creditCardSpend: number;
  upiBankSpend: number;
};

export type CategorySpendRow = {
  categoryId: string;
  categoryName: string;
  amount: number;
  expectedAmount: number;
  difference: number;
};

export type MonthlyInsight = {
  id: string;
  title: string;
  detail: string;
};
