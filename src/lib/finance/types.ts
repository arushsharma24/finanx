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

export type TransactionWithRelations = Omit<Transaction, "typeDecision" | "investmentDestination" | "isOneOff" | "refundExpenseId"> & Pick<Partial<Transaction>, "typeDecision" | "investmentDestination" | "isOneOff" | "refundExpenseId"> & {
  account: Account;
  category: Category | null;
  splitSettlements?: TransactionWithRelations[];
  settledExpense?: (Pick<Transaction, "type" | "categoryId" | "isShared" | "personalShareAmount" | "excludeFromSpending">
    & { date?: Date; account: Pick<Account, "type">; category?: Pick<Category, "name"> | null; merchantName?: string | null; isOneOff?: boolean }) | null;
};

export type SummaryInput = {
  transactions: TransactionWithRelations[];
  sharedAdjustments: SharedAdjustment[];
  monthlyAdjustments: MonthlyAdjustment[];
};

export type MonthlySummary = {
  earnedTotal: number;
  incomeTotal: number;
  expenseTotal: number;
  investmentTotal: number;
  investmentWithdrawals: number;
  sourceReconciliation: number;
  transferTotal: number;
  reimbursementTotal: number;
  refundTotal: number;
  sharedAdjustmentTotal: number;
  leftover: number;
  savingsRate: number;
  creditCardSpend: number;
  upiBankSpend: number;
  splitSettlementTotal: number;
};

export type CategoryRef = { id: string; parentCategoryId?: string | null };

export type CategorySpendRow = {
  categoryId: string;
  categoryName: string;
  amount: number;
  cardAmount: number;
  otherAmount: number;
  expectedAmount: number;
  hasExpected: boolean;
  difference: number;
  children?: CategorySpendRow[];
};

export type MonthlyInsight = {
  id: string;
  title: string;
  detail: string;
};
