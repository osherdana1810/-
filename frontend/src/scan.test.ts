import { describe, expect, it } from "vitest";
import { detectedFields, detectedKeys } from "./scan";

describe("detectedFields", () => {
  it("keeps valid values and trims text", () => {
    expect(
      detectedFields({ name: "  מדיח כלים  ", store: "חנות", price: "2190", purchase_date: "2026-11-02", warranty_months: 24 }),
    ).toEqual({ name: "מדיח כלים", store: "חנות", price: 2190, purchase_date: "2026-11-02", warranty_months: 24 });
  });

  it("drops empty, null and wrong-type values", () => {
    expect(detectedFields({ name: "   ", brand: null, model: 42, price: "abc", warranty_months: null })).toEqual({});
  });

  it("rejects impossible dates", () => {
    expect(detectedFields({ purchase_date: "2026-02-30" })).toEqual({});
    expect(detectedFields({ purchase_date: "02/11/2026" })).toEqual({});
    expect(detectedFields({ purchase_date: "2026-11-02" })).toEqual({ purchase_date: "2026-11-02" });
  });

  it("rejects warranty outside 0..240 and non-integer months", () => {
    expect(detectedFields({ warranty_months: 300 })).toEqual({});
    expect(detectedFields({ warranty_months: -1 })).toEqual({});
    expect(detectedFields({ warranty_months: 12.5 })).toEqual({});
    expect(detectedFields({ warranty_months: 0 })).toEqual({ warranty_months: 0 });
  });

  it("rejects negative and non-finite prices", () => {
    expect(detectedFields({ price: -5 })).toEqual({});
    expect(detectedFields({ price: Infinity })).toEqual({});
    expect(detectedFields({ price: 0 })).toEqual({ price: 0 });
  });

  it("ignores keys the form does not use", () => {
    expect(detectedFields({ currency: "USD", room: "מטבח", random: "x" })).toEqual({});
  });
});

describe("detectedKeys", () => {
  it("lists only filled fields in display order", () => {
    expect(detectedKeys({ warranty_months: 24, name: "x", price: 0 })).toEqual(["name", "price", "warranty_months"]);
  });
});
