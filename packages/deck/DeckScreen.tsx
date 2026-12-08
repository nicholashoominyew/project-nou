// The whole deck screen, shared by the desktop and Android hosts: reads today's deck, shows it, and holds the Notion settings.
// The host gives it the native bridge (`call`) and the way to open links; nothing here knows which platform it is on.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import "@fontsource/noto-serif-jp/700.css";
import "./deck.css";
import { londonDay } from "../../apps/desktop/src/daily/logic";
import DeckPlayer, { type DeckActions } from "./DeckPlayer";
import DeckSettings from "./DeckSettings";
import { SLIDES } from "./registry";
import { todaysDeck, withTimetable, type Call, type NotionStatus, type PlanBlock, type Today } from "./source";
import { loadSlides, type LoadedSlide } from "./types";

type Shown = { today: Today; slides: LoadedSlide[] };
type Props = {
  call: Call; actions: DeckActions; onClose: () => void;
  /** Where the token is kept, said under the settings form. */
  keeps: string;
  /** Anything the host puts above the deck, such as window buttons. */
  chrome?: ReactNode;
  /** Stretch the slides to the whole window, for a phone. */
  fill?: boolean;
  /** The host's own timetable for a date, when it has one. */
  timetable?: (date: string) => Promise<PlanBlock[]>;
};

export default function DeckScreen({ call, actions, onClose, keeps, chrome, fill, timetable }: Props) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [settings, setSettings] = useState<NotionStatus | null>(null);
  const [round, setRound] = useState(0); // read again after the settings change
  useEffect(() => {
    let off = false;
    setShown(null);
    void (async () => {
      const date = londonDay(new Date());
      const read = await todaysDeck(call, date);
      // A timetable that cannot be read costs nothing: the deck is shown as read.
      const today = read.kind === "deck" && timetable ? { ...read, day: withTimetable(read.day, await timetable(date).catch(() => [])) } : read;
      const slides = today.kind === "deck" ? await loadSlides(SLIDES, today.day) : [];
      if (!off) setShown({ today, slides });
    })();
    return () => { off = true; };
  }, [call, round, timetable]);

  const openSettings = useCallback(() => void call<NotionStatus>("deck_notion_status").catch(() => ({ connected: false, name: "" })).then(setSettings), [call]);
  const closeSettings = useCallback(() => { setSettings(null); setRound(r => r + 1); }, []);

  const playing = !settings && !!shown?.slides.length;
  useEffect(() => {
    if (playing) return; // the player handles its own keys
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); if (settings) closeSettings(); else onClose(); } };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [playing, settings, closeSettings, onClose]);

  const message = (text: string) => <div className="dk-empty"><p>{text}</p><button type="button" onClick={onClose}>Close</button></div>;
  const today = shown?.today;
  return <div className="dk-overlay">
    {chrome}
    {settings ? <DeckSettings call={call} status={settings} onDone={closeSettings} keeps={keeps} />
      : !shown || !today ? <div className="dk-empty"><p role="status">Reading today's page…</p><button type="button" onClick={onClose}>Close</button></div>
      : today.kind === "missing" ? message("There is no daily page for today yet.")
      : today.kind === "error" ? message(today.message)
      : shown.slides.length ? <DeckPlayer day={today.day} slides={shown.slides} actions={actions} onClose={onClose} fill={fill} />
      : message("Today's page has nothing for the deck yet.")}
    {!settings && shown && <button type="button" className="dk-setup" onClick={openSettings}>{today?.kind === "deck" && !today.connected ? "Connect Notion" : "Notion settings"}</button>}
  </div>;
}
