import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, type ProductInput } from "../api";
import CameraCapture from "../components/CameraCapture";
import { detectedFields, detectedKeys, type ScanField } from "../scan";
import "./add.css";

const EMPTY: ProductInput = {
  name: "", brand: "", model: "", store: "", price: null, purchase_date: "", warranty_months: null, room: "", support_phone: "",
};
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const FILE_EXTENSION = /\.(jpe?g|png|webp|pdf)$/i;

type ScanState = "idle" | "analyzing" | "done" | "error";

export default function AddPage({ aiEnabled, onSaved }: { aiEnabled: boolean; onSaved: (id: number) => void }) {
  const [form, setForm] = useState<ProductInput>(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [kind, setKind] = useState<"receipt" | "warranty">("receipt");
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [aiKeys, setAiKeys] = useState<ScanField[]>([]);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const working = busy !== null || scanState === "analyzing";
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function analyze(selected: File) {
    setScanState("analyzing");
    setError(null);
    try {
      const { fields } = await api.extract(selected);
      const found = detectedFields(fields as Record<string, unknown>);
      setForm((f) => ({ ...f, ...found }));
      setAiKeys(detectedKeys(found));
      setScanState("done");
    } catch (err) {
      setScanState("error");
      setError(err instanceof Error ? err.message : "הזיהוי נכשל. מלאו את הפרטים ידנית.");
    }
  }

  function chooseFile(selected: File) {
    setCamera(false);
    if (!FILE_EXTENSION.test(selected.name)) {
      setError("הקובץ לא נתמך. בחרו JPG, PNG, WebP או PDF. תמונת HEIC אפשר לשמור קודם כ-JPG.");
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setError("הקובץ גדול מדי. בחרו קובץ עד 10MB.");
      return;
    }
    setError(null);
    setAiKeys([]);
    setFile(selected);
    if (aiEnabled) void analyze(selected);
    else setScanState("idle");
  }

  function setField(key: keyof ProductInput, value: string) {
    setAiKeys((keys) => keys.filter((k) => k !== key));
    setForm((f) => ({ ...f, [key]: key === "price" || key === "warranty_months" ? (value === "" ? null : Number(value)) : value }));
  }

  const aiClass = (key: ScanField) => (aiKeys.includes(key) ? "ai-detected" : undefined);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!file || working) return;
    setError(null);
    setBusy("שומר…");
    try {
      const product = await api.createProductWithDocument({
        ...form,
        purchase_date: form.purchase_date || null,
        room: form.room || null,
      }, kind, file);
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
        <p className="muted">צרפו קבלה או תעודת אחריות, ואז מלאו את פרטי המוצר.</p>
      </div>

      <section className="card stack add-documents" aria-labelledby="scan-title">
        <h2 id="scan-title">קבלה או תעודת אחריות</h2>
        <p id="scan-required" className="muted small">צריך לצרף תמונה או קובץ PDF כדי לשמור את המוצר.{aiEnabled ? " אם זיהינו פרטים, תוכלו לבדוק ולתקן אותם לפני השמירה." : " את הפרטים ממלאים ידנית."}</p>
        <label>
          סוג המסמך
          <select value={kind} onChange={(e) => setKind(e.target.value as "receipt" | "warranty")} disabled={working}>
            <option value="receipt">קבלה</option>
            <option value="warranty">תעודת אחריות</option>
          </select>
        </label>
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden aria-label="קובץ מהמצלמה" onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          if (picked) chooseFile(picked);
        }} />
        <input ref={fileInput} type="file" accept={ACCEPT} hidden aria-label="תמונה או קובץ PDF" onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          if (picked) chooseFile(picked);
        }} />
        <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="תמונה קיימת" onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = "";
          if (picked) chooseFile(picked);
        }} />
        {!camera && <div className="row scan-actions">
          <button className="btn primary" type="button" disabled={working} onClick={() => touch ? cameraInput.current?.click() : setCamera(true)}>צילום במצלמה</button>
          <button className="btn" type="button" disabled={working} onClick={() => photoInput.current?.click()}>בחירת תמונה</button>
          <button className="btn" type="button" disabled={working} onClick={() => fileInput.current?.click()}>בחירת קובץ</button>
        </div>}

        {camera && (
          <CameraCapture
            onCapture={(captured) => chooseFile(captured)}
            onCancel={() => setCamera(false)}
          />
        )}

        {file && (
          <div className="scan-result stack">
            {previewUrl ? (
              <img src={previewUrl} alt="תצוגה מקדימה של המסמך שנבחר" className="scan-preview" />
            ) : (
              <p className="small">קובץ שנבחר: {file.name}</p>
            )}
            {scanState === "analyzing" && <div className="notice scan-notice" role="status">מנתח את המסמך…</div>}
            {scanState === "done" && (
              <div className="notice scan-notice" role="status">
                {aiKeys.length > 0
                  ? `זיהינו ${aiKeys.length} שדות. סימנו את השדות שמילאנו. בדקו ותקנו לפני השמירה.`
                  : "לא הצלחנו לזהות פרטים במסמך. מלאו ידנית."}
              </div>
            )}
            {!aiEnabled && <p className="hint">המסמך צורף. אפשר להמשיך למלא את הפרטים.</p>}
            {file && aiEnabled && scanState !== "analyzing" && (
              <button className="btn" type="button" disabled={working} onClick={() => void analyze(file)}>נסו לזהות שוב</button>
            )}
          </div>
        )}
        {error && <div className="alert" role="alert">{error}</div>}
      </section>

      <form className="card stack" onSubmit={save}>
        <h2>פרטי המוצר</h2>
        <label className={aiClass("name")}>
          שם המוצר *
          <input required value={form.name} onChange={(e) => setField("name", e.target.value)} />
        </label>
        <div className="grid-2">
          <label className={aiClass("brand")}>
            יצרן
            <input value={form.brand ?? ""} onChange={(e) => setField("brand", e.target.value)} />
          </label>
          <label className={aiClass("model")}>
            דגם
            <input value={form.model ?? ""} onChange={(e) => setField("model", e.target.value)} />
          </label>
          <label className={aiClass("store")}>
            חנות
            <input value={form.store ?? ""} onChange={(e) => setField("store", e.target.value)} />
          </label>
          <label className={aiClass("price")}>
            מחיר (₪)
            <input type="number" min={0} step="0.01" value={form.price ?? ""} onChange={(e) => setField("price", e.target.value)} />
          </label>
          <label className={aiClass("purchase_date")}>
            תאריך קנייה
            <input type="date" value={form.purchase_date ?? ""} onChange={(e) => setField("purchase_date", e.target.value)} />
          </label>
          <label className={aiClass("warranty_months")}>
            תקופת אחריות (חודשים)
            <input type="number" min={0} max={240} value={form.warranty_months ?? ""} onChange={(e) => setField("warranty_months", e.target.value)} />
          </label>
          <label>
            חדר
            <input value={form.room ?? ""} onChange={(e) => setForm((f) => ({ ...f, room: e.target.value }))} placeholder="למשל: מטבח" />
          </label>
          <label>
            טלפון שירות
            <input value={form.support_phone ?? ""} onChange={(e) => setForm((f) => ({ ...f, support_phone: e.target.value }))} />
          </label>
        </div>
        <button type="submit" className="btn primary add-save" disabled={!file || working} aria-describedby="scan-required">{busy ?? "שמירת מוצר"}</button>
      </form>
    </div>
  );
}
