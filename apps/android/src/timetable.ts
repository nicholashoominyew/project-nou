// The phone's copy of the timetable: a file exported from NOU on the PC, kept in the app's own storage. Read only.
import { CATEGORIES, SLOTS_PER_DAY, type Activity, type SlotRow } from "../../desktop/src/timetable/schedule";
import type { TimetableData } from "../../desktop/src/timetable/useTimetable";

const KEY = "nou-phone-timetable";
const MAX_FILE = 2_000_000;
const NOT_ONE = "That file is not a timetable exported from Nou";

/** The file as the timetable the countdown reads. Anything that does not fit is refused, so a wrong file changes nothing. */
export function parse(text: string): TimetableData {
  if (text.length > MAX_FILE) throw new Error(NOT_ONE);
  let file: any;
  try { file = JSON.parse(text); } catch { throw new Error(NOT_ONE); }
  if (file?.app !== "project-nou-timetable" || file.version !== 1 || !Array.isArray(file.activities) || !Array.isArray(file.slots)) throw new Error(NOT_ONE);
  const activities: Activity[] = file.activities.map((a: any, i: number) => {
    if (typeof a?.id !== "string" || typeof a.name !== "string" || !CATEGORIES.includes(a.category)) throw new Error(NOT_ONE);
    const colour = typeof a.colour === "string" && /^#[0-9a-f]{6}$/i.test(a.colour) ? a.colour : null;
    return { id: a.id, name: a.name, category: a.category, colour, remind: !!a.remind, sort_order: Number.isFinite(a.sort_order) ? a.sort_order : i };
  });
  const ids = new Set(activities.map(a => a.id));
  const slots: SlotRow[] = file.slots.map((s: any) => {
    const inDay = Number.isInteger(s?.slot_index) && s.slot_index >= 0 && s.slot_index < SLOTS_PER_DAY;
    if ((s?.variant !== "A" && s?.variant !== "B") || !Number.isInteger(s.weekday) || s.weekday < 0 || s.weekday > 6 || !inDay || !ids.has(s.activity_id)) throw new Error(NOT_ONE);
    return { variant: s.variant, weekday: s.weekday, slot_index: s.slot_index, activity_id: s.activity_id };
  });
  return { system_page_id: null, swap_ab: !!file.swap_ab, activities, slots, edited: { a: false, b: false } };
}

/** The imported timetable, or null before the first import. */
export function stored(): TimetableData | null {
  try { const text = localStorage.getItem(KEY); return text ? parse(text) : null; } catch { return null; }
}

export function importTimetable(text: string): void {
  parse(text);
  localStorage.setItem(KEY, text);
  window.dispatchEvent(new Event("nou-timetable-changed"));
}
