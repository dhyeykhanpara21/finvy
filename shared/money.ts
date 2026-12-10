/**
 * Integer minor currency unit utilities (1 INR = 100 paise).
 * Avoids floating-point rounding drift in all financial calculations.
 */

export function toMinorUnits(majorAmount: number | string): number {
  if (typeof majorAmount === "string") {
    const cleaned = majorAmount.replace(/,/g, "").trim();
    if (!cleaned || Number.isNaN(Number(cleaned))) {
      throw new Error("Invalid monetary amount");
    }
    const [wholePart, fracPart = ""] = cleaned.split(".");
    const sign = wholePart.startsWith("-") ? -1 : 1;
    const absWhole = Math.abs(parseInt(wholePart || "0", 10));
    const paddedFrac = (fracPart + "00").slice(0, 2);
    const fracNum = parseInt(paddedFrac, 10);
    return sign * (absWhole * 100 + fracNum);
  }
  if (!Number.isFinite(majorAmount)) {
    throw new Error("Invalid monetary amount");
  }
  return Math.round(majorAmount * 100);
}

export function fromMinorUnits(minorAmount: number): number {
  return minorAmount / 100;
}

export function formatCurrency(
  minorAmount: number,
  options: {
    currency?: string;
    locale?: string;
    showDecimals?: boolean;
    compact?: boolean;
    signed?: boolean;
  } = {}
): string {
  const {
    currency = "INR",
    locale = currency === "INR" ? "en-IN" : "en-US",
    showDecimals = false,
    compact = false,
    signed = false,
  } = options;

  const isNegative = minorAmount < 0;
  const absMajor = Math.abs(minorAmount) / 100;
  const hasFractional = Math.abs(minorAmount) % 100 !== 0;

  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    notation: compact ? "compact" : "standard",
    minimumFractionDigits: showDecimals || hasFractional ? 2 : 0,
    maximumFractionDigits: showDecimals || hasFractional ? 2 : 0,
  });

  const formatted = formatter.format(absMajor);
  if (isNegative) return `-${formatted}`;
  if (signed && minorAmount > 0) return `+${formatted}`;
  return formatted;
}

export function formatNumberIN(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}
