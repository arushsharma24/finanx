import { expect, it } from "vitest";

import type { ImportPreviewRow } from "./import";
import { rangeGaps, reconcileStatement, statementRange, type LedgerEvidence } from "./reconciliation";
import { findScopedTypeRule, scopedPayee } from "./scoped-type-rules";
import type { ScopedTypeRule } from "@prisma/client";

const date = new Date("2026-11-02");
const range = { start: "2026-01-01", end: "2026-12-31" };
const row = (normalizedDescription: string, amount = 100) => ({
  normalizedDescription, rawDescription: normalizedDescription, date: date.toISOString(), amount, direction: "outflow"
}) as ImportPreviewRow;
const existing = (id: string, normalizedDescription: string, amount = 100): LedgerEvidence =>
  ({ id, date, amount, direction: "outflow", rawDescription: normalizedDescription, normalizedDescription });

it("matches repeated purchases one for one and keeps extra and ledger-only occurrences", () => {
  const ledger = [existing("1", "cafe"), existing("2", "cafe"), existing("3", "old entry", 800)];
  const result = reconcileStatement([row("cafe"), row("cafe"), row("cafe")], ledger, range);
  expect(result.rows.map((entry) => entry.transactionId ?? entry.status)).toEqual(["1", "2", "new"]);
  expect(result.ledgerOnly).toEqual(["3"]);
  const repeated = reconcileStatement([row("cafe"), row("cafe"), row("cafe")], [...ledger, existing("4", "cafe")], range);
  expect(repeated.rows.map((entry) => entry.transactionId)).toEqual(["1", "2", "4"]);
});

it("uses references and remembered confirmations while keeping ambiguous descriptions out of new rows", () => {
  const ledger = [existing("1", "cafe ref abc123456"), existing("2", "another statement description")];
  const rows = [row("card cafe ref abc123456"), row("renamed merchant")];
  const initial = reconcileStatement(rows, ledger, range);
  expect(reconcileStatement(rows, ledger).rows[1].status).toBe("ambiguous");
  expect(initial.rows).toEqual([
    { status: "matched", transactionId: "1", reason: "reference" },
    { status: "ambiguous", candidates: ["2"] }
  ]);
  const confirmed = reconcileStatement(rows, ledger, range, { 1: "2" });
  expect(confirmed.rows[1]).toEqual({ status: "matched", transactionId: "2", reason: "confirmed" });
  expect(reconcileStatement(rows, ledger, range, {}, [{ transactionId: "2", normalizedDescription: "renamed merchant" }]).rows[1])
    .toEqual(confirmed.rows[1]);
  const duplicateChoice = reconcileStatement([row("a"), row("b")], [existing("2", "different")], range, { 0: "2", 1: "2" });
  expect(duplicateChoice.rows[1].status).toBe("ambiguous");
});

it("reports gaps between explicit statement ranges", () => {
  expect(statementRange("2026-11-31", "2026-12-31")).toBeNull();
  expect(rangeGaps("2026-11-01", "2026-11-30", [
    { start: "2026-10-29", end: "2026-11-10" },
    { start: "2026-11-12", end: "2026-12-04" }
  ])).toEqual([{ start: "2026-11-11", end: "2026-11-11" }]);
});

it("matches recurring type rules by payee, account and direction and preserves manual decisions", () => {
  const rule = { id: "rule", accountId: "bank", direction: "inflow", type: "income", payee: "monthly studio" } as ScopedTypeRule;
  const credit = { accountId: "bank", direction: "inflow", type: "unknown", normalizedDescription: "upi monthly studio 123456789" } as const;
  expect(findScopedTypeRule(credit, [rule])).toBe(rule);
  expect(findScopedTypeRule({ ...credit, accountId: "other" }, [rule])).toBeNull();
  expect(findScopedTypeRule({ ...credit, direction: "outflow" }, [rule])).toBeNull();
  expect(findScopedTypeRule({ ...credit, typeDecision: "manual" }, [rule])).toBeNull();
  expect(scopedPayee("upi transfer ref 12345678")).toBeNull();
});
