import { expect, it } from "vitest";
import { mappingRequest, statementRequest } from "./import-assistant";

const headers = ["Posted", "Details", "Debit", "Credit", "Amount", "Direction", "Balance"];
const fields = { date: "Posted", description: "Details", debit: "Debit", credit: "Credit", amount: null, direction: null };

it("accepts distinct debit and credit columns or one transaction amount", () => {
  const { schema } = mappingRequest(headers);
  expect(schema.parse(fields)).toEqual({ date: "Posted", description: "Details", debit: "Debit", credit: "Credit" });
  expect(schema.parse({ ...fields, debit: null, credit: null, amount: "Amount", direction: "Direction" }))
    .toEqual({ date: "Posted", description: "Details", amount: "Amount", direction: "Direction" });
});

it("rejects invented, ambiguous, repeated or incomplete mappings and model-specified signs", () => {
  const { schema } = mappingRequest(headers);
  for (const change of [{ date: "Missing" }, { description: "Posted" }, { debit: null }, { debit: "Balance" }, { amount: "Amount" },
    { date: null }, { description: null }, { positiveIsCredit: true }, { direction: "Direction" }]) {
    expect(schema.safeParse({ ...fields, ...change }).success).toBe(false);
  }
  expect(mappingRequest([...headers, "Credit"]).schema.safeParse(fields).success).toBe(false);
});

it("requires issuer evidence in the PDF heading and rejects invented types", () => {
  const { schema } = statementRequest("Example Bank\nCredit Card Statement");
  expect(schema.safeParse({ issuer: "EXAMPLE BANK", type: "credit_card" }).success).toBe(true);
  expect(schema.safeParse({ issuer: null, type: "unknown" }).success).toBe(true);
  expect(schema.safeParse({ issuer: "Other Bank", type: "credit_card" }).success).toBe(false);
  expect(schema.safeParse({ issuer: "Example Bank", type: "investment" }).success).toBe(false);
});
