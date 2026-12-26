import type { Status } from "./api";

export const STATUS_LABEL: Record<Status, string> = {
  ok: "בתוקף",
  soon: "מסתיימת בקרוב",
  expired: "פג תוקף",
  unknown: "תאריך חסר",
};

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

export function formatMoney(value: number | null | undefined, currency: string | null = "ILS"): string {
  if (value == null) return "—";
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : "₪";
  return `${symbol}${value.toLocaleString("he-IL")}`;
}

export function daysText(days: number | null): string {
  if (days == null) return "אין תאריך";
  if (days < 0) return `פג לפני ${Math.abs(days)} ימים`;
  if (days === 0) return "פג היום";
  return `נותרו ${days} ימים`;
}

/** Share of the warranty already used, 0 to 1. Null when there is no end date. */
export function warrantyUsed(purchase: string | null, end: string | null): number | null {
  if (!purchase || !end) return null;
  const start = new Date(purchase).getTime();
  const stop = new Date(end).getTime();
  const now = Date.now();
  if (stop <= start) return 1;
  return Math.min(1, Math.max(0, (now - start) / (stop - start)));
}
