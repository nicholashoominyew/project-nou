// The Morning Deck's shapes. Nothing in this folder except MorningDeck.tsx may use Tauri: the player and slides are meant to be shared with Android.
import type { ComponentType } from "react";

/** One headline number, shown on the cover and the last slide. */
export type Stat = { value: string; label: string; note?: string; small?: string };
/** Everything the deck knows about one day. `slides` holds each module's own raw data under its id. */
export type DeckDay = {
  date: string; // Europe/London, "2026-01-31"
  theme: string;
  /** True for invented data, which the player labels on screen. */
  sample: boolean;
  notionUrl?: string;
  /** Pages behind particular slides, when they are not the day page itself. */
  links?: Record<string, string>;
  /** Headings on the page that the deck does not know. */
  unread?: string[];
  /** Said on every slide when this is not freshly read: an offline or older copy. */
  notice?: string;
  /** The day's one drawn illustration, as an image data: address. */
  illustration?: string;
  slides: Record<string, unknown>;
};
export type DeckInfo = { position: number; total: number; stats: Stat[] };
export type SlideProps<T> = { data: T; day: DeckDay; deck: DeckInfo };
export type SlideModule<T = any> = {
  id: string;
  name: string;
  kanji: string;
  /** Cover and ending: a deck made only of these has nothing to say. */
  frame?: boolean;
  /** Data for this day, or nothing to leave the slide out. */
  load: (day: DeckDay) => T | null | undefined | Promise<T | null | undefined>;
  Component: ComponentType<SlideProps<T>>;
  notionLink: (data: T, day: DeckDay) => string | undefined;
  /** What Claude is told this slide was about. */
  context: (data: T, day: DeckDay) => string;
  stat?: (data: T) => Stat | undefined;
};
export type LoadedSlide = { module: SlideModule; data: unknown };

/** Runs every module in order. A slide with nothing, or whose data cannot be read, is left out. */
export async function loadSlides(modules: SlideModule[], day: DeckDay): Promise<LoadedSlide[]> {
  const loaded = await Promise.all(modules.map(async module => {
    try { const data = await module.load(day); return data == null ? null : { module, data }; }
    catch (error) { console.warn(`Morning Deck: the ${module.id} slide was left out`, error); return null; }
  }));
  const slides = loaded.filter((s): s is LoadedSlide => s !== null);
  return slides.some(s => !s.module.frame) ? slides : [];
}
