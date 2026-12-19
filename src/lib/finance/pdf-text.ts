export type PdfTextItem = { str: string; transform: number[]; width: number };
type PositionedText = { text: string; x: number; y: number; endX: number };

export function pageLines(items: PdfTextItem[]) {
  const text = items.filter((item) => item.str?.trim()).map((item) => ({
    text: item.str.trim(),
    x: item.transform[4],
    y: item.transform[5],
    endX: item.transform[4] + item.width
  }));
  text.sort((a, b) => b.y - a.y);
  const lines: PositionedText[][] = [];
  for (const item of text) {
    const line = lines.at(-1);
    if (line && Math.abs(line[0].y - item.y) < 1) line.push(item);
    else lines.push([item]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}
