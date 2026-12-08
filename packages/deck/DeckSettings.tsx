// Connecting Notion. The token goes straight to the native side and is never shown again.
import { useState, type FormEvent } from "react";
import { failMessage, type Call, type NotionStatus } from "./source";

export default function DeckSettings({ call, status, onDone, keeps }: { call: Call; status: NotionStatus; onDone: () => void; keeps: string }) {
  const [token, setToken] = useState("");
  const [database, setDatabase] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<unknown>) => async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true); setNote("Checking with Notion…");
    try { await work(); setToken(""); onDone(); }
    catch (error) { setNote(failMessage(error)); setBusy(false); }
  };
  return <form className="dk-settings" aria-label="Notion settings" onSubmit={run(() => call("deck_notion_connect", { token, database }))}>
    <h2>Notion</h2>
    <p>{status.connected ? `Connected to ${status.name}.` : "The deck shows invented data until Notion is connected."} The deck only reads.</p>
    <label>Integration token<input type="password" autoComplete="off" spellCheck={false} value={token} onChange={e => setToken(e.target.value)} placeholder={status.connected ? "Saved. Leave empty to keep it" : "Paste the token"} required={!status.connected} /></label>
    <label>Daily database link<input type="text" autoComplete="off" spellCheck={false} value={database} onChange={e => setDatabase(e.target.value)} placeholder="In Notion: open the database, then Copy link" required /></label>
    <p className="hint">Give the integration “Read content” only, and share just your daily database with it (the original, not a linked view of it). The token is {keeps}.</p>
    <div className="dk-settings-actions">
      <button type="submit" className="primary" disabled={busy}>Save</button>
      {status.connected && <button type="button" disabled={busy} onClick={() => void run(() => call("deck_notion_disconnect"))()}>Disconnect</button>}
      <button type="button" onClick={onDone}>Back</button>
    </div>
    <p role="status">{note}</p>
  </form>;
}
