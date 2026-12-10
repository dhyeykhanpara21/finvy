import { describe, expect, it } from "vitest";
import { formatCurrency, toMinorUnits } from "../../shared/money";
import { calculateReducingBalanceEmi, generateEmiSchedule } from "../../shared/emi";
import { formatDisplayDate, getInclusiveRangeBounds } from "../../shared/dates";
import { parseReceiptText } from "../../server/services/ocr";

describe("Money & Indian Formatting", () => {
  it("converts major INR strings and numbers to integer paise accurately", () => {
    expect(toMinorUnits("100.50")).toBe(10050);
    expect(toMinorUnits("1,00,000")).toBe(10000000);
    expect(toMinorUnits(420.75)).toBe(42075);
  });

  it("formats INR using Indian numbering grouping", () => {
    expect(formatCurrency(1000000)).toBe("₹10,000");
    expect(formatCurrency(10000000)).toBe("₹1,00,000");
    expect(formatCurrency(1000000000)).toBe("₹1,00,00,000");
  });
});

describe("Reducing-Balance EMI Schedule", () => {
  it("amortizes full principal down to zero", () => {
    const principalMinor = 50000000; // ₹5,00,000
    const rate = 9.0;
    const tenure = 24;
    const emi = calculateReducingBalanceEmi(principalMinor, rate, tenure);
    expect(emi).toBeGreaterThan(2000000);

    const schedule = generateEmiSchedule({
      principalMinor,
      annualInterestRate: rate,
      tenureMonths: tenure,
      firstDueDate: "2026-01-05",
      customEmiMinor: emi,
    });

    expect(schedule).toHaveLength(tenure);
    const totalPrincipalPaid = schedule.reduce((s, r) => s + r.principalMinor, 0);
    expect(totalPrincipalPaid).toBe(principalMinor);
    expect(schedule[schedule.length - 1].remainingPrincipalMinor).toBe(0);
    // Interest component decreases over time on a reducing balance loan
    expect(schedule[0].interestMinor).toBeGreaterThan(schedule[tenure - 1].interestMinor);
  });
});

describe("Timezone & Inclusive Date Ranges", () => {
  it("formats DD MMM YYYY in Asia/Kolkata and builds inclusive bounds", () => {
    expect(formatDisplayDate("2026-01-20T12:00:00Z", "Asia/Kolkata")).toBe("20 Jan 2026");
    const { startIso, endIso } = getInclusiveRangeBounds("2026-01-01", "2026-01-31", "Asia/Kolkata");
    expect(startIso).toBe("2025-12-31T18:30:00.000Z");
    expect(endIso).toBe("2026-01-31T18:29:59.999Z");
  });
});

describe("Receipt OCR Parser", () => {
  it("extracts merchant, grand total, date, line items and category", () => {
    const sample = `
      SWIGGY INSTAMART
      Tax Invoice #9912
      Date: 20/01/2026
      Cold Brew Coffee   220.00
      Almond Milk        280.00
      Grand Total: Rs. 500.00
    `;
    const parsed = parseReceiptText(sample);
    expect(parsed.merchant).toContain("SWIGGY");
    expect(parsed.amountMinor).toBe(50000);
    expect(parsed.date).toBe("2026-01-20");
    expect(parsed.suggestedCategory).toBe("Food");
    expect(parsed.lineItems.length).toBeGreaterThanOrEqual(2);
  });
});
