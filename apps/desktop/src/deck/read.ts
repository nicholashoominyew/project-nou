// Small checks for raw slide data, so a half-filled day leaves things out and never crashes a slide.
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
export const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const list = <T,>(v: unknown, read: (item: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(read).filter((x): x is T => x !== null) : []);
export const texts = (v: unknown): string[] => list(v, x => str(x) || null);
/** "07:30" as minutes after midnight. */
export const minutes = (time: string): number | null => { const m = time.match(/^([01]?\d|2[0-3]):([0-5]\d)$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const longDate = (day: string) => new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(",", "");
