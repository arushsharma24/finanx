import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { extractHdfcPdfPage } from "./hdfc-pdf";
import { extractIciciPdfPage } from "./icici-pdf";
import { maskedStatementEndings } from "./statement-account-match";
import { pageLines, type PdfTextItem } from "./pdf-text";

export type CreditCardPdfParser = "HDFC" | "ICICI";

export async function readCreditCardPdf(buffer: ArrayBuffer, password?: string) {
  const task = getDocument({
    data: new Uint8Array(buffer),
    password,
    disableFontFace: true,
    useSystemFonts: false
  });
  try {
    const pdf = await task.promise;
    const rows: string[][] = [];
    const parsers = new Set<CreditCardPdfParser>();
    const extractors = { ICICI: extractIciciPdfPage, HDFC: extractHdfcPdfPage };
    let preferred: CreditCardPdfParser = "ICICI";
    const issues: { page: number; line: number; reason: string; text: string }[] = [];
    const endings = new Set<string>();
    for (let index = 1; index <= pdf.numPages; index += 1) {
      const page = await pdf.getPage(index);
      const { items } = await page.getTextContent();
      const lines = pageLines(items.filter((item): item is PdfTextItem & typeof item => "str" in item));
      for (const line of lines) {
        for (const ending of maskedStatementEndings(line.map(({ text }) => text).join(" "))) endings.add(ending);
      }
      const other: CreditCardPdfParser = preferred === "ICICI" ? "HDFC" : "ICICI";
      const first = extractors[preferred](lines);
      const result = first.foundTable ? first : extractors[other](lines);
      if (!result.foundTable) continue;
      if (!first.foundTable) preferred = other;
      parsers.add(preferred);
      rows.push(...result.rows);
      issues.push(...result.issues.map((issue) => ({ ...issue, page: index })));
    }
    return parsers.size ? { rows, skipped: issues.length, issues, endings: [...endings], parsers: [...parsers] } : null;
  } finally {
    await task.destroy();
  }
}

// A hint for the upload screen only. Parsing and statement confirmation still
// run through readCreditCardPdf and the existing import preview.
export async function readStatementHeading(buffer: ArrayBuffer) {
  const task = getDocument({ data: new Uint8Array(buffer), disableFontFace: true, useSystemFonts: false });
  try {
    const page = await (await task.promise).getPage(1);
    const { items } = await page.getTextContent();
    const lines = pageLines(items.filter((item): item is PdfTextItem & typeof item => "str" in item));
    const text = lines.slice(0, 20).map(line => line.map(item => item.text).join(" ")).join("\n").slice(0, 1200);
    return { text: text.replace(/\d/g, "#").trim(), endings: maskedStatementEndings(text) };
  } finally {
    await task.destroy();
  }
}
