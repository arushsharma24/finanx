import type { ReportingPeriod } from "./types";

export function createMonthPeriod(monthValue?: string | null): ReportingPeriod {
  const month = monthValue && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(monthValue) && !monthValue.startsWith("0000")
    ? monthValue
    : formatMonthValue(new Date());
  const startDate = new Date(month + "-01T00:00:00.000Z");
  const endDate = new Date(startDate);
  endDate.setUTCMonth(endDate.getUTCMonth() + 1);
  endDate.setTime(endDate.getTime() - 1);

  return {
    startDate,
    endDate,
    label: new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "long", year: "numeric" }).format(startDate)
  };
}

export function formatMonthValue(date: Date) {
  return date.toISOString().slice(0, 7);
}

export function getRecentMonthValues(count = 6, from = new Date()) {
  const date = createMonthPeriod(formatMonthValue(from)).startDate;
  return Array.from({ length: count }, () => {
    const value = formatMonthValue(date);
    const label = createMonthPeriod(value).label;
    date.setUTCMonth(date.getUTCMonth() - 1);
    return { label, value };
  });
}
