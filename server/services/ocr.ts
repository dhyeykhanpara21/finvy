import { toMinorUnits } from "../../shared/money";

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

  // Merchant heuristic: first non-numeric meaningful line at the top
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

  // Total amount extraction: prioritize lines containing total/payable/amount
  let amountMinor: number | null = null;
  const totalLineRegex = /(grand\s*total|net\s*amount|total\s*payable|amount\s*paid|total\s*amt|total)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i;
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

  // Fallback: largest currency-like figure in the text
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

  // Date extraction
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

  // Line items extraction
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

  // Category suggestion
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

export async function runReceiptOcr(params: {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}): Promise<ExtractedReceiptData> {
  const { buffer, mimeType, filename } = params;

  // Optional Gemini Vision API if configured
  if (process.env.OCR_PROVIDER === "gemini" && process.env.GEMINI_API_KEY && mimeType.startsWith("image/")) {
    try {
      const base64 = buffer.toString("base64");
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: "Extract receipt JSON with keys: merchant (string), totalAmount (number in major currency), date (YYYY-MM-DD or null), suggestedCategory (one of Food, Grocery, Shopping, Transportation, Fuel, Education, Health, Entertainment, Rent, Bills, Subscriptions, Travel, EMI, Personal, Business, Others), lineItems (array of {description, amount}). Return ONLY valid JSON.",
                  },
                  { inline_data: { mime_type: mimeType, data: base64 } },
                ],
              },
            ],
          }),
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const raw = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const cleaned = raw.replace(/```json|```/g, "").trim();
        const parsed = JSON.parse(cleaned);
        return {
          merchant: String(parsed.merchant || "Unknown Merchant"),
          amountMinor:
            typeof parsed.totalAmount === "number" ? toMinorUnits(parsed.totalAmount) : null,
          date: parsed.date || null,
          suggestedCategory: parsed.suggestedCategory || "Others",
          lineItems: Array.isArray(parsed.lineItems)
            ? parsed.lineItems.map((i: { description?: string; amount?: number }) => ({
                description: String(i.description || "Item"),
                amountMinor: typeof i.amount === "number" ? toMinorUnits(i.amount) : null,
              }))
            : [],
          rawText: cleaned,
          provider: "gemini-vision",
          confidence: 0.92,
        };
      }
    } catch (err) {
      console.warn("[ocr] Gemini Vision fallback to local OCR:", (err as Error).message);
    }
  }

  // Local PDF text heuristic
  if (mimeType === "application/pdf") {
    const ascii = buffer.toString("latin1");
    const textTokens = [...ascii.matchAll(/\(([^()]{2,120})\)/g)]
      .map((m) => m[1])
      .join("\n");
    const parsed = parseReceiptText(textTokens || filename, "local-pdf-parser");
    return parsed;
  }

  // Local Tesseract.js OCR for images
  if (mimeType.startsWith("image/")) {
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng");
      try {
        const result = await worker.recognize(buffer);
        return parseReceiptText(result.data.text || "", "tesseract-local");
      } finally {
        await worker.terminate();
      }
    } catch (err) {
      console.warn("[ocr] Tesseract failed, using filename fallback:", (err as Error).message);
    }
  }

  return parseReceiptText(filename, "fallback");
}
