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

export default function AddPage({ onSaved }: { onSaved: (id: number) => void }) {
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
  const manualEdits = useRef(new Set<ScanField>());
  const scanAbort = useRef<AbortController | null>(null);
  useEffect(() => () => scanAbort.current?.abort(), []);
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
    scanAbort.current?.abort();
    const controller = new AbortController();
    scanAbort.current = controller;
    setScanState("analyzing");
    setError(null);
    let timeout = 0;
    try {
      const result = import("../browserOcr").then(({ recognizeReceipt }) => recognizeReceipt(selected, controller.signal));
      const timeoutResult = new Promise<never>((_, reject) => {
        timeout = window.setTimeout(() => reject(new Error("Recognition timed out")), 45000);
      });
      const raw = await Promise.race([result, timeoutResult]);
      if (scanAbort.current !== controller || controller.signal.aborted) return;
      const found = detectedFields(raw);
      const keys = detectedKeys(found).filter((key) => !manualEdits.current.has(key));
      const safe = Object.fromEntries(keys.map((key) => [key, found[key]]));
      setForm((f) => ({ ...f, ...safe }));
      setAiKeys(keys);
      setScanState("done");
    } catch {
      if (scanAbort.current !== controller || controller.signal.aborted) return;
      setScanState("error");
      setError("הזיהוי לא הצליח. אפשר למלא את הפרטים ידנית ולשמור עם המסמך.");
    } finally {
      window.clearTimeout(timeout);
      controller.abort();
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
    setForm((f) => ({ ...f, ...Object.fromEntries(aiKeys.filter((key) => !manualEdits.current.has(key)).map((key) => [key, EMPTY[key]])) }));
    setAiKeys([]);
    setFile(selected);
    void analyze(selected);
  }

  function setField(key: ScanField, value: string) {
    manualEdits.current.add(key);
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
        <p id="scan-required" className="muted small">צריך לצרף תמונה או קובץ PDF כדי לשמור את המוצר. הזיהוי נעשה במכשיר, בלי לשלוח את המסמך לשירות זיהוי. אם חסר פרט, השלימו אותו ידנית.</p>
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
            {scanState === "analyzing" && (
              <button className="btn" type="button" onClick={() => {
                scanAbort.current?.abort();
                setScanState("idle");
              }}>דלגו ומלאו ידנית</button>
            )}
            {scanState === "error" && (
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
