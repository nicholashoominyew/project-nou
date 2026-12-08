// The desktop host: gets the day, opens links through Windows, and covers the app. Stage 1 shows invented data only.
import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "@fontsource/noto-serif-jp/700.css";
import "./deck.css";
import WindowControls from "../WindowControls";
import { londonDay } from "../daily/logic";
import { appLink } from "./ask";
import DeckPlayer, { type DeckActions } from "./DeckPlayer";
import { SLIDES } from "./registry";
import { sampleDay } from "./sample";
import { loadSlides, type LoadedSlide } from "./types";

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

export default function MorningDeck({ onClose }: { onClose: () => void }) {
  const day = useMemo(() => sampleDay(londonDay(new Date())), []);
  const [slides, setSlides] = useState<LoadedSlide[] | null>(null);
  useEffect(() => { let off = false; void loadSlides(SLIDES, day).then(s => { if (!off) setSlides(s); }); return () => { off = true; }; }, [day]);
  return <div className="dk-overlay">
    <div className="dk-window" data-tauri-drag-region><WindowControls /></div>
    {slides === null ? <p role="status">Opening the deck…</p>
      : slides.length ? <DeckPlayer day={day} slides={slides} actions={desktopActions} onClose={onClose} />
      : <div className="dk-empty"><p>There is no daily page for today yet.</p><button type="button" onClick={onClose}>Close</button></div>}
  </div>;
}
