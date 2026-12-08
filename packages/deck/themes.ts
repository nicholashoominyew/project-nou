// The deck's weekday themes, Monday first. The day's own theme wins when the daily page gives one.
export const DECK_THEMES = ["Personal Strategy", "Japanese Study", "Industry Research", "Connections", "Managing Systems", "Vanguard Day", "Household Management"];
/** 0 is Monday. */
export const weekday = (day: string) => (new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7;
export const themeFor = (day: string, fromPage = "") => fromPage.trim() || DECK_THEMES[weekday(day)];
