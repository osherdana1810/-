import { useCallback, useEffect, useState } from "react";
import { api, getToken, setToken, SESSION_EXPIRED_EVENT, type Config, type User } from "./api";
import AuthPage from "./pages/AuthPage";
import HomePage from "./pages/HomePage";
import AddPage from "./pages/AddPage";
import DetailPage from "./pages/DetailPage";
import TimelinePage from "./pages/TimelinePage";
import SettingsPage from "./pages/SettingsPage";
import ReceiptMark from "./components/ReceiptMark";
import { AccessibilityButton, type AccessibilityPrefs } from "./components/Accessibility";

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

const VISITOR_PREFS_KEY = "warranty.visitor-a11y";

function readVisitorPrefs(): AccessibilityPrefs {
  try {
    const stored = JSON.parse(localStorage.getItem(VISITOR_PREFS_KEY) ?? "{}");
    return stored && typeof stored === "object"
      ? Object.fromEntries(Object.entries(stored).filter(([, value]) => typeof value === "boolean")) as AccessibilityPrefs
      : {};
  } catch {
    return {};
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [config, setConfig] = useState<Config | null>(null);
  const [accountPrefs, setAccountPrefs] = useState<AccessibilityPrefs | null>(null);
  const [visitorPrefs, setVisitorPrefs] = useState(readVisitorPrefs);
  const a11y = user ? accountPrefs ?? visitorPrefs : visitorPrefs;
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
    let active = true;
    api.a11y().then((prefs) => { if (active) setAccountPrefs(prefs); }).catch(() => undefined);
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    const expired = () => {
      setAccountPrefs(null);
      setUser(null);
      setView({ name: "home" });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, []);

  // Accessibility options are applied as classes on <html>; styles.css defines them.
  useEffect(() => {
    const root = document.documentElement;
    const classes = Object.entries(a11y)
      .filter(([key, enabled]) => enabled && /^[a-z][a-z0-9_]*$/.test(key))
      .map(([key]) => `a11y-${key.replace(/_/g, "-")}`);
    root.classList.add(...classes);
    return () => root.classList.remove(...classes);
  }, [a11y]);

  const options = config?.accessibility_options ?? {};
  const toggleAccount = async (key: string, enabled: boolean) => setAccountPrefs(await api.setA11y(key, enabled));
  const toggleVisitor = (key: string, enabled: boolean) => {
    const next = { ...visitorPrefs, [key]: enabled };
    try { localStorage.setItem(VISITOR_PREFS_KEY, JSON.stringify(next)); } catch { /* Keep the setting for this visit. */ }
    setVisitorPrefs(next);
  };

  if (checking) return <div className="center muted">טוען…</div>;

  if (!user) {
    return (
      <AuthPage
        accessibility={<AccessibilityButton signedIn={false} options={options} values={a11y} onToggle={toggleVisitor} />}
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
    setAccountPrefs(null);
    setUser(null);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-tools">
          <div className="brand"><ReceiptMark /> אחריותי</div>
          <AccessibilityButton signedIn options={options} values={a11y} onToggle={toggleAccount} />
        </div>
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
            options={options}
            values={a11y}
            onToggle={toggleAccount}
            onLogout={logout}
            onDataDeleted={refresh}
          />
        )}
      </main>
    </div>
  );
}
