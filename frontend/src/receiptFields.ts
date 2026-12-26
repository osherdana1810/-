import { detectedFields } from "./scan";

const clean = (s: string) => s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[״“”]/g, '"').replace(/\s+/g, " ").trim();
const labels: [string, RegExp][] = [
  ["name", /^(?:product(?: name)?|item description|שם המוצר|תיאור(?: המוצר| הפריט)?)\s*[:：-]\s*(.+)$/i],
  ["brand", /^(?:brand|manufacturer|יצרן|מותג)\s*[:：-]\s*(.+)$/i],
  ["model", /^(?:model(?: no\.?| number)?|דגם)\s*[:：-]\s*(.+)$/i],
  ["store", /^(?:store(?: name)?|merchant|שם (?:החנות|העסק)|חנות|בית עסק)\s*[:：-]\s*(.+)$/i],
];
const months: Record<string, number> = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 };
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;

function dateFrom(line: string, dayFirst: boolean) {
  const ymd = /\b(20\d{2}|19\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(line);
  if (ymd) return iso(+ymd[1],+ymd[2],+ymd[3]);
  const named = /\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2}|19\d{2})\b/.exec(line);
  if (named && months[named[2].slice(0,3).toLowerCase()]) return iso(+named[3], months[named[2].slice(0,3).toLowerCase()], +named[1]);
  const monthFirst = /\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(20\d{2}|19\d{2})\b/.exec(line);
  if (monthFirst && months[monthFirst[1].slice(0,3).toLowerCase()]) return iso(+monthFirst[3], months[monthFirst[1].slice(0,3).toLowerCase()], +monthFirst[2]);
  const slash = /\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|19\d{2}|\d{2})\b/.exec(line);
  if (!slash) return undefined;
  const [, first, second, year] = slash;
  if (!dayFirst && +first <= 12 && +second <= 12 && +first !== +second) return undefined;
  if (year.length === 2 && !dayFirst) return undefined;
  const fullYear = year.length === 2 ? 2000 + +year : +year;
  return dayFirst || +first > 12 ? iso(fullYear, +second, +first) : iso(fullYear, +first, +second);
}

/** Conservative rules: ambiguous, conflicting and unsupported values stay blank. */
export function receiptFields(text: string) {
  const lines = text.split(/\r?\n/).slice(0, 250).map(clean).filter(Boolean);
  const all = lines.join("\n");
  const israel = /[\u05d0-\u05ea]|\b(?:ILS|NIS)\b|₪/.test(all);
  const dayFirst = israel || /\b(?:datum|uhrzeit)\b/i.test(all);
  const foreign = /[$€£]|\b(?:USD|EUR|GBP|CAD|AUD|JPY)\b/i.test(all);
  const values = new Map<string, Set<string | number>>();
  const add = (key: string, value: string | number | undefined) => {
    if (value === undefined || value === "") return;
    if (!values.has(key)) values.set(key, new Set());
    values.get(key)!.add(value);
  };
  const dateLines = [] as string[];
  for (const line of lines) {
    for (const [key, pattern] of labels) {
      const hit = pattern.exec(line)?.[1];
      if (hit && /[\p{L}\d]/u.test(hit)) add(key, hit);
    }
    if (!/expir|valid until|תוקף|אחריות עד/i.test(line)) dateLines.push(line);
    const warranty = /(?:warranty|אחריות)\s*[:：-]?\s*(\d{1,3})\s*(mo(?:nth)?s?\b|חודש(?:ים)?|שנ(?:ים|ות)|שנה|years?\b)/i.exec(line)
      ?? /(\d{1,3})\s*(mo(?:nth)?s?\b|חודש(?:ים)?|שנ(?:ים|ות)|שנה|years?\b)\s*(?:warranty|אחריות)/i.exec(line);
    if (warranty) add("warranty_months", +warranty[1] * (/year|שנ/i.test(warranty[2]) ? 12 : 1));
    if (!foreign && israel && /(?:^|\s)(?:grand total|total(?: paid| due)?|amount paid|סה\s*"?\s*כ(?: לתשלום)?|סך הכל|סך לתשלום|סכום לתשלום)(?:\b|\s|[:：])/i.test(line) && !/subtotal|sub total|לפני|הנחה|מעמ|מע"מ|VAT|tax|change/i.test(line)) {
      const rest = line.replace(/\b(?:ILS|NIS)\b|₪|ש\s*"\s*ח/gi, " ");
      const amounts = [...rest.matchAll(/(?<![-\d.,])(?:\d{1,3}(?:,\d{3})+|\d+)[.,]\d{2}(?![\d.,])/g)];
      if (amounts.length === 1) {
        const value = amounts[0][0];
        add("price", Number(value.includes(".") ? value.replace(/,/g, "") : value.replace(",", ".")));
      }
    }
  }
  const explicitDates = dateLines.flatMap((line, index) => {
    if (!/\b(?:date|purchased|datum)\b|תאריך(?: רכישה| קנייה)?/i.test(line)) return [];
    const ownDate = dateFrom(line, dayFirst);
    const next = dateLines[index + 1] ?? "";
    return [ownDate ?? (/^\d{1,4}[./-]\d{1,2}[./-]\d{2,4}\b/.test(next) ? dateFrom(next, dayFirst) : undefined)].filter(Boolean);
  });
  const candidates = explicitDates.length ? explicitDates : dateLines.slice(0, 20).map((line) => dateFrom(line, dayFirst));
  for (const date of candidates) add("purchase_date", date);
  return detectedFields(Object.fromEntries([...values].flatMap(([key, options]) => options.size === 1 ? [[key,[...options][0]]] : [])));
}
