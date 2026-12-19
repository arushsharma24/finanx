import { expect, it } from "vitest";

import { settlementPreview } from "./settlement-link";

const rent = {
  id: "rent", label: "Apartment rent", month: "2026-12", category: "Rent",
  alreadyAdjusted: false, remainingPaise: 2300000
};

function repayment() {
  const data = new FormData();
  data.set("type", "split_settlement");
  data.set("direction", "inflow");
  data.set("amount", "5500.25");
  data.set("date", "2027-01-03");
  data.set("settledExpenseId", rent.id);
  return data;
}

it("previews the remaining share after earlier repayments and preserves the cash month", () => {
  const data = repayment();
  const preview = settlementPreview(data, [rent]);
  expect(preview).toContain("Rent · 2026-12");
  expect(preview).toContain("17,499.75");
  expect(preview).toContain("2027-01");
  data.set("amount", "23001");
  expect(settlementPreview(data, [rent])).toContain("exceed");
  data.delete("settledExpenseId");
  expect(settlementPreview(data, [rent])).toContain("reduces spending in 2027-01");
});

it("previews exclusions and an existing personal share without double counting", () => {
  const data = repayment();
  expect(settlementPreview(data, [{ ...rent, alreadyAdjusted: true }])).toContain("won’t reduce spending again");
  data.set("excludeFromSpending", "on");
  expect(settlementPreview(data, [rent])).toContain("excluded");
  data.set("type", "income");
  expect(settlementPreview(data, [rent])).toBe("");
});
