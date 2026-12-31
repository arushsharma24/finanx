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
  ["2026-10-27", "Northstar dividend", bank, "Dividends", "Income", 420],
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
  ["2026-11-22", "Northstar dividend", bank, "Dividends", "Income", 680],
  ["2026-11-24", "Field Café", card, "Uncategorized", "Expense", -860],
  ["2026-11-28", "Field Café", card, "Uncategorized", "Expense", -430]
].map(([date, description, account, category, type, amount, match]) => ({
  date, description, account, category, type, amount, match
}));

const metrics = [
  { label: "Earned", types: ["Income"], sign: 1, description: "Salary, dividends and other income" },
  { label: "Spent", types: ["Expense", "Refund"], sign: -1, description: "Expenses after refunds" },
  { label: "Invested", types: ["Investment"], sign: -1, description: "Net investment contributions" }
];
const format = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const currency = (amount) => format.format(amount);
const total = (entries) => entries.reduce((sum, row) => sum + row.amount, 0);

const view = document.querySelector("#view");
const month = document.querySelector("#month");
const status = document.querySelector("#status");
const monthLabel = () => month.selectedOptions[0].text;
const cafeCategory = "Dining";
const samplePurchase = rows.find(row => row.date === "2026-11-18");
const sampleCredit = {
  date: "2026-11-21", description: "Harbor Books credit", account: card,
  category: "Uncategorized", type: "Unknown", amount: -samplePurchase.amount
};
let repaymentConfirmed = false;
let statementStep = "locked";
let importedCredit = null;
let categorized = new Set();
let chatExample = "";
let portfolioSheet = "";
let portfolioPreview = false;
let savedPortfolioLayout = false;

