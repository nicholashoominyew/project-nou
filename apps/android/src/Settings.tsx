import { useRef, useState } from "react";
import { readReminder, setReminder, type Reminder } from "./reminder";
import { importTimetable, stored } from "./timetable";

export default function Settings({ onBack }: { onBack: () => void }) {
  const [reminder, setShown] = useState<Reminder>(readReminder);
  const [note, setNote] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const [has, setHas] = useState(() => !!stored());
  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    try { importTimetable(await picked.text()); setHas(true); setNote("Timetable imported."); }
    catch (error) { setNote((error as Error).message); }
    if (file.current) file.current.value = "";
  };
  const change = async (next: Reminder) => {
    setShown(next); setNote("");
    try { await setReminder(next); setNote(next.on ? `Reminder set for ${next.time} each day.` : "Reminder off."); }
    catch (error) { setShown({ ...next, on: false }); setNote((error as Error).message); }
  };
  return <main className="ph-screen">
    <header className="ph-head"><h1>Settings</h1></header>
    <section className="tt-card">
      <h2>Timetable</h2>
      <p>{has ? "Imported. Import again whenever the plan changes on your PC." : "Not imported yet."}</p>
      <button type="button" className="tt-btn big" onClick={() => file.current?.click()}>Import file</button>
      <input ref={file} type="file" accept="application/json,.json" hidden aria-label="Timetable file" onChange={e => void choose(e.target.files?.[0])} />
    </section>
    <section className="tt-card">
      <h2>Morning Deck reminder</h2>
      <label className="ph-row"><input type="checkbox" checked={reminder.on} onChange={e => void change({ ...reminder, on: e.target.checked })} />Remind me each day</label>
      <label className="ph-row">At<input type="time" value={reminder.time} onChange={e => e.target.value && void change({ ...reminder, time: e.target.value })} /></label>
      <p className="ph-hint">Notion is set up inside the Morning Deck, with the button at the bottom left.</p>
    </section>
    <p role="status">{note}</p>
    <button type="button" className="tt-btn primary big" onClick={onBack}>Back</button>
  </main>;
}
