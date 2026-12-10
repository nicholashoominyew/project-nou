import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Icon } from "./Icons";
import { applySettingsSnapshot, saveSettingsSnapshot } from "./syncSettings";

export type AutoStatus = { enabled: boolean; morning: string; evening: string; state: "off" | "idle" | "update" | "conflict"; newer_at: number | null; last: { at: number; ok: boolean; text: string } | null; settings_pending: boolean; warning?: string | null };
const when = (secs: number) => new Date(secs * 1000).toLocaleString();
const message = (e: unknown) => String(e instanceof Error ? e.message : e);
async function read(): Promise<AutoStatus | null> {
  const s = await invoke<AutoStatus>("autosync_status");
  return s && typeof s === "object" && "state" in s ? s : null;
}

/** The automatic sync switch, inside the folder sync card. It uses the password typed in that card. */
export function AutoSyncSettings({ password, ready, onDone }: { password: string; ready: boolean; onDone: () => void }) {
  const [status, setStatus] = useState<AutoStatus | null>(null);
  const [morning, setMorning] = useState("05:30");
  const [evening, setEvening] = useState("21:00");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const show = useCallback((s: AutoStatus | null) => { setStatus(s); if (s) { setMorning(s.morning); setEvening(s.evening); } }, []);
  useEffect(() => { void read().then(show).catch(e => setError(message(e))); }, [show]);
  async function run(job: () => Promise<AutoStatus>) {
    setBusy(true); setError("");
    try { show(await job()); onDone(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  if (!status) return error ? <p className="error" role="alert">{error}</p> : null;
  return <div className="auto-sync" role="group" aria-label="Automatic sync">
    <h3>Automatic sync</h3>
    <p className="hint">NOU sends a copy when it closes and at these two times, only if something changed. When it opens, it takes your other device's newer copy, only if nothing changed here. If both changed, it asks. Nothing is merged. Turn this on on both devices.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {status.warning && <p className="warning" role="alert">{status.warning}</p>}
    <label>Morning send<input type="time" aria-label="Morning send time" value={morning} disabled={busy} onChange={e => setMorning(e.target.value)} /></label>
    <label>Evening send<input type="time" aria-label="Evening send time" value={evening} disabled={busy} onChange={e => setEvening(e.target.value)} /></label>
    {status.enabled
      ? <p>On. {status.last ? `${status.last.text} (${when(status.last.at)}).` : "Nothing has needed sending yet."}</p>
      : <p className="hint">Off. Turning it on saves your sync password on this device, protected by your Windows account. Type it above first.</p>}
    <button disabled={busy || !ready} onClick={() => void run(async () => { await saveSettingsSnapshot().catch(() => 0); return invoke<AutoStatus>("autosync_enable", { password, morning, evening }); })}>{status.enabled ? "Save these times" : "Turn on automatic sync"}</button>
    {status.enabled && <button disabled={busy} onClick={() => void run(() => invoke<AutoStatus>("autosync_disable"))}>Turn off and forget the password</button>}
    {busy && <p role="status" className="hint">Working…</p>}
  </div>;
}

/** The bar shown across the app when the other device has something. `canUpdate` is false while work here is unsaved. */
export function AutoSyncNotice({ canUpdate, onOpenSync, reload = () => window.location.reload() }: { canUpdate: boolean; onOpenSync: () => void; reload?: () => void }) {
  const [status, setStatus] = useState<AutoStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let stopped = false;
    async function look() {
      const s = await read();
      if (stopped || !s) return;
      if (s.settings_pending) { // another device's copy was just applied: take over its theme, layout and places
        const n = await applySettingsSnapshot().catch(() => 0);
        await invoke("autosync_settings_applied");
        if (n > 0) { reload(); return; }
      } else if (s.enabled) {
        await saveSettingsSnapshot().catch(() => 0); // so a send at closing time carries the current settings
      }
      setStatus(s);
    }
    void look().catch(() => undefined);
    const timer = window.setInterval(() => void look().catch(() => undefined), 60_000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, []);
  if (!status || (status.state !== "update" && status.state !== "conflict")) return null;
  const at = status.newer_at ? ` on ${when(status.newer_at)}` : "";
  return <div className="notice auto-sync-notice" role="status">
    <span>{status.state === "update" ? `Your other device saved a newer copy${at}.` : `Both devices changed. Your other device saved a copy${at}.`}{error && ` ${error}`}</span>
    {status.state === "update"
      ? <button disabled={busy || !canUpdate} onClick={() => { setBusy(true); setError(""); void invoke("autosync_apply").then(reload).catch(e => { setError(message(e)); setBusy(false); }); }}>{busy ? "Updating…" : "Update now"}</button>
      : <button onClick={onOpenSync}>Choose which to keep</button>}
  </div>;
}

/** One-tap Sync in the top bar. It does what automatic sync would do, now: take the other device's newer copy if nothing changed
 * here, otherwise send this device's notes if they changed. If both changed, or sync is not set up, it opens Backup & sync. Nothing is merged. */
export function SyncButton({ canUpdate, onOpenSync, reload = () => window.location.reload() }: { canUpdate: boolean; onOpenSync: () => void; reload?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function sync() {
    setBusy(true); setNote("");
    try {
      const s = await read();
      if (!s || s.state === "off") { onOpenSync(); return; }
      if (s.state === "conflict") { setNote("Both devices changed"); onOpenSync(); return; }
      if (s.state === "update") {
        if (!canUpdate) { setNote("Save or finish your edit first"); return; }
        await invoke("autosync_apply");
        reload();
        return;
      }
      await saveSettingsSnapshot().catch(() => 0);
      const sent = await invoke<string>("autosync_send");
      if (sent === "conflict") { setNote("Both devices changed"); onOpenSync(); }
      else setNote(sent === "sent" ? "Sent" : "Up to date");
    } catch (e) { setNote(message(e)); } finally { setBusy(false); }
  }
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(""), 6000); return () => window.clearTimeout(t); }, [note]);
  return <div className="sync-now">
    <button className="sync-button" aria-label="Sync" title="Sync with your other device" disabled={busy} onClick={() => void sync()}><Icon name="sync" size={15} /><span>{busy ? "Syncing…" : "Sync"}</span></button>
    {note && <span className="sync-note" role="status">{note}</span>}
  </div>;
}
