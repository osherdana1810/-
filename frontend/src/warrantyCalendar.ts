const escapeText = (value: string) => value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[;,]/g, (ch) => `\\${ch}`);

function fold(line: string) {
  const encoder = new TextEncoder();
  const result: string[] = [];
  let part = "", length = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) { result.push(part); part = " "; length = 1; }
    part += char;
    length += bytes;
  }
  return [...result, part].join("\r\n");
}

export function warrantyCalendar(id: number, name: string, date: string, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Missing warranty end date");
  const start = new Date(`${date}T00:00:00Z`);
  if (isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== date) throw new Error("Invalid warranty end date");
  const next = new Date(start.getTime() + 86_400_000).toISOString().slice(0, 10);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Achrayuti//Warranty End//HE", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:warranty-end-${id}-${date}@achrayuti`,
    `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
    `DTSTART;VALUE=DATE:${date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${next.replace(/-/g, "")}`,
    `SUMMARY:${escapeText(`סיום אחריות: ${name}`)}`, "CLASS:PRIVATE", "TRANSP:TRANSPARENT",
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}

export function downloadWarrantyCalendar(id: number, name: string, date: string) {
  const file = new Blob([warrantyCalendar(id, name, date)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "warranty-end.ics";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
