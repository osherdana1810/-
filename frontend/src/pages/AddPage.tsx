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
  const [scanOpen, setScanOpen] = useState(false);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // On phones the system picker already offers "camera" or "gallery"; on desktops we offer both explicitly.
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
    setScanOpen(false);
    setCamera(false);
    setAiKeys([]);
    if (!FILE_EXTENSION.test(selected.name)) {
      setError("הקובץ לא נתמך. בחרו JPG, PNG, WebP או PDF. תמונת HEIC אפשר לשמור קודם כ-JPG.");
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setError("הקובץ גדול מדי. בחרו קובץ עד 10MB.");
      return;
    }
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
        <p className="muted">אפשר לסרוק קבלה או תעודת אחריות, או למלא את הפרטים ידנית.</p>
      </div>

      <section className="card stack">
        <h2>סריקה או צילום של קבלה / תעודת אחריות <span className="hint">(לא חובה)</span></h2>
        <p className="muted small">הפרטים מזוהים אוטומטית, ותוכלו לבדוק ולתקן לפני השמירה. שום דבר לא נשמר בלי אישור שלכם.</p>

        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          hidden
          aria-label="בחירת קובץ"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = "";
            if (picked) chooseFile(picked);
          }}
        />

        {!scanOpen && !camera && (
          <button
            className="btn primary scan-button"
            onClick={() => (touch ? fileInput.current?.click() : setScanOpen(true))}
          >
            📷 סרוק / צלם קבלה או אחריות
          </button>
        )}

        {scanOpen && !camera && (
          <div className="row">
            <button className="btn primary" onClick={() => setCamera(true)}>צילום במצלמת המחשב</button>
            <button className="btn" onClick={() => fileInput.current?.click()}>בחירת קובץ (JPG, PNG, PDF)</button>
            <button className="btn" onClick={() => setScanOpen(false)}>ביטול</button>
          </div>
        )}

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
            {scanState === "analyzing" && <div className="notice" role="status">מנתח את המסמך…</div>}
            {scanState === "done" && (
              <div className="notice" role="status">
                {aiKeys.length > 0
                  ? `זיהינו ${aiKeys.length} שדות. השדות המסומנים בכחול זוהו אוטומטית. בדקו ותקנו לפני השמירה.`
                  : "לא הצלחנו לזהות פרטים במסמך. מלאו ידנית."}
              </div>
            )}
            {!aiEnabled && <p className="hint">אפשר לצרף את הקובץ ולמלא את הפרטים ידנית.</p>}
            {file && aiEnabled && scanState !== "analyzing" && (
              <button className="btn" onClick={() => void analyze(file)}>נסו לזהות שוב</button>
            )}
            <label>
              סוג המסמך שנשמר
              <select value={kind} onChange={(e) => setKind(e.target.value as "receipt" | "warranty")}>
                <option value="receipt">קבלה</option>
                <option value="warranty">תעודת אחריות</option>
              </select>
            </label>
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
        <button type="submit" className="btn primary add-save" disabled={busy !== null || scanState === "analyzing"}>{busy ?? "שמירת מוצר"}</button>
      </form>
    </div>
  );
}
