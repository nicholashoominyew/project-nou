// Where today's deck comes from: Notion when it is connected, the saved copy when Notion cannot be reached, invented data until then.
// `call` is the native bridge, passed in so Android can use its own.
import { parseDailyPage, type Block } from "./notion";
import { longDate } from "./read";
import { sampleDay } from "./sample";
import type { DeckDay } from "./types";

export type Call = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
export type NotionStatus = { connected: boolean; name: string };
export type Today =
  | { kind: "deck"; day: DeckDay; connected: boolean }
  | { kind: "missing" }
  | { kind: "error"; message: string };

export const failMessage = (error: unknown): string => (error as { message?: string })?.message ?? String(error);
const canUseCopy = (error: unknown) => ["offline", "busy"].includes((error as { kind?: string })?.kind ?? "");
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

export type PlanBlock = { start: string; end: string; label: string };

/**
 * Where the host has its own timetable (the phone), its blocks are the day's plan, in place of any times read from
 * the page. The page's summary stays; the sample's goes, as it describes an invented day.
 */
export function withTimetable(day: DeckDay, blocks: PlanBlock[]): DeckDay {
  if (!blocks.length) return day;
  const summary = day.sample ? "" : (day.slides.day as { summary?: string } | undefined)?.summary ?? "";
  return { ...day, slides: { ...day.slides, day: { plan: blocks, summary, fromTimetable: true } } };
}

export async function todaysDeck(call: Call, date: string, now = new Date()): Promise<Today> {
  try {
    const status = await call<NotionStatus>("deck_notion_status");
    if (!status.connected) return { kind: "deck", day: sampleDay(date), connected: false };
    const got = await call<{ page: { url: string } | null; blocks?: Block[] }>("deck_notion_fetch", { date });
    if (!got.page) return { kind: "missing" };
    const day = parseDailyPage(date, got.page.url, got.blocks ?? []);
    // Saving is a convenience: a full disk must not cost today's deck.
    await call("deck_cache_save", { deck: { savedAt: now.toISOString(), day } }).catch(() => undefined);
    return { kind: "deck", day, connected: true };
  } catch (error) {
    if (canUseCopy(error)) {
      const copy = await call<{ savedAt: string; day: DeckDay } | null>("deck_cache_load").catch(() => null);
      if (copy?.day?.date && copy.day.slides) {
        // A copy is always labelled with its own date, so an older one can never pass for today's.
        const notice = copy.day.date === date ? `Offline copy, saved ${time(copy.savedAt)}` : `Not today: saved deck for ${longDate(copy.day.date)}`;
        return { kind: "deck", day: { ...copy.day, notice }, connected: true };
      }
    }
    return { kind: "error", message: failMessage(error) };
  }
}
