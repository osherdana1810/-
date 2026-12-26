import { useState } from "react";
import { api } from "../api";

export default function SettingsPage({
  email, options, values, onToggle, onLogout, onDataDeleted,
}: {
  email: string;
  options: Record<string, string>;
  values: Record<string, boolean>;
  onToggle: (key: string, enabled: boolean) => Promise<void>;
  onLogout: () => void;
  onDataDeleted: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function deleteData() {
    setError(null);
    try {
      await api.deleteMyData();
      setConfirm(false);
      onDataDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "המחיקה נכשלה");
    }
  }

  return (
    <div className="stack-lg narrow">
      <h1>הגדרות</h1>

      <section className="card stack">
        <h2>נגישות</h2>
        <p className="muted small">ההגדרות נשמרות בחשבון שלכם.</p>
        {Object.entries(options).map(([key, label]) => (
          <label key={key} className="toggle">
            <input type="checkbox" checked={!!values[key]} onChange={(e) => onToggle(key, e.target.checked)} />
            {label}
          </label>
        ))}
      </section>

      <section className="card stack">
        <h2>חשבון</h2>
        <p className="small">מחוברים כ-{email}</p>
        <button className="btn" onClick={onLogout}>התנתקות</button>
      </section>

      <section className="card stack">
        <h2>מחיקת כל הנתונים</h2>
        <p className="small">המוצרים והמסמכים שלכם יימחקו לצמיתות. החשבון נשאר.</p>
        <label className="toggle">
          <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          אני מבין/ה שהמחיקה בלתי הפיכה
        </label>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn danger" disabled={!confirm} onClick={deleteData}>מחיקת כל הנתונים</button>
      </section>
    </div>
  );
}
