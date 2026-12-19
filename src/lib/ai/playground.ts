export const maxPromptBytes = 6000;
export const contextTokens = 8192;
export const outputTokens = 512;

export type LocalModel = { name: string; bytes: number };
export type Prompt = { prompt: string; json: boolean };
export type Completion = {
  content: string;
  truncated: boolean;
  totalMs: number;
  loadMs: number;
  inputTokens: number;
  outputTokens: number;
  tokensPerSecond: number | null;
  loadedBytes: number | null;
};

export type Sample = { choices?: string[]; title: string; prompt: string; expected: Record<string, string> };

export const samples: Sample[] = [
  {
    title: "Identify a statement",
    prompt: `Read the extracted PDF text below. Return a JSON object with "issuer" (bank name as printed), "type" (credit_card, savings or unknown) and "last4" (four digits as a string).

ICICI Bank
Credit Card Statement
Card No. XXXX XXXX XXXX 4729
Statement date 30 Nov 2026
Minimum amount due INR 850.00`,
    expected: { issuer: "ICICI Bank", type: "credit_card", last4: "4729" }
  },
  {
    title: "Map statement columns",
    prompt: `Choose column names for an import configuration. Return a JSON object with keys "date", "description", "debit" and "credit". Each value must be a column name copied from the header line. Prefer the transaction date. Never return transaction data.

Txn Date | Value Date | Narration | Withdrawal | Deposit | Balance
02/11/26 | 03/11/26 | UPI/CAFE | 150.00 | | 9850.00
04/11/26 | 04/11/26 | NEFT/SALARY | | 1000.00 | 10850.00`,
    expected: { date: "Txn Date", description: "Narration", debit: "Withdrawal", credit: "Deposit" }
  },
  {
    title: "Flag an ambiguous credit",
    prompt: `Decide how to treat this bank credit. Return a JSON object with "type" chosen from salary, refund, transfer or review. Choose review if the evidence does not establish the purpose.

05 Nov 2026   UPI/CR/82014931/ARUN   INR 3,000.00 CR`,
    expected: { type: "review" }
  }
];

export function checkOutput(content: string, expected?: Sample["expected"]) {
  try {
    const value = JSON.parse(content);
    const matches = expected && value !== null && typeof value === "object" && !Array.isArray(value)
      && Object.entries(expected).every(([key, answer]) => value[key] === answer);
    return { formatted: JSON.stringify(value, null, 2), valid: true, matches: Boolean(matches) };
  } catch {
    return { formatted: content, valid: false, matches: false };
  }
}
