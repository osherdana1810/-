import { useId, useRef, useState } from "react";
import "./accessibility.css";

export type AccessibilityPrefs = Record<string, boolean>;
type OptionsProps = {
  options: Record<string, string>;
  values: AccessibilityPrefs;
  onToggle: (key: string, enabled: boolean) => Promise<void> | void;
};

export function AccessibilityOptions({ options, values, onToggle }: OptionsProps) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);

  async function toggle(key: string, enabled: boolean) {
    if (saving.current) return;
    saving.current = true;
    setPending(true);
    setFailed(false);
    try {
      await onToggle(key, enabled);
    } catch {
      setFailed(true);
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <div className="accessibility-options stack" role="group" aria-label="אפשרויות נגישות">
      {Object.entries(options).map(([key, label]) => (
        <label key={key} className="toggle accessibility-option">
          <input type="checkbox" checked={!!values[key]} aria-disabled={pending || undefined}
            onClick={(event) => { if (saving.current) event.preventDefault(); }}
            onChange={(event) => void toggle(key, event.target.checked)} />
          <span>{label}</span>
        </label>
      ))}
      {!Object.keys(options).length && <p className="hint">אפשרויות הנגישות אינן זמינות כרגע.</p>}
      {failed && <p className="alert" role="alert">שינוי ההגדרה לא נשמר. נסו שוב.</p>}
    </div>
  );
}

export function AccessibilityButton({ signedIn, ...prefs }: OptionsProps & { signedIn: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" ref={trigger} className="btn accessibility-trigger" aria-haspopup="dialog"
        aria-controls={id} aria-expanded={open} onClick={() => { dialog.current?.showModal(); setOpen(true); }}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="4.5" r="1.5" /><path d="M4 8.5l8 1 8-1M12 9.5v4m0 0L8.5 20m3.5-6.5 3.5 6.5" />
        </svg>
        נגישות
      </button>
      <dialog id={id} ref={dialog} className="card accessibility-dialog" aria-labelledby={`${id}-title`}
        onClose={() => { setOpen(false); trigger.current?.focus(); }}>
        <div className="stack">
          <div className="row between">
            <h2 id={`${id}-title`}>אפשרויות נגישות</h2>
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>סגירה</button>
          </div>
          <p className="muted small">{signedIn ? "ההגדרות נשמרות בחשבון שלכם." : "לפני ההתחברות, ההגדרות נשמרות בדפדפן הזה."}</p>
          <AccessibilityOptions {...prefs} />
          <a href={`${import.meta.env.BASE_URL}accessibility.html`}>הצהרת נגישות</a>
        </div>
      </dialog>
    </>
  );
}
