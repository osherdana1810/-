import { useEffect, useMemo, useState } from "react";
import { api, type Product } from "../api";
import StatusBadge from "../components/StatusBadge";
import WarrantyMeter from "../components/WarrantyMeter";
import { daysText, formatDate, formatMoney } from "../format";
import "./home.css";

type Filter = "all" | "soon" | "expired";
const MONTH_WINDOW = 30;
const REMINDER_WINDOW = 7;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "הכול" },
  { value: "soon", label: "פגות תוך 30 יום" },
  { value: "expired", label: "פג תוקף" },
];
const inDays = (p: Product, limit: number) => p.days_left !== null && p.days_left >= 0 && p.days_left <= limit;
const hasExpired = (p: Product) => p.days_left !== null && p.days_left < 0;

export default function HomePage({ onOpen, onAdd }: { lead: number; onOpen: (id: number) => void; onAdd: () => void }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [rooms, setRooms] = useState<string[]>([]);
  const [room, setRoom] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);

  useEffect(() => {
    api.products().then(setProducts).catch((e) => setError(e.message));
    api.rooms().then(setRooms).catch(() => setRooms([]));
  }, []);

  const visible = useMemo(() => {
    const search = query.trim().toLocaleLowerCase("he");
    return (products ?? []).filter((p) =>
      (!room || p.room === room) && p.name.toLocaleLowerCase("he").includes(search) &&
      (filter === "all" || (filter === "soon" ? inDays(p, MONTH_WINDOW) : hasExpired(p)))
    );
  }, [products, room, query, filter]);

  if (error) return <div className="alert" role="alert">{error}</div>;
  if (!products) return <div className="muted">טוען…</div>;

  const total = products.reduce((sum, p) => sum + (p.price ?? 0), 0);
  const expiring = products.filter((p) => inDays(p, MONTH_WINDOW));
  const expired = products.filter(hasExpired);
  const reminders = expiring.filter((p) => inDays(p, REMINDER_WINDOW))
    .sort((a, b) => (a.days_left ?? Infinity) - (b.days_left ?? Infinity));

  async function download() {
    if (!products?.length) return;
    setExporting(true);
    setExportError(false);
    try {
      const { exportWarranty } = await import("../exportWarranty");
      exportWarranty(products);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  function clearFilters() { setRoom(null); setQuery(""); setFilter("all"); }

  return (
    <div className="stack-lg home-page">
      <section className="hero home-summary" aria-label="סיכום המוצרים">
        <div data-metric="total">
          <div className="muted small">סך המוצרים</div>
          <div className="hero-number">{products.length}</div>
        </div>
        <div data-metric="soon">
          <div className="muted small">פגות תוך 30 יום</div>
          <div className="hero-number">{expiring.length}</div>
        </div>
        <div data-metric="expired">
          <div className="muted small">אחריות שכבר פגו</div>
          <div className="hero-number">{expired.length}</div>
        </div>
      </section>

      {reminders.length > 0 && (
        <section className="banner home-reminders" aria-labelledby="home-reminder-title">
          <h2 id="home-reminder-title">תזכורת לשבוע הקרוב</h2>
          <ul>
            {reminders.map((p) => (
              <li key={p.id}>
                <button className="link" onClick={() => onOpen(p.id)}>{p.name}</button>
                {` · ${p.days_left === 0 ? "מסתיימת היום" : p.days_left === 1 ? "מסתיימת מחר" : `מסתיימת בעוד ${p.days_left} ימים`} (${formatDate(p.end_date)})`}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="row between home-list-heading">
        <div>
          <h2>המוצרים שלי</h2>
          {products.length > 0 && <p className="muted small">שווי מצטבר: {formatMoney(total)}</p>}
        </div>
        {products.length > 0 && <div className="row home-list-actions">
          <button className="btn primary" onClick={onAdd}>הוספת מוצר</button>
          <button className="btn" onClick={download} disabled={exporting} title="הורדת כל המוצרים, גם כשמופעל סינון">
            {exporting ? "מכין קובץ…" : "ייצוא לאקסל"}
          </button>
        </div>}
      </div>
      {exportError && <p className="alert" role="alert">הייצוא לא הצליח. אפשר לנסות שוב.</p>}

      {products.length > 0 && <section className="card stack home-filters" aria-label="חיפוש וסינון מוצרים">
        <label>חיפוש לפי שם מוצר
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="למשל: מכונת קפה" />
        </label>
        <div className="chips" role="group" aria-label="סינון לפי מצב אחריות">
          {FILTERS.map(({ value, label }) => <button key={value} type="button"
            className={filter === value ? "chip active" : "chip"} aria-pressed={filter === value}
            onClick={() => setFilter(value)}>{label}</button>)}
        </div>
        {(filter !== "all" || query.trim() || room) && <p className="hint" aria-live="polite">{`מוצגים ${visible.length} מתוך ${products.length} מוצרים`}</p>}
      </section>}

      {rooms.length > 0 && (
        <div className="chips" role="group" aria-label="סינון לפי חדר">
          <button className={room === null ? "chip active" : "chip"} aria-pressed={room === null} onClick={() => setRoom(null)}>כל החדרים</button>
          {rooms.map((r) => (
            <button key={r} className={room === r ? "chip active" : "chip"} aria-pressed={room === r} onClick={() => setRoom(r)}>{r}</button>
          ))}
        </div>
      )}

      {products.length === 0 && (
        <section className="card empty home-empty stack" aria-labelledby="home-empty-title">
          <span className="home-empty-mark" aria-hidden="true">+</span>
          <h3 id="home-empty-title">עוד אין מוצרים</h3>
          <p className="muted">הוסיפו את המוצר הראשון כדי לשמור את פרטי האחריות במקום אחד.</p>
          <button className="btn primary" onClick={onAdd}>הוספת מוצר</button>
        </section>
      )}

      {products.length > 0 && visible.length === 0 && <section className="card empty stack">
        <h3>לא נמצאו מוצרים שמתאימים לחיפוש</h3>
        <button className="btn" onClick={clearFilters}>ניקוי החיפוש והסינון</button>
      </section>}

      <div className="grid">
        {visible.map((p) => (
          <article key={p.id} className="card product">
            <div className="row between home-product-head">
              <h3>{p.name}</h3>
              <StatusBadge status={p.status} />
            </div>
            <div className="muted small">{[p.room, p.store].filter(Boolean).join(" · ") || "—"}</div>
            <div className="small">{daysText(p.days_left)}</div>
            <WarrantyMeter purchase={p.purchase_date} end={p.end_date} />
            <div className="row">
              <button className="btn" onClick={() => onOpen(p.id)}>פרטים</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
