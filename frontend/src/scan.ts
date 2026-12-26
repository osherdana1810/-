// Turns raw AI output into form values. AI output is untrusted: anything that does not
// look right is dropped, so the user sees an empty field instead of a wrong value.
import type { ProductInput } from "./api";

export const SCAN_FIELDS = ["name", "brand", "model", "store", "price", "purchase_date", "warranty_months"] as const;
export type ScanField = (typeof SCAN_FIELDS)[number];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function hasValue(value: unknown): boolean {
  return value !== null && value !== undefined && value !== "";
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, max);
  return trimmed || null;
}

/** Returns only the fields that passed validation. Missing or invalid values are left out. */
export function detectedFields(raw: Record<string, unknown>): Partial<ProductInput> {
  const out: Partial<ProductInput> = {};
  for (const key of ["name", "brand", "model", "store"] as const) {
    const text = cleanText(raw[key], key === "name" ? 200 : 100);
    if (text) out[key] = text;
  }
  if (hasValue(raw.price)) {
    const price = Number(raw.price);
    if (Number.isFinite(price) && price >= 0) out.price = price;
  }
  if (typeof raw.purchase_date === "string" && isValidDate(raw.purchase_date.trim())) {
    out.purchase_date = raw.purchase_date.trim();
  }
  if (hasValue(raw.warranty_months)) {
    const months = Number(raw.warranty_months);
    if (Number.isInteger(months) && months >= 0 && months <= 240) out.warranty_months = months;
  }
  return out;
}

/** Fields the AI filled in, in display order. Used to label them for review. */
export function detectedKeys(fields: Partial<ProductInput>): ScanField[] {
  return SCAN_FIELDS.filter((key) => fields[key] !== undefined && fields[key] !== null && fields[key] !== "");
}
