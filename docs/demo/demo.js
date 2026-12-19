"use strict";

const bank = "Salary account";
const card = "Rewards card";
const rows = [
  ["2026-10-01", "Monthly salary", bank, "Salary", "Income", 82000],
  ["2026-10-02", "Oak Lane Apartments", bank, "Rent", "Expense", -22000],
  ["2026-10-05", "Broad Market Index Fund", bank, "Mutual funds", "Investment", -8000],
  ["2026-10-07", "Meadow Market", card, "Groceries", "Expense", -2940],
  ["2026-10-14", "Cedar Table", card, "Dining", "Expense", -1680],
  ["2026-10-20", "Metro card top-up", bank, "Transport", "Expense", -600],
  ["2026-10-24", "Harbor Books", card, "Shopping", "Expense", -950],
  ["2026-11-01", "Monthly salary", bank, "Salary", "Income", 82000],
  ["2026-11-02", "Oak Lane Apartments", bank, "Rent", "Expense", -22000],
  ["2026-11-04", "Annual bonus", bank, "Bonus", "Income", 12000],
  ["2026-11-05", "Broad Market Index Fund", bank, "Mutual funds", "Investment", -8000],
  ["2026-11-06", "Meadow Market", card, "Groceries", "Expense", -3210],
  ["2026-11-08", "Rewards card repayment", bank, "Uncategorized", "Expense", -5570, "repayment"],
  ["2026-11-08", "Payment received", card, "Transfer", "Transfer", 5570, "repayment"],
  ["2026-11-11", "Cedar Table", card, "Dining", "Expense", -1980],
  ["2026-11-15", "City Rail", bank, "Transport", "Expense", -730],
  ["2026-11-18", "Harbor Books", card, "Shopping", "Expense", -1270],
  ["2026-11-21", "Harbor Books refund", card, "Shopping", "Refund", 350],
  ["2026-11-24", "Field Café", card, "Dining", "Expense", -860]
].map(([date, description, account, category, type, amount, match]) => ({
  date, description, account, category, type, amount, match
}));

const metrics = [
  { label: "Earned", types: ["Income"], sign: 1, description: "Salary and other income" },
  { label: "Spent", types: ["Expense", "Refund"], sign: -1, description: "Expenses after refunds" },
  { label: "Invested", types: ["Investment"], sign: -1, description: "Net investment contributions" }
];
const format = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const currency = (amount) => format.format(amount);
const total = (entries) => entries.reduce((sum, row) => sum + row.amount, 0);

const view = document.querySelector("#view");
const month = document.querySelector("#month");
const status = document.querySelector("#status");
let repaymentConfirmed = false;

function ledger(period = month.value) {
  return rows.filter((row) => row.date.startsWith(period)).map((row) => (
    repaymentConfirmed && row.match === "repayment" ? { ...row, category: "Transfer", type: "Transfer" } : row
  ));
}

function amountFor(entries, metric) {
  return metric.sign * total(entries.filter(({ type }) => metric.types.includes(type)));
}

function metricBreakdown(entries, metric) {
  const groups = new Map();
  for (const { amount, category, type } of entries) {
    if (metric.types.includes(type)) {
      groups.set(category, (groups.get(category) ?? 0) + amount * metric.sign);
    }
  }
  const ranked = [...groups].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3);
  const largest = Math.abs(ranked[0]?.[1] ?? 0) || 1;
  return ranked.map(([category, amount]) => `<li class="breakdown-row">
    <span>${category}</span><span class="amount">${currency(amount)}</span>
    <span class="bar-track" aria-hidden="true">
      <span class="bar-fill" style="width: ${Math.abs(amount) / largest * 100}%"></span>
    </span>
  </li>`).join("");
}

function drawOverview() {
  const entries = ledger();
  const previous = month.value === "2026-11" ? ledger("2026-10") : null;
  const pending = previous && !repaymentConfirmed;

  view.innerHTML = `
    <section class="card panel">
      <h1>${month.selectedOptions[0].text}</h1>
      <section class="card statement-status">
        <strong>Monthly files</strong>
        <p>Both sample statements are included.</p>
      </section>
      <div class="metrics">
        ${metrics.map((metric) => {
          const amount = amountFor(entries, metric);
          const slug = metric.label.toLowerCase();
          const href = "#transactions/" + slug;
          const partial = pending && metric.label === "Spent";
          return `<article class="metric card">
            <h2>${metric.label} <span class="badge">${partial ? "Partial" : "Reviewed"}</span></h2>
            <a class="metric-total" href="${href}" aria-label="View ${slug} transactions, ${currency(amount)}">${currency(amount)}</a>
            <p>${metric.description}</p>
            <ul class="rows">${metricBreakdown(entries, metric)}</ul>
            <div class="metric-links">
              <a href="${href}">Explore ${slug} →</a>
              ${metric.label === "Invested" ? '<a href="#portfolio">Portfolio</a>' : ""}
              ${partial ? '<a href="#review">Review spent</a>' : ""}
            </div>
          </article>`;
        }).join("")}
      </div>
      <div class="overview-footer">
        <p>Coverage follows the sample statements and review decisions.</p>
        <a href="#review">Transfers &amp; repayments</a>
      </div>
    </section>
    <div class="overview-grid">
      <section class="card panel">
        <h2>What changed</h2>
        ${previous ? `<p>October 2026 → November 2026 · Recorded totals</p>
          <ul class="rows">${metrics.map((metric) => {
            const change = amountFor(entries, metric) - amountFor(previous, metric);
            return `<li class="change-row"><a href="#transactions/${metric.label.toLowerCase()}">${metric.label} · ${change > 0 ? "+" : ""}${currency(change)}</a></li>`;
          }).join("")}</ul>` : "<p>October is the first month in the sample ledger.</p>"}
      </section>
      <section class="card panel">
        <h2>What needs attention</h2>
        <p>${pending ? "The bank debit for a card payment is still counted in Spent." : "No pending corrections for this month."}</p>
        <p><a href="#review">Open review</a></p>
      </section>
    </div>`;
}

