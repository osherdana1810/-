import { describe, expect, it } from "vitest";
import { receiptFields } from "./receiptFields";

describe("local OCR fields", () => {
  it("fills Hebrew labels, purchase date, amount and warranty in months", () => {
    expect(receiptFields('שם המוצר: מצלמה דיגיטלית\nיצרן: Canon\nדגם: R50\nחנות: צילום לדוגמה\nתאריך רכישה: 4/12/2026\nסה״כ לתשלום: ₪1,885.50\nאחריות: 2 שנים')).toEqual({name:"מצלמה דיגיטלית",brand:"Canon",model:"R50",store:"צילום לדוגמה",purchase_date:"2026-12-04",price:1885.5,warranty_months:24});
  });
  it("leaves absent fields, foreign totals, ambiguous dates and conflicts blank", () => {
    expect(receiptFields('Date: 02/03/2021\nModel: X100\nModel: X200\nTotal USD 900.00\nSubtotal 865.00\nExpiry 11/20/2024')).toEqual({});
  });
  it("reads an unambiguous English date without treating an expiry as a purchase", () => {
    expect(receiptFields('Purchase Date: Dec 14, 2025\nValid until Apr 17, 2027\nRetail Price: USD 850.00')).toEqual({purchase_date:"2025-12-14"});
  });
  it("reads a labeled day-first date column without using a foreign amount in the ILS field", () => {
    expect(receiptFields('Summe EUR 34,09\nDatum Uhrzeit Filiale Pos Bed Bon\n04.12.20 09:36 0005027')).toEqual({purchase_date:"2020-12-04"});
  });
  it("ignores conflicting totals and non-existent dates", () => {
    expect(receiptFields('Date: 2026-02-31\nGrand total ILS 200.00\nTotal paid ILS 150.00')).toEqual({});
  });
});
