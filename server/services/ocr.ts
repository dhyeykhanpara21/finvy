import os from "node:os";
import { toMinorUnits } from "../../shared/money.js";

export interface ExtractedReceiptData {
  merchant: string;
  amountMinor: number | null;
  date: string | null; // YYYY-MM-DD
  suggestedCategory: string;
  lineItems: Array<{ description: string; amountMinor: number | null }>;
  rawText: string;
  provider: string;
  confidence: number;
}

const CATEGORY_KEYWORDS: Array<{ category: string; patterns: RegExp }> = [
  {
    category: "Food",
    patterns: /swiggy|zomato|restaurant|cafe|coffee|starbucks|mcdonald|kfc|pizza|domino|bakery|biryani|dining|hotel/i,
  },
  {
    category: "Grocery",
    patterns: /blinkit|zepto|instamart|bigbasket|dmart|reliance fresh|supermarket|grocery|vegetables|milk|kirana/i,
  },
  {
    category: "Fuel",
    patterns: /petrol|diesel|indian oil|iocl|hpcl|bpcl|bharat petroleum|shell|fuel|cng/i,
  },
  {
    category: "Transportation",
    patterns: /uber|ola|rapido|metro|irctc|railway|cab|auto|parking|toll|fastag/i,
  },
  {
    category: "Health",
    patterns: /pharmacy|apollo|medplus|1mg|pharmeasy|hospital|clinic|doctor|diagnostic|medical/i,
  },
  {
    category: "Bills",
    patterns: /electricity|water|broadband|jio|airtel|vi |vodafone|recharge|gas|bescom|tata power|mseb/i,
  },
  {
    category: "Shopping",
    patterns: /amazon|flipkart|myntra|ajio|nykaa|croma|reliance digital|mall|store|apparel|fashion/i,
  },
  {
    category: "Subscriptions",
    patterns: /netflix|spotify|youtube|prime|apple|icloud|hotstar|disney|subscription/i,
  },
  {
    category: "Travel",
    patterns: /indigo|air india|vistara|makemytrip|goibibo|flight|booking\.com|oyo|airbnb/i,
  },
  {
    category: "Education",
    patterns: /tuition|school|college|udemy|coursera|books|stationery|exam/i,
  },
];

export function parseReceiptText(rawText: string, provider = "local-parser"): ExtractedReceiptData {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let merchant = "";
  for (const line of lines.slice(0, 6)) {
    if (
      line.length >= 3 &&
      !/^(tax invoice|invoice|receipt|bill|gstin|date|time|tel|ph|order)/i.test(line) &&
      !/^\d+[\s/-]*\d*$/.test(line)
    ) {
      merchant = line.replace(/[^a-zA-Z0-9\s&'.-]/g, "").trim().slice(0, 80);
      if (merchant.length >= 3) break;
    }
  }

  let amountMinor: number | null = null;
  const totalLineRegex =
    /(grand\s*total|net\s*amount|total\s*payable|amount\s*paid|total\s*amt|total)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i;
  for (let i = lines.length - 1; i >= 0; i--) {
    const match = lines[i].match(totalLineRegex);
    if (match && match[2]) {
      try {
        const val = toMinorUnits(match[2]);
        if (val > 0) {
          amountMinor = val;
          break;
        }
      } catch {
        // continue
      }
    }
  }

  if (amountMinor === null) {
    const currencyMatches = [...rawText.matchAll(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/gi)];
    let maxVal = 0;
    for (const m of currencyMatches) {
      try {
        const v = toMinorUnits(m[1]);
        if (v > maxVal && v < 100_000_000) maxVal = v;
      } catch {
        // ignore
      }
    }
    if (maxVal > 0) amountMinor = maxVal;
  }

  let date: string | null = null;
  const isoMatch = rawText.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  const dmyMatch = rawText.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/);
  if (isoMatch) {
    date = `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  } else if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      date = `${dmyMatch[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const lineItems: Array<{ description: string; amountMinor: number | null }> = [];
  const itemRegex = /^([a-zA-Z0-9\s&().,-]{3,45})\s+(?:₹|rs\.?)?\s*([\d,]+\.\d{2}|\d{2,6})$/i;
  for (const line of lines) {
    if (/(subtotal|cgst|sgst|igst|tax|discount|round\s*off|total)/i.test(line)) continue;
    const m = line.match(itemRegex);
    if (m) {
      try {
        const amt = toMinorUnits(m[2]);
        if (amt > 0 && (amountMinor === null || amt <= amountMinor)) {
          lineItems.push({ description: m[1].trim(), amountMinor: amt });
        }
      } catch {
        // ignore
      }
    }
    if (lineItems.length >= 12) break;
  }

  let suggestedCategory = "Others";
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.patterns.test(rawText)) {
      suggestedCategory = entry.category;
      break;
    }
  }

  return {
    merchant: merchant || "Unknown Merchant",
    amountMinor,
    date,
    suggestedCategory,
    lineItems,
    rawText: rawText.slice(0, 4000),
    provider,
    confidence: amountMinor !== null ? 0.78 : 0.4,
  };
}

/**
 * Built-in zero-API-key receipt OCR using Tesseract.js (cached in OS tmpdir for serverless compatibility)
 * and PDF text stream parsing.
 */
export async function runReceiptOcr(params: {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}): Promise<ExtractedReceiptData> {
  const { buffer, mimeType, filename } = params;

  if (mimeType === "application/pdf") {
    const ascii = buffer.toString("latin1");
    const textTokens = [...ascii.matchAll(/\(([^()]{2,120})\)/g)]
      .map((m) => m[1])
      .join("\n");
    return parseReceiptText(textTokens || filename, "built-in-pdf-parser");
  }

  if (mimeType.startsWith("image/")) {
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng", 1, {
        cachePath: os.tmpdir(),
      });
      try {
        const result = await worker.recognize(buffer);
        return parseReceiptText(result.data.text || "", "tesseract-built-in");
      } finally {
        await worker.terminate();
      }
    } catch (err) {
      console.warn("[ocr] Tesseract failed, using filename fallback:", (err as Error).message);
    }
  }

  return parseReceiptText(filename, "fallback");
}
