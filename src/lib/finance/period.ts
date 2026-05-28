import { addMonths, endOfMonth, format, parse, startOfMonth } from "date-fns";

import type { ReportingPeriod } from "./types";

export function createMonthPeriod(monthValue?: string | null): ReportingPeriod {
  const parsedMonth = monthValue ? parse(`${monthValue}-01`, "yyyy-MM-dd", new Date()) : new Date();
  const startDate = startOfMonth(parsedMonth);
  const endDate = endOfMonth(parsedMonth);

  return {
    startDate,
    endDate,
    label: format(startDate, "MMMM yyyy")
  };
}

export function formatMonthValue(date: Date) {
  return format(date, "yyyy-MM");
}

export function getRecentMonthValues(count = 6, from = new Date()) {
  return Array.from({ length: count }, (_, index) => {
    const date = addMonths(startOfMonth(from), -index);
    return {
      label: format(date, "MMMM yyyy"),
      value: formatMonthValue(date)
    };
  });
}
