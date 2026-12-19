import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const transactionDate = /^(\d{2}\/\d{2}\/\d{4})\s*\|/;
const amountText = /^(\+)?\s*(?:C|₹|INR)?\s*([\d,]+\.\d{2})$/i;

function pageLines(items) {
  const text = items.filter((item) => item.str?.trim()).map((item) => ({
    text: item.str.trim(),
    x: item.transform[4],
    y: item.transform[5]
  }));
  text.sort((a, b) => b.y - a.y);
  const lines = [];
  for (const item of text) {
    const line = lines.at(-1);
    if (line && Math.abs(line[0].y - item.y) < 1) line.push(item);
    else lines.push([item]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

export function extractHdfcPdfPage(items) {
  const rows = [];
  let domestic = false;
  let foundTable = false;
  let columns;
  let skipped = 0;

  for (const line of pageLines(items)) {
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

    const dateField = line.find((item) => Math.abs(item.x - columns.date) < 3 && /^\d{1,2}\//.test(item.text));
    if (!dateField) continue;
    const date = transactionDate.exec(dateField.text)?.[1];
    const description = line.filter((item) => item.x >= columns.description - 2 && item.x < columns.amountStart)
      .map((item) => item.text).join(" ");
    const amountField = line.filter((item) => item.x >= columns.amountStart && item.x < columns.amountEnd)
      .map((item) => item.text).join(" ");
    const amount = amountText.exec(amountField);
    if (!date || !description || !amount) {
      skipped += 1;
      continue;
    }

    // HDFC prints a leading plus for a credit and no sign for a debit.
    rows.push([date, description, amount[2], amount[1] ? "cr" : "dr"]);
  }
  return { rows, foundTable, skipped };
}

export async function readHdfcPdf(buffer) {
  const task = getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false
  });
  try {
    const pdf = await task.promise;
    const rows = [];
    let foundTable = false;
    let skipped = 0;
    for (let index = 1; index <= pdf.numPages; index += 1) {
      const page = await pdf.getPage(index);
      const { items } = await page.getTextContent();
      const result = extractHdfcPdfPage(items);
      rows.push(...result.rows);
      foundTable ||= result.foundTable;
      skipped += result.skipped;
    }
    return foundTable ? { rows, skipped } : null;
  } finally {
    await task.destroy();
  }
}
