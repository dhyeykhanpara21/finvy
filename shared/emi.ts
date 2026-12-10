/**
 * Reducing-balance EMI calculator & amortization schedule generator.
 * All monetary amounts are in integer minor units (paise).
 */

export interface EmiScheduleRow {
  installmentNumber: number;
  dueDate: string; // YYYY-MM-DD
  principalMinor: number;
  interestMinor: number;
  totalAmountMinor: number;
  remainingPrincipalMinor: number;
}

/**
 * Computes monthly reducing-balance EMI in minor units.
 * P = principalMinor, annualRatePct = e.g. 8.5, tenureMonths = e.g. 60
 */
export function calculateReducingBalanceEmi(
  principalMinor: number,
  annualRatePct: number,
  tenureMonths: number
): number {
  if (principalMinor <= 0 || tenureMonths <= 0) return 0;
  if (annualRatePct <= 0) {
    return Math.round(principalMinor / tenureMonths);
  }
  const monthlyRate = annualRatePct / 12 / 100;
  const factor = Math.pow(1 + monthlyRate, tenureMonths);
  const emi = (principalMinor * monthlyRate * factor) / (factor - 1);
  return Math.round(emi);
}

/**
 * Adds `months` to a YYYY-MM-DD string preserving day-of-month clamping.
 */
export function addMonthsIsoDate(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const targetMonthIndex = m - 1 + months;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const maxDayInTarget = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const day = Math.min(d, maxDayInTarget);
  const mm = String(normalizedMonth + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

export function generateEmiSchedule(params: {
  principalMinor: number;
  annualInterestRate: number;
  tenureMonths: number;
  firstDueDate: string; // YYYY-MM-DD
  customEmiMinor?: number;
}): EmiScheduleRow[] {
  const { principalMinor, annualInterestRate, tenureMonths, firstDueDate, customEmiMinor } = params;
  const emiMinor =
    customEmiMinor && customEmiMinor > 0
      ? customEmiMinor
      : calculateReducingBalanceEmi(principalMinor, annualInterestRate, tenureMonths);

  const monthlyRate = annualInterestRate > 0 ? annualInterestRate / 12 / 100 : 0;
  const rows: EmiScheduleRow[] = [];
  let outstanding = principalMinor;

  for (let i = 1; i <= tenureMonths && outstanding > 0; i++) {
    const interestMinor = Math.round(outstanding * monthlyRate);
    let principalComponent = emiMinor - interestMinor;
    if (principalComponent <= 0 && monthlyRate > 0) {
      // Ensure negative amortization does not hang; pay at least minimal principal on last or adjust
      principalComponent = Math.min(outstanding, Math.max(1, emiMinor));
    }
    if (i === tenureMonths || principalComponent >= outstanding) {
      principalComponent = outstanding;
    }
    const totalAmountMinor = principalComponent + interestMinor;
    outstanding = Math.max(0, outstanding - principalComponent);

    rows.push({
      installmentNumber: i,
      dueDate: addMonthsIsoDate(firstDueDate, i - 1),
      principalMinor: principalComponent,
      interestMinor,
      totalAmountMinor,
      remainingPrincipalMinor: outstanding,
    });
  }

  return rows;
}
