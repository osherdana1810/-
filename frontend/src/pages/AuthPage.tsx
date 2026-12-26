import { useState, type FormEvent, type ReactNode } from "react";
import ReceiptMark from "../components/ReceiptMark";
import { api, setToken, type User } from "../api";

export default function AuthPage({ onSignedIn, accessibility }: { onSignedIn: (user: User) => void; accessibility: ReactNode }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const session = mode === "login" ? await api.login(email, password) : await api.register(email, password);
      setToken(session.token);
      onSignedIn(session.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "משהו השתבש");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="card auth-card">
        <h1 className="brand auth-title"><ReceiptMark /> אחריותי</h1>
        <p className="muted">כל האחריות שלכם, במקום אחד</p>
        {accessibility}
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={mode === "login"} className={mode === "login" ? "tab active" : "tab"} onClick={() => setMode("login")}>
            התחברות
          </button>
          <button role="tab" aria-selected={mode === "register"} className={mode === "register" ? "tab active" : "tab"} onClick={() => setMode("register")}>
            הרשמה
          </button>
        </div>
        <form onSubmit={submit} className="stack">
          <label>
            אימייל
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            סיסמה
            <input
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              minLength={mode === "register" ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode === "register" && <span className="hint">לפחות 8 תווים</span>}
          </label>
          {error && <div className="alert" role="alert">{error}</div>}
          <button className="btn primary" disabled={busy}>
            {mode === "login" ? "התחברות" : "יצירת חשבון"}
          </button>
        </form>
      </div>
    </div>
  );
}
