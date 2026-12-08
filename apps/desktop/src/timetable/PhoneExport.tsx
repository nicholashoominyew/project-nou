// Saves the timetable to a file for the Android app to import.
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { useState } from "react";

export default function PhoneExport() {
  const [note, setNote] = useState("");
  const run = async () => {
    setNote("");
    try {
      const path = await save({ defaultPath: "nou-timetable.json", filters: [{ name: "Timetable", extensions: ["json"] }] });
      if (!path) return;
      await invoke("timetable_export", { path });
      setNote("Saved. Import it in the phone app.");
    } catch (error) { setNote("Not saved: " + String(error)); }
  };
  return <>
    <button type="button" className="tt-btn big" onClick={() => void run()}>Export for phone</button>
    <span className="tt-mono-muted" role="status">{note}</span>
  </>;
}
