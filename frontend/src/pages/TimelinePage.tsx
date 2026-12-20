import { useEffect, useState } from "react";
import { api, type Product } from "../api";
import StatusBadge from "../components/StatusBadge";
import { formatDate } from "../format";

export default function TimelinePage({ onOpen }: { lead: number; onOpen: (id: number) => void }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.products().then(setProducts).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="alert" role="alert">{error}</div>;
  if (!products) return <div className="muted">טוען…</div>;

  const dated = products.filter((p) => p.end_date).sort((a, b) => a.end_date!.localeCompare(b.end_date!));
  const undated = products.filter((p) => !p.end_date);
  const byYear = new Map<string, Product[]>();
  for (const p of dated) {
    const year = p.end_date!.slice(0, 4);
    byYear.set(year, [...(byYear.get(year) ?? []), p]);
  }

  return (
    <div className="stack-lg">
      <h1>ציר זמן של אחריות</h1>
      {[...byYear.entries()].map(([year, items]) => (
        <section key={year} className="stack">
          <h2>{year}</h2>
          <ol className="timeline">
            {items.map((p) => (
              <li key={p.id} className="card row between">
                <div>
                  <button className="link" onClick={() => onOpen(p.id)}>{p.name}</button>
                  <div className="muted small">עד {formatDate(p.end_date)}</div>
                </div>
                <StatusBadge status={p.status} />
              </li>
            ))}
          </ol>
        </section>
      ))}
      {undated.length > 0 && (
        <section className="stack">
          <h2>בלי תאריך קנייה</h2>
          <ul className="list">
            {undated.map((p) => (
              <li key={p.id}><button className="link" onClick={() => onOpen(p.id)}>{p.name}</button></li>
            ))}
          </ul>
        </section>
      )}
      {products.length === 0 && <p className="muted">אין עדיין מוצרים בציר הזמן.</p>}
    </div>
  );
}
