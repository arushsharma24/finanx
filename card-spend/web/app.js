import { addMonths, financialYear, monthBounds, periodMonths, summarize } from "./report.js";

const byId = (id) => document.getElementById(id);
const mode = byId("mode");
const range = byId("range");
const status = byId("status");
const refresh = byId("refresh");
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const monthYear = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
const shortMonth = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });
const today = new Date();
const currentMonth = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0");
const formatMonth = (month, formatter = monthYear) => formatter.format(new Date(month + "-01T00:00:00Z"));
let cards = [];
const selectedPeriod = {};

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function refreshRanges() {
  const { first, latest, last } = monthBounds(cards, currentMonth);
  const options = [];
  const view = mode.value;
  let defaultValue;
  if (view === "rolling") {
    byId("range-label").textContent = "Ending month";
    for (let month = last; month >= first; month = addMonths(month, -1)) {
      options.push(new Option(formatMonth(month), month));
    }
    defaultValue = latest;
  } else {
    byId("range-label").textContent = "Year";
    const yearFor = view === "financial" ? financialYear : (month) => month.slice(0, 4);
    for (let year = Number(yearFor(last)); year >= Number(yearFor(first)); year -= 1) {
      const label = view === "financial" ? year + "–" + (year + 1) : String(year);
      options.push(new Option(label, String(year)));
    }
    defaultValue = yearFor(latest);
  }
  range.replaceChildren(...options);
  const preferred = selectedPeriod[view];
  range.value = options.some((option) => option.value === preferred) ? preferred : defaultValue;
}

function metric(title, value) {
  const node = element("div", undefined, "metric");
  node.append(element("p", title, "note"), element("p", value));
  return node;
}

function amountCell(tag, value) {
  return element(tag, value === null ? "—" : money.format(value / 100), value === null ? "missing" : "");
}

function renderTable(report) {
  const head = element("thead");
  const headers = element("tr");
  for (const label of ["Month", ...cards.map((card) => card.name), "All cards"]) {
    const header = element("th", label);
    header.scope = "col";
    headers.append(header);
  }
  head.append(headers);
  const body = element("tbody");
  for (const row of report.rows) {
    const line = element("tr");
    const header = element("th", formatMonth(row.month));
    header.scope = "row";
    line.append(header, ...row.cells.map((value) => amountCell("td", value)), amountCell("td", row.net));
    body.append(line);
  }
  const foot = element("tfoot");
  const totals = element("tr");
  const label = element("th", "Period total");
  label.scope = "row";
  totals.append(label, ...report.cardTotals.map((value) => amountCell("td", value)),
    amountCell("td", report.monthsWithRows ? report.charges - report.refunds : null));
  foot.append(totals);
  byId("spend-table").replaceChildren(head, body, foot);
}

function svgElement(tag, attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function renderChart(rows) {
  const amounts = rows.map((row) => row.net ?? 0);
  const low = Math.min(0, ...amounts);
  const high = Math.max(0, ...amounts);
  const toY = (value) => 4 + 92 * (high - value) / (high - low || 1);
  const baseline = high === low ? 96 : toY(0);
  const columns = rows.map((row) => {
    const column = element("div", undefined, "column");
    column.title = formatMonth(row.month) + " · " + (row.net === null ? "No rows" : money.format(row.net / 100));
    const svg = svgElement("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none" });
    svg.append(svgElement("line", { x1: 0, x2: 100, y1: baseline, y2: baseline }));
    if (row.net) {
      const end = toY(row.net);
      svg.append(svgElement("rect", { x: 22, width: 56, y: Math.min(end, baseline), height: Math.abs(end - baseline),
        class: row.net < 0 ? "negative" : "" }));
    }
    column.append(svg, element("span", formatMonth(row.month, shortMonth)));
    return column;
  });
  byId("chart").replaceChildren(...columns);
}

function renderReport() {
  const months = periodMonths(mode.value, range.value);
  const report = summarize(cards, months);
  byId("period-label").textContent = formatMonth(months[0]) + " – " + formatMonth(months.at(-1));
  const net = report.monthsWithRows ? money.format((report.charges - report.refunds) / 100) : "—";
  byId("summary").replaceChildren(
    metric("Net card spend", net),
    metric("Charges", report.monthsWithRows ? money.format(report.charges / 100) : "—"),
    metric("Refunds", report.monthsWithRows ? money.format(report.refunds / 100) : "—"),
    metric("Months with rows", report.monthsWithRows + " of 12")
  );
  const fileCount = cards.reduce((count, card) => count + card.files.filter((file) => !file.error).length, 0);
  const reviews = [fileCount + (fileCount === 1 ? " statement read" : " statements read")];
  if (report.unclassified) reviews.push(report.unclassified + " unclassified credit rows left out of net spend");
  if (report.excluded) reviews.push(report.excluded + " payment or excluded rows left out of net spend");
  status.textContent = reviews.join(" · ");
  renderChart(report.rows);
  renderTable(report);
}

function renderSources() {
  const sources = cards.map((card) => {
    const details = element("details");
    const issues = card.alerts.length + card.files.filter((file) => file.error || file.skipped || !file.rows).length;
    details.open = Boolean(issues);
    details.append(element("summary", card.name + " · " + card.files.length + (card.files.length === 1 ? " file" : " files")
      + (issues ? " · Review needed" : "")));
    const list = element("ul");
    for (const alert of card.alerts) list.append(element("li", alert, "warning"));
    for (const file of card.files) {
      const messages = [];
      if (file.error) {
        messages.push(file.error);
      } else {
        messages.push(file.rows + " parsed");
        if (file.duplicates) messages.push(file.duplicates + " overlapping rows ignored");
        if (file.skipped) messages.push(file.skipped + " rows skipped (date, description, amount, or currency)");
      }
      list.append(element("li", file.name + " · " + messages.join(" · "), file.error || file.skipped || !file.rows ? "warning" : ""));
    }
    if (!list.childElementCount) list.append(element("li", "Drop a statement in credit_cards/" + card.id + "/."));
    details.append(list);
    return details;
  });
  byId("source-list").replaceChildren(...sources);
  byId("sources").hidden = cards.length === 0;
}

async function loadStatements() {
  refresh.disabled = true;
  status.textContent = "Reading statements…";
  try {
    const response = await fetch("/api/statements", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not read statements");
    ({ cards } = await response.json());
    const hasRows = cards.some((card) => Object.keys(card.months).length > 0);
    byId("empty").hidden = hasRows;
    byId("overview").hidden = !hasRows;
    byId("breakdown").hidden = !hasRows;
    renderSources();
    if (hasRows) {
      refreshRanges();
      renderReport();
    } else {
      status.textContent = "No statement rows loaded.";
    }
  } catch {
    status.textContent = "Could not refresh statements. Check that the local server is running and can read credit_cards/.";
  } finally {
    refresh.disabled = false;
  }
}

mode.addEventListener("change", () => {
  refreshRanges();
  renderReport();
});
range.addEventListener("change", () => {
  selectedPeriod[mode.value] = range.value;
  renderReport();
});
refresh.addEventListener("click", loadStatements);
loadStatements();
