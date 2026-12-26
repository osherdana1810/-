import { describe, expect, it } from "vitest";
import { warrantyCalendar } from "./warrantyCalendar";

describe("calendar export", () => {
  it("exports an all-day private event on the exact end date, with an exclusive next day", () => {
    const calendar = warrantyCalendar(18,"שואב אבק", "2026-12-31", new Date("2026-12-25T13:14:15.900Z"));
    expect(calendar).toContain("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n");
    expect(calendar).toContain("DTSTAMP:20261225T131415Z\r\n");
    expect(calendar).toContain("SUMMARY:סיום אחריות: שואב אבק\r\nCLASS:PRIVATE\r\n");
  });
  it("folds UTF-8 lines and does not allow product text to inject calendar properties", () => {
    const calendar = warrantyCalendar(10,"יתכן, יש; \\ לי\nATTENDEE:evil@example.invalid " + "א".repeat(80), "2028-02-29");
    expect(calendar).not.toContain("\r\nATTENDEE:");
    expect(calendar.replace(/\r\n /g,"")).toContain("יתכן\\, יש\\; \\\\ לי\\nATTENDEE:");
    expect(calendar.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
  });
  it("refuses missing or impossible end dates", () => expect(() => warrantyCalendar(1,"x","2026-02-29")).toThrow());
});
