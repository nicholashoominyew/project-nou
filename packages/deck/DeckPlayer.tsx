// The story player: progress bars, one slide at a time, and the sheet. It knows nothing about particular slides or about Tauri.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { askText, QUESTIONS } from "./ask";
import { Cog } from "./diagrams";
import type { DeckDay, DeckInfo, LoadedSlide, Stat } from "./types";

/** How the host opens things. Each may answer with a short note to show, such as "Copied". */
export type DeckActions = { askClaude: (text: string) => Promise<string | void>; openNotion: (url: string) => Promise<string | void> };

const WIDTH = 390, HEIGHT = 844, SWIPE = 40, TAP = 10, BACK_ZONE = 0.35;
/**
 * The slide is drawn at phone size and scaled to the window. `fill` (a phone) then stretches the frame to
 * the window's own shape, so nothing is left around it.
 */
const fit = (fill: boolean) => {
  const scale = Math.min(fill ? Infinity : 1.2, window.innerWidth / WIDTH, window.innerHeight / HEIGHT) || 1;
  return fill && window.innerWidth ? { scale, width: window.innerWidth / scale, height: window.innerHeight / scale } : { scale, width: WIDTH, height: HEIGHT };
};

export default function DeckPlayer({ day, slides, actions, onClose, fill = false }: { day: DeckDay; slides: LoadedSlide[]; actions: DeckActions; onClose: () => void; fill?: boolean }) {
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [size, setSize] = useState(() => fit(fill));
  const root = useRef<HTMLDivElement>(null), chevron = useRef<HTMLButtonElement>(null), close = useRef<HTMLButtonElement>(null);
  const from = useRef<{ x: number; y: number; onControl: boolean } | null>(null), swiped = useRef(false), wasOpen = useRef(false);
  const index = Math.min(at, slides.length - 1);
  const slide = slides[index];

  // The deck ends: no wrapping round at either end.
  const go = useCallback((step: number) => setAt(i => Math.max(0, Math.min(slides.length - 1, i + step))), [slides.length]);
  const sheet = useCallback((next: boolean) => { setOpen(next); setNote(""); }, []);

  useEffect(() => { const resize = () => setSize(fit(fill)); window.addEventListener("resize", resize); return () => window.removeEventListener("resize", resize); }, [fill]);
  useEffect(() => { const before = document.activeElement as HTMLElement | null; root.current?.focus(); return () => before?.focus?.(); }, []);
  useEffect(() => { if (open) close.current?.focus(); else if (wasOpen.current) chevron.current?.focus(); wasOpen.current = open; }, [open]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Space keeps its normal job on a button.
      if (e.key === " " && (e.target as HTMLElement).closest?.("button,a")) return;
      if (e.key === "Escape") { if (open) sheet(false); else onClose(); }
      else if (e.key === "ArrowUp") sheet(true);
      else if (e.key === "ArrowDown") sheet(false);
      else if (!open && (e.key === "ArrowRight" || e.key === " ")) go(1);
      else if (!open && e.key === "ArrowLeft") go(-1);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, go, sheet, onClose]);

  // One place decides whether a press was a tap or a swipe, so a swipe can never also count as a tap.
  const down = (e: ReactPointerEvent) => {
    swiped.current = false;
    from.current = e.button > 0 ? null : { x: e.clientX, y: e.clientY, onControl: !!(e.target as HTMLElement).closest("button,a,[data-sheet]") };
  };
  const up = (e: ReactPointerEvent) => {
    const start = from.current; from.current = null;
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.abs(dy) >= SWIPE && Math.abs(dy) > Math.abs(dx)) { swiped.current = true; sheet(dy < 0); return; }
    if (start.onControl || open || Math.hypot(dx, dy) > TAP) return;
    const box = e.currentTarget.getBoundingClientRect();
    go(e.clientX - box.left < box.width * BACK_ZONE ? -1 : 1);
  };
  /** A click on a button, unless it was the end of a swipe. */
  const click = (run: () => void) => () => { if (!swiped.current) run(); swiped.current = false; };

  if (!slide) return null;
  const stats = slides.map(s => s.module.stat?.(s.data)).filter((s): s is Stat => !!s);
  const info: DeckInfo = { position: index + 1, total: slides.length, stats };
  const { module, data } = slide;
  const notion = module.notionLink(data, day);
  const act = (run: () => Promise<string | void>) => click(() => { setNote(""); void run().then(said => setNote(said || ""), error => setNote(String(error))); });

  return <div className="dk-frame" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Morning Deck" style={{ width: size.width, height: size.height, left: `calc(50% - ${size.width / 2}px)`, top: `calc(50% - ${size.height / 2}px)`, transform: `scale(${size.scale})` }}
    onPointerDown={down} onPointerUp={up} onPointerCancel={() => { from.current = null; }}>
    <div className="dk-bars" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={slides.length} aria-valuenow={index + 1}>{slides.map((s, i) => <i key={s.module.id} className={i <= index ? "on" : ""} />)}</div>
    <header className="dk-head" inert={open}>
      <span className="dk-brand"><Cog />Nou{day.sample && <em>Sample</em>}</span>
      <span className="dk-name">{module.name}</span>
      <button type="button" className="dk-x" aria-label="Close the deck" onClick={click(onClose)}>×</button>
    </header>
    {day.notice && <p className="dk-notice" role="status">{day.notice}</p>}
    <section className="dk-slide" key={module.id} aria-live="polite" aria-label={`Slide ${index + 1} of ${slides.length}: ${module.name}`}>
      <div className="dk-sweep" aria-hidden="true" />
      <div className="dk-kanji" aria-hidden="true" lang="ja">{module.kanji}</div>
      <div className="dk-body"><module.Component data={data} day={day} deck={info} /></div>
    </section>
    <button type="button" className="dk-chevron" ref={chevron} aria-label="Options: Notion and Claude" aria-expanded={open} inert={open} onClick={click(() => sheet(true))}>
      <svg width="36" height="14" viewBox="0 0 36 14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 11l14-7 14 7" /></svg>
    </button>
    {open && <>
      <button type="button" className="dk-backdrop" aria-label="Close options" tabIndex={-1} onClick={click(() => sheet(false))} />
      <div className="dk-sheet" data-sheet role="group" aria-label={"Options for " + module.name}>
        <i className="dk-grip" aria-hidden="true" />
        <div className="dk-sheet-head"><span>{module.name}</span><button type="button" className="dk-x" ref={close} aria-label="Close" onClick={click(() => sheet(false))}>×</button></div>
        <button type="button" className="dk-option" disabled={!notion} onClick={act(() => actions.openNotion(notion!))}>Open in Notion{!notion && <small>Once Notion is connected</small>}</button>
        <p className="dk-kicker muted">Ask Claude</p>
        {QUESTIONS.map(q => <button type="button" className="dk-option" key={q.id} onClick={act(() => actions.askClaude(askText(module.context(data, day), q.id)))}>{q.label}</button>)}
        <p className="dk-note" role="status">{note}</p>
      </div>
    </>}
  </div>;
}
