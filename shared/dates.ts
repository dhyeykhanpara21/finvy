import { formatInTimeZone, toZonedTime } from "date-fns-tz";
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  format,
  parseISO,
} from "date-fns";

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export function formatDisplayDate(
  isoOrDate: string | Date,
  timezone: string = DEFAULT_TIMEZONE
): string {
  try {
    const d = typeof isoOrDate === "string" ? parseISO(isoOrDate) : isoOrDate;
    return formatInTimeZone(d, timezone, "dd MMM yyyy");
  } catch {
    return String(isoOrDate);
  }
}

export function formatDisplayDateTime(
  isoOrDate: string | Date,
  timezone: string = DEFAULT_TIMEZONE
): string {
  try {
    const d = typeof isoOrDate === "string" ? parseISO(isoOrDate) : isoOrDate;
    return formatInTimeZone(d, timezone, "dd MMM yyyy, h:mm a");
  } catch {
    return String(isoOrDate);
  }
}

export function getZonedMonthKey(date: Date = new Date(), timezone: string = DEFAULT_TIMEZONE): string {
  return formatInTimeZone(date, timezone, "yyyy-MM");
}

export function getZonedTodayIso(timezone: string = DEFAULT_TIMEZONE): string {
  return formatInTimeZone(new Date(), timezone, "yyyy-MM-dd");
}

/**
 * Returns inclusive UTC ISO boundaries for a YYYY-MM-DD start..end range in the given timezone.
 */
export function getInclusiveRangeBounds(
  startDate: string,
  endDate: string,
  timezone: string = DEFAULT_TIMEZONE
): { startIso: string; endIso: string } {
  // Using explicit timezone offset for Asia/Kolkata or computing via Intl/date-fns-tz
  // For YYYY-MM-DD strings stored or compared in UTC ISO format:
  const startLocal = new Date(`${startDate}T00:00:00`);
  const endLocal = new Date(`${endDate}T23:59:59.999`);

  // Compute offset difference cleanly via formatInTimeZone offset
  const offsetStr = formatInTimeZone(startLocal, timezone, "XXX"); // e.g. +05:30
  const startIso = new Date(`${startDate}T00:00:00.000${offsetStr}`).toISOString();
  const endIso = new Date(`${endDate}T23:59:59.999${offsetStr}`).toISOString();
  return { startIso, endIso };
}

export function getPeriodDateRange(
  period: "daily" | "weekly" | "monthly" | "annual",
  refDate: Date = new Date(),
  timezone: string = DEFAULT_TIMEZONE
): { startDate: string; endDate: string } {
  const zoned = toZonedTime(refDate, timezone);
  let start: Date;
  let end: Date;
  if (period === "daily") {
    start = startOfDay(zoned);
    end = endOfDay(zoned);
  } else if (period === "weekly") {
    start = startOfWeek(zoned, { weekStartsOn: 1 });
    end = endOfWeek(zoned, { weekStartsOn: 1 });
  } else if (period === "monthly") {
    start = startOfMonth(zoned);
    end = endOfMonth(zoned);
  } else {
    start = startOfYear(zoned);
    end = endOfYear(zoned);
  }
  return {
    startDate: format(start, "yyyy-MM-dd"),
    endDate: format(end, "yyyy-MM-dd"),
  };
}

export function getMonthDateRange(monthKey: string): { startDate: string; endDate: string } {
  const [y, m] = monthKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return {
    startDate: `${y}-${mm}-01`,
    endDate: `${y}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}
