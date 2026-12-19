import type { pageLines } from "./pdf-text";

const transactionDate = /^\d{2}\/\d{2}\/\d{4}$/;
const amountText = /^(?:₹\s*)?(\d[\d,]*\.\d{2})(?:\s*(CR|DR))?$/i;

export function extractIciciPdfPage(lines: ReturnType<typeof pageLines>) {
  const rows: string[][] = [];
  let columns: { date: number; serial: number; description: number; reward: number; amount: number } | undefined;
  const issues: { line: number; reason: string; text: string }[] = [];

  for (const [index, line] of lines.entries()) {
    const date = line.find((item) => /^date$/i.test(item.text));
    const serial = line.find((item) => /^ser\s*no\.?$/i.test(item.text));
    const description = line.find((item) => /^transaction details$/i.test(item.text));
    const reward = line.find((item) => /^reward(?: points)?$/i.test(item.text));
    const amount = line.find((item) => /^amount\s*\(in\b/i.test(item.text));
    if (date && serial && description && reward && amount) {
      columns = { date: date.x, serial: serial.x, description: description.x, reward: reward.x, amount: amount.x };
      continue;
    }
    if (!columns) continue;

    const active = columns;
    const dateField = line.find((item) => Math.abs(item.x - active.date) < 3 && transactionDate.test(item.text));
    const serialField = line.find((item) => item.x >= active.serial - 25 && item.x < active.description - 2 && /^\d+$/.test(item.text));
    if (!dateField || !serialField) continue;

    // ICICI overlays duplicate text and an alternate glyph representation of the amount.
    const descriptionItems = line.filter((item) => item.x >= active.description - 2 && item.x < active.reward - 2);
    const descriptionText = descriptionItems.filter((item, index) => {
      const previous = descriptionItems[index - 1];
      return !previous || previous.text !== item.text || Math.abs(previous.x - item.x) >= 2;
    }).map((item) => item.text).join(" ");
    // Billing amounts are right-aligned. The foreign amount column ends to their left.
    const amountItems = line.filter((item) => item.x >= active.reward && item.endX >= active.amount + 12);
    const amounts = amountItems.map((item) => amountText.exec(item.text)).filter((match) => match !== null);
    const values = new Set(amounts.map((match) => match[1]));
    const directions = new Set([
      ...amounts.flatMap((match) => match[2] ? [match[2].toLowerCase()] : []),
      ...amountItems.filter((item) => /^(?:cr|dr)$/i.test(item.text)).map((item) => item.text.toLowerCase())
    ]);
    if (!descriptionText || values.size !== 1 || directions.size > 1) {
      const reason = !descriptionText ? "Could not read the PDF description"
        : !values.size ? "Could not read the PDF amount"
        : values.size > 1 ? "Conflicting PDF amounts" : "Conflicting PDF debit and credit markers";
      issues.push({
        line: index + 1, reason,
        text: [dateField.text, descriptionText, ...amountItems.map((item) => item.text)].filter(Boolean).join(" · ")
      });
      continue;
    }

    // Purchases have no marker. Payments and other credits carry CR.
    rows.push([dateField.text, descriptionText, amounts[0][1], directions.has("cr") ? "cr" : "dr"]);
  }

  return { rows, foundTable: columns !== undefined, skipped: issues.length, issues };
}
