import { useEffect, useMemo, useState } from "react";
import { api, type Product } from "../api";
import StatusBadge from "../components/StatusBadge";
import WarrantyMeter from "../components/WarrantyMeter";
import { daysText, formatMoney } from "../format";

export default function HomePage({ onOpen, onAdd }: { lead: number; onOpen: (id: number) => void; onAdd: () => void }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [rooms, setRooms] = useState<string[]>([]);
  const [room, setRoom] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.products().then(setProducts).catch((e) => setError(e.message));
    api.rooms().then(setRooms).catch(() => setRooms([]));
  }, []);

  const visible = useMemo(
    () => (products ?? []).filter((p) => !room || p.room === room),
    [products, room],
  );

  if (error) return <div className="alert" role="alert">{error}</div>;
  if (!products) return <div className="muted">טוען…</div>;

  const total = products.reduce((sum, p) => sum + (p.price ?? 0), 0);
  const attention = products.filter((p) => p.status === "soon" || p.status === "expired");

  return (
    <div className="stack-lg">
      <section className="hero">
        <div>
          <div className="muted small">סך המכשירים המבוטחים</div>
          <div className="hero-number">{products.length}</div>
        </div>
        <div>
          <div className="muted small">שווי מצטבר</div>
          <div className="hero-number">{formatMoney(total)}</div>
        </div>
        <div>
          <div className="muted small">דורשים תשומת לב</div>
          <div className="hero-number">{attention.length}</div>
        </div>
      </section>

      {attention.length > 0 && (
        <section className="banner" role="status">
          <strong>{attention.length} אחריות דורשות תשומת לב</strong>
          <ul>
            {attention.map((p) => (
              <li key={p.id}>
                <button className="link" onClick={() => onOpen(p.id)}>{p.name}</button> · {daysText(p.days_left)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="row between">
        <h2>המוצרים שלי</h2>
        <button className="btn primary" onClick={onAdd}>הוספת מוצר</button>
      </div>

      {rooms.length > 0 && (
        <div className="chips" role="group" aria-label="סינון לפי חדר">
          <button className={room === null ? "chip active" : "chip"} onClick={() => setRoom(null)}>הכול</button>
          {rooms.map((r) => (
            <button key={r} className={room === r ? "chip active" : "chip"} onClick={() => setRoom(r)}>{r}</button>
          ))}
        </div>
      )}

      {products.length === 0 && (
        <div className="card empty">
          <p>עוד אין מוצרים. הוסיפו קבלה או תעודת אחריות כדי להתחיל.</p>
          <button className="btn primary" onClick={onAdd}>הוספת מוצר ראשון</button>
        </div>
      )}

      <div className="grid">
        {visible.map((p) => (
          <article key={p.id} className="card product">
            <div className="row between">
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
