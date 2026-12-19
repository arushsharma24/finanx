import { expect, it } from "vitest";

import { matchPdfIssuer, maskedStatementEndings, suggestStatementAccount, type StatementAccount } from "./statement-account-match";

const accounts: StatementAccount[] = [
  { id: "rupay", name: "HDFC RuPay", institution: "HDFC", type: "credit_card", last4: "6914" },
  { id: "amazon", name: "Amazon ICICI Credit Card", institution: "ICICI", type: "credit_card", last4: "2003" },
  { id: "combined", name: "ICICI Credit Cards", institution: "ICICI", type: "credit_card", last4: null },
  { id: "bank", name: "HDFC Checking Account", institution: "HDFC", type: "bank_account", last4: "4321" }
];

it("matches masked account numbers and distinctive filename details", () => {
  expect(maskedStatementEndings("Card No: 6530 29XX XXXX 6914")).toEqual(["6914"]);
  expect(suggestStatementAccount("statement.CSV", accounts, ["6914"], [])?.accountId).toBe("rupay");
  expect(suggestStatementAccount("Dec_2026_ICICI_AmazonCreditCardStatement.CSV", accounts, [], [])?.accountId).toBe("amazon");
  expect(suggestStatementAccount("Dec2026_ICICI_CCs_combined.pdf", accounts, ["7001", "7002"], [])?.accountId).toBe("combined");
});

it("leaves ambiguous statements and layouts unassigned and filters PDF accounts", () => {
  expect(suggestStatementAccount("ICICI_credit_card.pdf", accounts, [], [])).toBeUndefined();
  expect(suggestStatementAccount("untitled.pdf", accounts, ["2003", "6914"], [])).toBeUndefined();
  expect(suggestStatementAccount("statement.csv", accounts, [], ["rupay", "bank"])).toBeUndefined();
  expect(suggestStatementAccount("statement.csv", accounts, [], ["bank"])?.accountId).toBe("bank");
  expect(suggestStatementAccount("statement.pdf", accounts, ["4321"], [])).toBeUndefined();
});

it("uses PDF issuer to narrow eligible cards without guessing among multiple cards", () => {
  expect(matchPdfIssuer("HDFC Bank", accounts, [])?.accountId).toBe("rupay");
  expect(matchPdfIssuer("ICICI Bank", accounts, [])).toBeUndefined();
  expect(matchPdfIssuer("ICICI Bank", accounts, ["2003"])?.accountId).toBe("amazon");
  expect(matchPdfIssuer("ICICI Bank", accounts, ["6914"])).toBeUndefined();
  expect(matchPdfIssuer("ICICI Bank", accounts, ["2003", "7001"])).toBeUndefined();
});