function ledger(period = month.value) {
  const entries = importedCredit ? [...rows, importedCredit] : rows;
  return entries.filter(row => row.date.startsWith(period)).map(row => {
    if (repaymentConfirmed && row.match === "repayment") return { ...row, category: "Transfer", type: "Transfer" };
    if (row.description === "Field Café" && categorized.has(row.date)) return { ...row, category: cafeCategory };
    return row;
  });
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
      <header class="page-heading">
        <div><p>Monthly overview</p><h1>${monthLabel()}</h1></div>
        <a class="button-link" href="#import">Review sample statement →</a>
      </header>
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
        <p>${previous && !importedCredit ? "One November statement is ready for review." : "Both sample accounts have ledger activity this month."}</p>
        <a href="#chat">Ask about this month →</a>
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
  const category = filters.querySelector("[name=category]");
  for (const name of [...new Set(ledger().map(row => row.category))].sort()) {
    category.add(new Option(name));
  }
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
      (!category.value || row.category === category.value) &&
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

function drawImport() {
  view.innerHTML = `
    <section class="card panel">
      <header class="page-heading"><div><p>Sample statement · November 2026</p><h1>Statement import</h1></div></header>
      <div class="file-card">
        <div><strong>rewards-card-nov.xlsx</strong><p>Rewards card · Password-protected Excel file</p></div>
        <span class="badge">${{ locked: "Password required", preview: "Ready to review", imported: "Imported" }[statementStep]}</span>
      </div>
      ${statementStep === "locked" ? `
        <p>In Finanx, add the password beside the file and retry the upload. Use the sample password here to see the preview.</p>
        <div class="review-actions"><button type="button" class="primary" id="unlock-statement">Use sample password</button></div>`
        : statementStep === "preview" ? `
        <h2>Statement preview</h2>
        <div class="receipt-totals">
          <div><span>Rows to add</span><strong>1</strong></div>
          <div><span>Duplicates</span><strong>1</strong></div>
          <div><span>Credits to add</span><strong>${currency(sampleCredit.amount)}</strong></div>
        </div>
        <p>The Harbor Books purchase is already in the ledger. The credit matches its amount and may be a refund.</p>
        <form id="confirm-statement">
          <label>Possible refund <select name="refund">
            <option value="">Keep current transaction type</option>
            <option value="link">Refund of 18 November · Harbor Books</option>
          </select></label>
          <button type="submit" class="primary">Confirm import</button>
        </form>`
        : `
        <h2>Import receipt</h2>
        <p>1 row added · 1 duplicate skipped. ${importedCredit.type === "Refund"
          ? "The linked refund reduces November Shopping by " + currency(importedCredit.amount) + "."
          : "The credit is ready for classification in Transactions."}</p>
        <div class="review-actions"><a href="#transactions">View November transactions →</a></div>`}
    </section>`;

  view.querySelector("#unlock-statement")?.addEventListener("click", () => {
    statementStep = "preview";
    render();
    view.querySelector("[name=refund]").focus();
  });
  view.querySelector("#confirm-statement")?.addEventListener("submit", event => {
    event.preventDefault();
    const linkRefund = event.currentTarget.elements.refund.value === "link";
    importedCredit = linkRefund
      ? { ...sampleCredit, type: "Refund", category: samplePurchase.category }
      : sampleCredit;
    statementStep = "imported";
    month.value = "2026-11";
    status.textContent = "Sample statement imported. One duplicate skipped.";
    render();
    view.querySelector(".review-actions a").focus();
  });
  view.querySelector(".review-actions a")?.addEventListener("click", () => { month.value = "2026-11"; });
}

const chatPrompts = [
  ["summary", "Summarize this period"],
  ["compare", "Why did my spending change?"],
  ["category", "Categorize Field Café as Dining"]
];

function drawChat() {
  view.innerHTML = `
    <section class="card panel">
      <header class="page-heading">
        <div><p>${monthLabel()}</p><h1>Chat</h1></div>
        <span class="badge">Guided example</span>
      </header>
      <p>Choose a sample prompt. The full app uses local Ollama to answer questions about your ledger.</p>
      <div class="chat-prompts" aria-label="Sample prompts">
        ${chatPrompts.map(([key, question]) => `<button type="button" data-example="${key}"
          aria-pressed="${key === chatExample}">${question}</button>`).join("")}
      </div>
      <div class="chat-reply" id="chat-reply" aria-live="polite"></div>
    </section>`;
  for (const button of view.querySelectorAll("[data-example]")) {
    button.addEventListener("click", () => {
      chatExample = button.dataset.example;
      for (const prompt of view.querySelectorAll("[data-example]")) {
        prompt.setAttribute("aria-pressed", String(prompt === button));
      }
      drawChatExample();
    });
  }
  drawChatExample();
}

function drawChatExample() {
  const reply = view.querySelector("#chat-reply");
  const entries = ledger();
  if (chatExample === "summary") {
    const dividends = total(entries.filter(row => row.category === "Dividends"));
    reply.innerHTML = `<p>Earned includes ${currency(dividends)} in dividends this month.</p>
      <dl class="receipt-totals">${metrics.map(metric => `<div>
        <dt><a href="#transactions/${metric.label.toLowerCase()}">${metric.label}</a></dt>
        <dd>${currency(amountFor(entries, metric))}</dd>
      </div>`).join("")}</dl>
      <a href="#overview">Open monthly overview →</a>`;
  } else if (chatExample === "compare") {
    const spent = metrics[1];
    if (month.value === "2026-10") {
      reply.innerHTML = "<p>Select November to compare spending with October.</p>";
      return;
    }
    const october = amountFor(ledger("2026-10"), spent);
    const november = amountFor(entries, spent);
    reply.innerHTML = `
      <p>November spending is ${currency(november - october)} higher than October.
        ${repaymentConfirmed ? "The matched card repayment is excluded." : "The pending card repayment is still counted in Spent."}</p>
      <dl class="receipt-totals"><div><dt>October</dt><dd>${currency(october)}</dd></div>
        <div><dt>November</dt><dd>${currency(november)}</dd></div></dl>
      <a href="#transactions/spent">Open spending transactions →</a>`;
  } else if (chatExample === "category") {
    const expenses = entries.filter(row => row.description === "Field Café" && row.category !== cafeCategory);
    if (!expenses.length) {
      reply.innerHTML = `<p>${month.value === "2026-10" ? "No Field Café expenses in October." : "All Field Café expenses are now in Dining."}</p>
        <a href="#transactions">Open transactions →</a>`;
      return;
    }
    reply.innerHTML = `
      <form id="category-preview">
        <fieldset><legend>Categorize as Dining</legend>
          ${expenses.map(row => `<label class="category-row">
            <input type="checkbox" name="expense" value="${row.date}">
            <span><strong>${row.description}</strong><small>${row.date} · ${row.category}</small></span>
            <span class="amount">${currency(-row.amount)}</span>
          </label>`).join("")}
        </fieldset>
        <button type="submit" class="primary" disabled>Apply selected</button>
      </form>`;
    const form = reply.querySelector("form");
    form.addEventListener("input", () => {
      form.querySelector("button").disabled = !form.querySelector(":checked");
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      const selected = new FormData(form).getAll("expense");
      if (!selected.length) return;
      for (const date of selected) categorized.add(date);
      status.textContent = `Updated ${selected.length} Field Café expenses.`;
      drawChatExample();
      view.querySelector('[data-example="category"]').focus();
    });
  }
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
      <p>Holdings through ${monthLabel()} using saved sample quotes.</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th scope="col">Holding</th><th scope="col">Units</th><th scope="col">NAV</th><th scope="col">Contributed</th><th scope="col">Value</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
      <p><a href="#transactions/invested">View this month’s bank contributions</a></p>
    </section>
    <section class="card panel">
      <h2>Try a trade file layout</h2>
      <p>The sample workbook has a cover sheet and a trade sheet with two title rows and a totals footer.</p>
      <form id="portfolio-layout" class="filters">
        <label>Worksheet <select name="sheet" required>
          <option value="">Select worksheet</option>
          <option value="summary">Summary</option>
          <option value="trades">Trades</option>
        </select></label>
        <label>Header row <input name="header" type="number" min="1" max="5" value="3" required></label>
        <label>Stop at text <input name="footer" value="Totals" required></label>
        <button type="submit" class="primary">Preview activity</button>
      </form>
      <div id="portfolio-result" role="status"></div>
    </section>`;
  appendRow(view.querySelector("tbody"), ["Broad Market Index Fund", units, currency(nav), currency(contributed), currency(units * nav)]);
  const form = view.querySelector("#portfolio-layout");
  const result = view.querySelector("#portfolio-result");
  form.elements.sheet.value = portfolioSheet;
  if (portfolioPreview) showPortfolioPreview();

  function showPortfolioPreview() {
    result.innerHTML = `
      <p>Columns read from row 3: Date, Fund, Action, Units, NAV. The Totals footer was excluded.</p>
      <div class="table-wrap"><table aria-label="Sample trade preview">
        <thead><tr><th scope="col">Date</th><th scope="col">Fund</th><th scope="col">Action</th><th scope="col">Units</th><th scope="col">NAV</th></tr></thead>
        <tbody><tr><td>2026-11-05</td><td>Broad Market Index Fund</td><td>Buy</td><td>20</td><td>₹400</td></tr></tbody>
      </table></div>
      <div class="review-actions"><span>Already recorded in this demo.</span>
        <button type="button" data-save-layout ${savedPortfolioLayout ? "disabled" : ""}>${savedPortfolioLayout ? "Layout remembered" : "Remember this layout"}</button>
      </div>`;
    result.querySelector("button").addEventListener("click", () => {
      savedPortfolioLayout = true;
      showPortfolioPreview();
      status.textContent = "Sample trade layout remembered.";
      form.elements.sheet.focus();
    });
  }

  form.addEventListener("input", () => {
    portfolioSheet = form.elements.sheet.value;
    portfolioPreview = false;
    result.replaceChildren();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    portfolioPreview = portfolioSheet === "trades" && form.elements.header.valueAsNumber === 3
      && form.elements.footer.value.trim().toLowerCase() === "totals";
    if (portfolioPreview) showPortfolioPreview();
    else result.textContent = "Use Trades, header row 3 and Totals to match the sample workbook.";
  });
}

const pages = {
  overview: drawOverview, chat: drawChat, portfolio: drawPortfolio,
  transactions: drawTransactions, import: drawImport, review: drawReview
};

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
window.addEventListener("hashchange", () => {
  render();
  view.focus();
});
document.querySelector("#reset").addEventListener("click", () => {
  repaymentConfirmed = false;
  statementStep = "locked";
  importedCredit = null;
  categorized = new Set();
  chatExample = "";
  portfolioSheet = "";
  portfolioPreview = false;
  savedPortfolioLayout = false;
  month.value = "2026-11";
  history.replaceState(null, "", "#overview");
  status.textContent = "Demo reset.";
  render();
});
render();
