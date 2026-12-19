export function addMonths(month, offset) {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 1 + offset, 1)).toISOString().slice(0, 7);
}

export function periodMonths(mode, range) {
  const first = mode === "rolling" ? addMonths(range, -11) : range + (mode === "calendar" ? "-01" : "-04");
  return Array.from({ length: 12 }, (_, index) => addMonths(first, index));
}

export function financialYear(month) {
  const [year, index] = month.split("-").map(Number);
  return String(year - (index < 4 ? 1 : 0));
}

export function monthBounds(cards, today) {
  const recorded = cards.flatMap((card) => Object.keys(card.months)).sort();
  return { first: recorded[0] ?? today, latest: recorded.at(-1) ?? today, last: [today, recorded.at(-1) ?? today].sort().at(-1) };
}

export function summarize(cards, months) {
  let charges = 0;
  let refunds = 0;
  let unclassified = 0;
  let excluded = 0;
  const cardTotals = cards.map(() => null);
  const rows = months.map((month) => {
    const cells = cards.map((card, index) => {
      const row = card.months[month];
      if (!row) return null;
      charges += row.charges;
      refunds += row.refunds;
      unclassified += row.unclassified;
      excluded += row.excluded;
      const net = row.charges - row.refunds;
      cardTotals[index] = (cardTotals[index] ?? 0) + net;
      return net;
    });
    const observed = cells.filter((cell) => cell !== null);
    return { month, cells, net: observed.length ? observed.reduce((sum, value) => sum + value, 0) : null };
  });
  return { rows, cardTotals, charges, refunds, unclassified, excluded, monthsWithRows: rows.filter((row) => row.net !== null).length };
}
