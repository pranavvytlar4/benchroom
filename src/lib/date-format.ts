export interface DateFormatOptions {
  timeZone?: string;
  includeTime?: boolean;
}

function toValidDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Returns an ISO-8601 timestamp string for valid Date/string inputs, or "".
 */
export function toIsoTimestamp(
  value: string | Date | null | undefined
): string {
  const date = toValidDate(value);
  return date ? date.toISOString() : "";
}

/**
 * Formats an upload/submission timestamp cleanly (e.g. "14 Dec 2026, 2:57 pm").
 */
export function formatUploadTimestamp(
  value: string | Date | null | undefined,
  options: DateFormatOptions = {}
): string {
  const date = toValidDate(value);
  if (!date) return "";
  const { timeZone, includeTime = true } = options;
  const formatOpts: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(includeTime
      ? { hour: "numeric", minute: "2-digit", hour12: true }
      : {}),
    ...(timeZone ? { timeZone } : {}),
  };
  return new Intl.DateTimeFormat("en-IN", formatOpts).format(date);
}

/**
 * Formats a spreadsheet-friendly "YYYY-MM-DD HH:mm" timestamp for CSV exports.
 */
export function formatCsvTimestamp(
  value: string | Date | null | undefined,
  timeZone?: string
): string {
  const date = toValidDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    ...(timeZone ? { timeZone } : {}),
  })
    .format(date)
    .replace(",", "");
}
