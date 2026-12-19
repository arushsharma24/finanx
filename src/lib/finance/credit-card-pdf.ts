import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { extractHdfcPdfPage } from "./hdfc-pdf";
import { extractIciciPdfPage } from "./icici-pdf";
import { maskedStatementEndings } from "./statement-account-match";
import { pageLines, type PdfTextItem } from "./pdf-text";

export async function readCreditCardPdf(buffer: ArrayBuffer) {
  const task = getDocument({
    data: new Uint8Array(buffer),
    disableFontFace: true,
    useSystemFonts: false
  });
  try {
    const pdf = await task.promise;
    const rows: string[][] = [];
    let foundTable = false;
    const issues: { page: number; line: number; reason: string; text: string }[] = [];
    const endings = new Set<string>();
    for (let index = 1; index <= pdf.numPages; index += 1) {
      const page = await pdf.getPage(index);
      const { items } = await page.getTextContent();
      const lines = pageLines(items.filter((item): item is PdfTextItem & typeof item => "str" in item));
      for (const line of lines) {
        for (const ending of maskedStatementEndings(line.map(({ text }) => text).join(" "))) endings.add(ending);
      }
      const icici = extractIciciPdfPage(lines);
      const result = icici.foundTable ? icici : extractHdfcPdfPage(lines);
      rows.push(...result.rows);
      foundTable ||= result.foundTable;
      issues.push(...result.issues.map((issue) => ({ ...issue, page: index })));
    }
    return foundTable ? { rows, skipped: issues.length, issues, endings: [...endings] } : null;
  } finally {
    await task.destroy();
  }
}
