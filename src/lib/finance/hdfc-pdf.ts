import type { pageLines } from "./pdf-text";

const transactionDate = /^(\d{2}\/\d{2}\/\d{4})\s*\|\s*(\d{2}:\d{2})/;
const amountText = /^(\+)?\s*(?:C|₹|INR)?\s*([\d,]+\.\d{2})$/i;

export function extractHdfcPdfPage(lines: ReturnType<typeof pageLines>) {
  const rows: string[][] = [];
  let domestic = false;
  let foundTable = false;
  let columns: { date: number; description: number; amountStart: number; amountEnd: number } | undefined;
  const issues: { line: number; reason: string; text: string }[] = [];

  for (const [index, line] of lines.entries()) {
    const section = line.find((item) => /^(?:domestic|international) transactions$/i.test(item.text));
    if (section) {
      domestic = /^domestic/i.test(section.text);
      columns = undefined;
      continue;
    }
    if (!domestic) continue;
    const dateHeader = line.find((item) => item.text.toUpperCase() === "DATE & TIME");
    const descriptionHeader = line.find((item) => item.text.toUpperCase() === "TRANSACTION DESCRIPTION");
    const amountHeader = line.find((item) => item.text.toUpperCase() === "AMOUNT");
    const pointsHeader = line.find((item) => item.text.toUpperCase() === "PI");
    if (dateHeader && descriptionHeader && amountHeader && pointsHeader) {
      columns = { date: dateHeader.x, description: descriptionHeader.x,
        amountStart: amountHeader.x - 30, amountEnd: pointsHeader.x };
      foundTable = true;
      continue;
    }
    if (!columns) continue;
    const activeColumns = columns;

    const dateField = line.find((item) => Math.abs(item.x - activeColumns.date) < 3 && /^\d{1,2}\//.test(item.text));
    if (!dateField) continue;
    const timestamp = transactionDate.exec(dateField.text);
    const description = line.filter((item) => item.x >= activeColumns.description - 2 && item.x < activeColumns.amountStart)
      .map((item) => item.text).join(" ");
    const amountField = line.filter((item) => item.x >= activeColumns.amountStart && item.x < activeColumns.amountEnd)
      .map((item) => item.text).join(" ");
    const amount = amountText.exec(amountField);
    if (!timestamp || !description || !amount) {
      const reason = !timestamp ? "Could not read the PDF date or time"
        : !description ? "Could not read the PDF description" : "Could not read the PDF amount";
      issues.push({ line: index + 1, reason, text: [dateField.text, description, amountField].filter(Boolean).join(" · ") });
      continue;
    }

    // HDFC prints a leading plus for a credit and no sign for a debit.
    rows.push([timestamp[1] + " " + timestamp[2], description, amount[2], amount[1] ? "cr" : "dr"]);
  }
  return { rows, foundTable, skipped: issues.length, issues };
}
