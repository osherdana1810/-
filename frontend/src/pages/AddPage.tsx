import { useState, type FormEvent } from "react";
import { api, type ProductInput } from "../api";
import "./add.css";

const EMPTY: ProductInput = {
  name: "", brand: "", model: "", store: "", price: null, purchase_date: "", warranty_months: null, room: "", support_phone: "",
};

// Keys the AI may return; anything else is ignored.
const AI_KEYS: (keyof ProductInput)[] = ["name", "brand", "model", "store", "price", "purchase_date", "warranty_months"];

export default function AddPage({ aiEnabled, onSaved }: { aiEnabled: boolean; onSaved: (id: number) => void }) {
  const [form, setForm] = useState<ProductInput>(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<"receipt" | "warranty">("receipt");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const set = (key: keyof ProductInput, value: string) =>
    setForm((f) => ({ ...f, [key]: key === "price" || key === "warranty_months" ? (value === "" ? null : Number(value)) : value }));

  async function detect() {
    if (!file) return;
    setError(null);
    setNotice(null);
    setBusy("מזהה פרטים…");
    try {
      const { fields } = await api.extract(file);
      const next: Partial<ProductInput> = {};
      for (const key of AI_KEYS) {
        const value = fields[key];
        if (value !== null && value !== undefined && value !== "") (next as Record<string, unknown>)[key] = value;
      }
      setForm((f) => ({ ...f, ...next }));
      setNotice("הפרטים זוהו. בדקו ותקנו לפני השמירה.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "הזיהוי נכשל");
    } finally {
      setBusy(null);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy("שומר…");
    try {
      const product = await api.createProduct({
        ...form,
        purchase_date: form.purchase_date || null,
        room: form.room || null,
      });
      if (file) await api.uploadDocument(product.id, kind, file);
      onSaved(product.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "השמירה נכשלה");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="stack-lg narrow add-page">
      <div>
        <h1>הוספת מוצר</h1>
        <p className="muted">אפשר למלא את הפרטים ידנית. לא צריך קבלה או זיהוי אוטומטי.</p>
      </div>

      <details className="card add-documents">
        <summary>צירוף קבלה או תעודת אחריות <span className="hint">(לא חובה)</span></summary>
        <div className="stack add-document-fields">
          <label>
            סוג המסמך
            <select value={kind} onChange={(e) => setKind(e.target.value as "receipt" | "warranty")}>
              <option value="receipt">קבלה</option>
              <option value="warranty">תעודת אחריות</option>
            </select>
          </label>
          <label>
            קובץ (תמונה או PDF עד 10MB)
            <input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          {file && aiEnabled && (
            <button className="btn" onClick={detect} disabled={busy !== null}>זיהוי פרטים עם AI</button>
          )}
          {file && !aiEnabled && <p className="hint">אפשר לצרף את הקובץ ולמלא את הפרטים ידנית.</p>}
        </div>
      </details>

      <form className="card stack" onSubmit={save}>
        <h2>פרטי המוצר</h2>
        <label>
          שם המוצר *
          <input required value={form.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <div className="grid-2">
          <label>
            יצרן
            <input value={form.brand ?? ""} onChange={(e) => set("brand", e.target.value)} />
          </label>
          <label>
            דגם
            <input value={form.model ?? ""} onChange={(e) => set("model", e.target.value)} />
          </label>
          <label>
            חנות
            <input value={form.store ?? ""} onChange={(e) => set("store", e.target.value)} />
          </label>
          <label>
            מחיר (₪)
            <input type="number" min={0} step="0.01" value={form.price ?? ""} onChange={(e) => set("price", e.target.value)} />
          </label>
          <label>
            תאריך קנייה
            <input type="date" value={form.purchase_date ?? ""} onChange={(e) => set("purchase_date", e.target.value)} />
          </label>
          <label>
            תקופת אחריות (חודשים)
            <input type="number" min={0} max={240} value={form.warranty_months ?? ""} onChange={(e) => set("warranty_months", e.target.value)} />
          </label>
          <label>
            חדר
            <input value={form.room ?? ""} onChange={(e) => set("room", e.target.value)} placeholder="למשל: מטבח" />
          </label>
          <label>
            טלפון שירות
            <input value={form.support_phone ?? ""} onChange={(e) => set("support_phone", e.target.value)} />
          </label>
        </div>
        {notice && <div className="notice" role="status">{notice}</div>}
        {error && <div className="alert" role="alert">{error}</div>}
        <button type="submit" className="btn primary add-save" disabled={busy !== null}>{busy ?? "שמירת מוצר"}</button>
      </form>
    </div>
  );
}
