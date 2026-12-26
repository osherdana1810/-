import { useEffect, useRef, useState } from "react";
import { api, openDocument, type Product } from "../api";
import StatusBadge from "../components/StatusBadge";
import WarrantyMeter from "../components/WarrantyMeter";
import { downloadWarrantyCalendar } from "../warrantyCalendar";
import { daysText, formatDate, formatMoney } from "../format";

export default function DetailPage({
  id, justSaved = false, disclaimer, aiEnabled, onBack,
}: { id: number; justSaved?: boolean; disclaimer: string; aiEnabled: boolean; onBack: () => void }) {
  const savedHeading = useRef<HTMLHeadingElement>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [sender, setSender] = useState("");
  const [letter, setLetter] = useState<{ channel: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.product(id).then(setProduct).catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (justSaved && product) {
      window.scrollTo({ top: 0, behavior: "instant" });
      savedHeading.current?.focus({ preventScroll: true });
    }
  }, [justSaved, product]);

  if (error) return <div className="alert" role="alert">{error}</div>;
  if (!product) return <div className="muted">טוען…</div>;

  async function ask() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.ask(id, question);
      setAnswer(res.answer);
    } catch (e) {
      setError(e instanceof Error ? e.message : "השאלה נכשלה");
    } finally {
      setBusy(false);
    }
  }

  async function draft(channel: "whatsapp" | "email") {
    setError(null);
    try {
      const res = await api.letter(id, channel, problem, sender);
      const text = channel === "email" && res.subject ? `נושא: ${res.subject}\n\n${res.body}` : res.body;
      setLetter({ channel, text });
    } catch (e) {
      setError(e instanceof Error ? e.message : "לא ניתן ליצור טיוטה");
    }
  }

  async function remove() {
    if (!window.confirm(`למחוק את ${product!.name} ואת המסמכים שלו?`)) return;
    await api.deleteProduct(id);
    onBack();
  }

  return (
    <div className="stack-lg">
      <button className="link" onClick={onBack}>← חזרה לבית</button>
      <section className="card stack detail-overview">
        {justSaved && <p className="notice" role="status">המוצר נשמר בהצלחה.</p>}
        <div className="row between">
          <h1 ref={savedHeading} tabIndex={justSaved ? -1 : undefined}>{product.name}</h1>
          <StatusBadge status={product.status} />
        </div>
        <div className="small">{daysText(product.days_left)}</div>
        <WarrantyMeter purchase={product.purchase_date} end={product.end_date} />
        <dl className="facts">
          <dt>יצרן / דגם</dt><dd>{[product.brand, product.model].filter(Boolean).join(" ") || "—"}</dd>
          <dt>חנות</dt><dd>{product.store || "—"}</dd>
          <dt>תאריך קנייה</dt><dd>{formatDate(product.purchase_date)}</dd>
          <dt>סיום אחריות</dt><dd>{formatDate(product.end_date)}</dd>
          <dt>מחיר</dt><dd>{formatMoney(product.price, product.currency)}</dd>
          <dt>חדר</dt><dd>{product.room || "—"}</dd>
          <dt>טלפון שירות</dt><dd>{product.support_phone ? <a href={`tel:${product.support_phone}`}>{product.support_phone}</a> : "—"}</dd>
        </dl>
        <div className="row">
          <button className="btn primary" type="button" aria-describedby="calendar-help" disabled={!product.end_date} onClick={() => {
            if (!product.end_date) return;
            try { downloadWarrantyCalendar(product.id, product.name, product.end_date); }
            catch { setError("לא הצלחנו להכין את קובץ היומן."); }
          }}>הוספת סיום האחריות ליומן</button>
          <button className="btn danger" onClick={remove}>מחיקת המוצר</button>
        </div>
        <p id="calendar-help" className="muted small">{product.end_date ? "פתחו את הקובץ שירד ואשרו את הוספת האירוע ליומן." : "הכפתור זמין רק כשיש למוצר תאריך סיום אחריות."}</p>
      </section>

      <section className="card stack">
        <h2>מסמכים</h2>
        {(product.documents ?? []).length === 0 && <p className="muted">אין מסמכים שמורים למוצר הזה.</p>}
        <ul className="list">
          {(product.documents ?? []).map((d) => (
            <li key={d.id} className="row between">
              <span>{d.kind === "receipt" ? "קבלה" : "תעודת אחריות"} · {formatDate(d.uploaded_at.slice(0, 10))}</span>
              <button className="btn" onClick={() => openDocument(d.id).catch((e) => setError(e.message))}>פתיחה</button>
            </li>
          ))}
        </ul>
      </section>

      {aiEnabled && (
        <section className="card stack">
          <h2>שאלה על תנאי האחריות</h2>
          <p className="notice small">{disclaimer}</p>
          <textarea rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="למשל: האם התקלה הזו מכוסה?" />
          <button className="btn primary" onClick={ask} disabled={busy || !question.trim()}>שליחה</button>
          {answer && <div className="answer" role="status">{answer}</div>}
        </section>
      )}

      <section className="card stack">
        <h2>המוצר התקלקל?</h2>
        <p className="muted small">הטיוטה נוצרת כאן בלבד. שום הודעה לא נשלחת בשמכם. העתיקו אותה ושלחו בעצמכם.</p>
        <label>
          מה התקלה?
          <textarea rows={3} value={problem} onChange={(e) => setProblem(e.target.value)} />
        </label>
        <label>
          השם שלכם (לא חובה)
          <input value={sender} onChange={(e) => setSender(e.target.value)} />
        </label>
        <div className="row">
          <button className="btn" onClick={() => draft("whatsapp")}>טיוטת WhatsApp</button>
          <button className="btn" onClick={() => draft("email")}>טיוטת מייל</button>
        </div>
        {letter && (
          <div className="stack">
            <textarea rows={8} readOnly value={letter.text} aria-label="טיוטת הפנייה" />
            <button className="btn" onClick={() => navigator.clipboard.writeText(letter.text)}>העתקה</button>
          </div>
        )}
      </section>
    </div>
  );
}
