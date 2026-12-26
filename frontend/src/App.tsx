import { useCallback, useEffect, useState } from "react";
import { api, getToken, setToken, SESSION_EXPIRED_EVENT, type Config, type User } from "./api";
import AuthPage from "./pages/AuthPage";
import HomePage from "./pages/HomePage";
import AddPage from "./pages/AddPage";
import DetailPage from "./pages/DetailPage";
import TimelinePage from "./pages/TimelinePage";
import SettingsPage from "./pages/SettingsPage";

type View =
  | { name: "home" }
  | { name: "add" }
  | { name: "timeline" }
  | { name: "settings" }
  | { name: "detail"; id: number; justSaved?: boolean };

const NAV: { name: View["name"]; label: string }[] = [
  { name: "home", label: "בית" },
  { name: "add", label: "הוספה" },
  { name: "timeline", label: "ציר זמן" },
  { name: "settings", label: "הגדרות" },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [config, setConfig] = useState<Config | null>(null);
  const [a11y, setA11y] = useState<Record<string, boolean>>({});
  const [view, setView] = useState<View>({ name: "home" });
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    api.config().then(setConfig).catch(() => setConfig(null));
    if (!getToken()) {
      setChecking(false);
      return;
    }
    api
      .me()
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    api.a11y().then(setA11y).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    const expired = () => {
      setUser(null);
      setView({ name: "home" });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, []);

  // Accessibility options are applied as classes on <html>; styles.css defines them.
  useEffect(() => {
    const root = document.documentElement;
    for (const key of Object.keys(a11y)) root.classList.toggle(`a11y-${key.replace(/_/g, "-")}`, a11y[key]);
  }, [a11y]);

  if (checking) return <div className="center muted">טוען…</div>;

  if (!user) {
    return (
      <AuthPage
        onSignedIn={(u) => {
          setUser(u);
          setView({ name: "home" });
        }}
      />
    );
  }

  const current = view.name;
  const logout = () => {
    setToken(null);
    setUser(null);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">🧾 אחריותי</div>
        <nav aria-label="ניווט ראשי" className="nav">
          {NAV.map((item) => (
            <button
              key={item.name}
              className={current === item.name ? "nav-item active" : "nav-item"}
              aria-current={current === item.name ? "page" : undefined}
              onClick={() => setView({ name: item.name } as View)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="content">
        {view.name === "home" && (
          <HomePage key={version} lead={config?.reminder_lead_days ?? 30} onOpen={(id) => setView({ name: "detail", id })} onAdd={() => setView({ name: "add" })} />
        )}
        {view.name === "add" && (
          <AddPage
            aiEnabled={config?.ai_enabled ?? false}
            onSaved={(id) => {
              refresh();
              setView({ name: "detail", id, justSaved: true });
            }}
          />
        )}
        {view.name === "detail" && (
          <DetailPage
            key={view.id}
            id={view.id}
            justSaved={view.justSaved}
            disclaimer={config?.disclaimer ?? ""}
            aiEnabled={config?.ai_enabled ?? false}
            onBack={() => {
              refresh();
              setView({ name: "home" });
            }}
          />
        )}
        {view.name === "timeline" && <TimelinePage lead={config?.reminder_lead_days ?? 30} onOpen={(id) => setView({ name: "detail", id })} />}
        {view.name === "settings" && (
          <SettingsPage
            email={user.email}
            options={config?.accessibility_options ?? {}}
            values={a11y}
            onToggle={async (key, enabled) => setA11y(await api.setA11y(key, enabled))}
            onLogout={logout}
            onDataDeleted={refresh}
          />
        )}
      </main>
    </div>
  );
}