function appendRow(body, values) {
  const row = body.insertRow();
  for (const value of values) row.insertCell().textContent = value;
}

function drawTransactions(metric) {
  view.replaceChildren(document.querySelector("#ledger").content.cloneNode(true));
  const filters = view.querySelector(".filters");
  const query = filters.querySelector("[name=query]");
  const account = filters.querySelector("[name=account]");
  const type = filters.querySelector("[name=type]");
  const body = view.querySelector("tbody");
  if (metric) {
    view.querySelector("h1").textContent = metric.label + " transactions";
    const all = document.createElement("a");
    all.href = "#transactions";
    all.textContent = "Show all transactions";
    filters.after(all);
  }

  function update() {
    const search = query.value.trim().toLowerCase();
    const matches = ledger().filter((row) =>
      (!metric || metric.types.includes(row.type)) &&
      (!type.value || row.type === type.value) &&
      (!account.value || row.account === account.value) &&
      row.description.toLowerCase().includes(search)
    ).sort((first, second) => second.date.localeCompare(first.date));

    body.replaceChildren();
    for (const row of matches) {
      appendRow(body, [row.date, row.description, row.account, row.category, row.type, currency(row.amount)]);
    }
    view.querySelector(".results").textContent = matches.length
      ? `${matches.length} matching entries · ${metric ? metric.label : "Net movement"} ${currency(metric ? metric.sign * total(matches) : total(matches))}`
      : "No transactions match these filters.";
  }

  filters.addEventListener("input", update);
  update();
}

function drawReview() {
  if (month.value !== "2026-11") {
    view.innerHTML = '<section class="card panel"><h1>Review</h1><p>No pending corrections for October. Select November to try matching a card repayment.</p></section>';
    return;
  }

  const pair = ledger().filter(({ match }) => match === "repayment");
  view.innerHTML = `
    <section class="card panel">
      <h1>Review</h1>
      <p>${repaymentConfirmed ? "Repayment matched. Both entries are now transfers." : "Suggested card repayment. Both entries are dated 8 November and have the same amount in opposite directions."}</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th scope="col">Description</th><th scope="col">Account</th><th scope="col">Type</th><th scope="col">Amount</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
      <div class="review-actions">
        <button type="button" class="primary">${repaymentConfirmed ? "Undo match" : "Confirm repayment match"}</button>
        <a href="#overview">See monthly totals</a>
      </div>
    </section>`;
  const body = view.querySelector("tbody");
  for (const { description, account, type, amount } of pair) {
    appendRow(body, [description, account, type, currency(amount)]);
  }
  view.querySelector("button").addEventListener("click", () => {
    repaymentConfirmed = !repaymentConfirmed;
    status.textContent = repaymentConfirmed ? "Repayment matched. Spending reduced by ₹5,570." : "Repayment match undone.";
    drawReview();
    view.querySelector("button").focus();
  });
}

function drawPortfolio() {
  const contributions = rows.filter(({ date, type }) => date.slice(0, 7) <= month.value && type === "Investment");
  // Synthetic purchases use a NAV of ₹400 per unit. Month-end NAVs are also fixed samples.
  const contributed = -total(contributions);
  const units = contributed / 400;
  const nav = month.value === "2026-11" ? 428 : 410;
  view.innerHTML = `
    <section class="card panel">
      <h1>Portfolio</h1>
      <p>Holdings through ${month.selectedOptions[0].text} using sample month-end prices.</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th scope="col">Holding</th><th scope="col">Units</th><th scope="col">NAV</th><th scope="col">Contributed</th><th scope="col">Value</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
      <p><a href="#transactions/invested">View this month’s bank contributions</a></p>
    </section>`;
  appendRow(view.querySelector("tbody"), ["Broad Market Index Fund", units, currency(nav), currency(contributed), currency(units * nav)]);
}

const pages = { overview: drawOverview, transactions: drawTransactions, review: drawReview, portfolio: drawPortfolio };

function render() {
  const [route, filter] = window.location.hash.slice(1).split("/");
  const page = Object.hasOwn(pages, route) ? route : "overview";
  for (const link of document.querySelectorAll("nav a")) {
    if (link.getAttribute("href") === "#" + page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  pages[page](metrics.find((metric) => metric.label.toLowerCase() === filter));
}

month.addEventListener("change", render);
window.addEventListener("hashchange", render);
document.querySelector("#reset").addEventListener("click", () => {
  repaymentConfirmed = false;
  month.value = "2026-11";
  history.replaceState(null, "", "#overview");
  status.textContent = "Demo reset.";
  render();
});
render();
