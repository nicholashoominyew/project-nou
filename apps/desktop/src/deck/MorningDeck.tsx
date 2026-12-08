// The desktop host: gets today's deck, opens links through Windows, and covers the app. The only file here that uses Tauri.
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "@fontsource/noto-serif-jp/700.css";
import "./deck.css";
import WindowControls from "../WindowControls";
import { londonDay } from "../daily/logic";
import { appLink } from "./ask";
import DeckPlayer, { type DeckActions } from "./DeckPlayer";
import DeckSettings from "./DeckSettings";
import { SLIDES } from "./registry";
import { todaysDeck, type Call, type NotionStatus, type Today } from "./source";
import { loadSlides, type LoadedSlide } from "./types";

const call: Call = (command, args) => invoke(command, args);
const open = (url: string) => invoke<string>("deck_open_link", { url });

export const desktopActions: DeckActions = {
  askClaude: async text => {
    try { return (await open(appLink(text))) === "web" ? "Opened claude.ai in your browser. Nothing is sent yet." : "Opened Claude. Nothing is sent yet."; }
    catch (error) {
      try { await navigator.clipboard.writeText(text); } catch { throw error; }
      return "Could not open Claude. Copied the text instead.";
    }
  },
  openNotion: async url => { await open(url); },
};

type Shown = { today: Today; slides: LoadedSlide[] };

export default function MorningDeck({ onClose }: { onClose: () => void }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [settings, setSettings] = useState<NotionStatus | null>(null);
  const [round, setRound] = useState(0); // read again after the settings change
  useEffect(() => {
    let off = false;
    setShown(null);
    void (async () => {
      const today = await todaysDeck(call, londonDay(new Date()));
      const slides = today.kind === "deck" ? await loadSlides(SLIDES, today.day) : [];
      if (!off) setShown({ today, slides });
    })();
    return () => { off = true; };
  }, [round]);

  const openSettings = useCallback(() => void call<NotionStatus>("deck_notion_status").catch(() => ({ connected: false, name: "" })).then(setSettings), []);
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
    <div className="dk-window" data-tauri-drag-region><WindowControls /></div>
    {settings ? <DeckSettings call={call} status={settings} onDone={closeSettings} />
      : !shown || !today ? <div className="dk-empty"><p role="status">Reading today's page…</p><button type="button" onClick={onClose}>Close</button></div>
      : today.kind === "missing" ? message("There is no daily page for today yet.")
      : today.kind === "error" ? message(today.message)
      : shown.slides.length ? <DeckPlayer day={today.day} slides={shown.slides} actions={desktopActions} onClose={onClose} />
      : message("Today's page has nothing for the deck yet.")}
    {!settings && shown && <button type="button" className="dk-setup" onClick={openSettings}>{today?.kind === "deck" && !today.connected ? "Connect Notion" : "Notion settings"}</button>}
  </div>;
}
