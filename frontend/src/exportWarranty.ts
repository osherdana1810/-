import { strToU8, zipSync } from "fflate";
import type { Product } from "./api";
import { STATUS_LABEL } from "./format";

const sheetNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageNs = "http://schemas.openxmlformats.org/package/2006/relationships";
const headers = ["שם המוצר", "יצרן", "דגם", "חנות", "חדר", "תאריך קנייה", "סיום אחריות", "מצב האחריות", "ימים עד הסיום", "מחיר", "מטבע"];

function text(value: string): string {
  return value.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replace(/_x[\da-f]{4}_/gi, (match) => `_x005F_${match.slice(1)}`)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#13;");
}

export function exportWarranty(products: readonly Product[]) {
  const rows = [headers, ...products.map((p) => [
    p.name, p.brand, p.model, p.store, p.room, p.purchase_date, p.end_date,
    STATUS_LABEL[p.status], p.days_left, p.price, p.price == null ? null : p.currency ?? "ILS",
  ])];
  const sheetRows = rows.map((cells, index) => {
    const row = index + 1;
    return `<row r="${row}">${cells.map((value, col) => {
      if (value == null) return "";
      const coord = `${"ABCDEFGHIJK"[col]}${row}`;
      if (typeof value === "number") return Number.isFinite(value) ? `<c r="${coord}"><v>${value}</v></c>` : "";
      // Explicit text cells: an entered product name is never an Excel formula.
      return `<c r="${coord}" t="inlineStr"><is><t xml:space="preserve">${text(value.slice(0, 32767))}</t></is></c>`;
    }).join("")}</row>`;
  }).join("");
  const files = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${packageNs}"><Relationship Id="rId1" Type="${relNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${sheetNs}" xmlns:r="${relNs}"><sheets><sheet name="אחריות" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${packageNs}"><Relationship Id="rId1" Type="${relNs}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${sheetNs}"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="11" width="19" customWidth="1"/></cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:K${rows.length}"/></worksheet>`,
  };
  const archive = zipSync(Object.fromEntries(Object.entries(files).map(([name, contents]) => [name, strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${contents}`)])), { level: 3 });
  const url = URL.createObjectURL(new Blob([new Uint8Array(archive)], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  const a = document.createElement("a");
  a.href = url;
  a.download = "warranties.xlsx";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
