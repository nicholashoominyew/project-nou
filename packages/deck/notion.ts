// Turns a daily page's Notion blocks into slide data. Section names come from the Daily page's registry. Nothing is made up:
// a line that cannot be read is left out, and a heading nobody knows is reported. The journal is never read.
import registry from "../../apps/desktop/src/daily/section-registry.json";
import { MAX_TEACHINGS } from "./slides/teaching";
import { themeFor } from "./themes";
import type { DeckDay } from "./types";

type Part = { text: string; bold: boolean; italic: boolean; colour: string; href: string };
export type Block = { type?: string; children?: Block[]; [key: string]: unknown };
type Line = { id: string; kind: string; parts: Part[]; text: string; done: boolean };

const parts = (block: Block): Part[] => {
  const rich = (block[block.type ?? ""] as { rich_text?: any[] } | undefined)?.rich_text;
  return Array.isArray(rich) ? rich.map(r => ({ text: String(r?.plain_text ?? ""), bold: !!r?.annotations?.bold, italic: !!r?.annotations?.italic, colour: String(r?.annotations?.color ?? ""), href: String(r?.href ?? "") })) : [];
};
const join = (list: Part[]) => list.map(p => p.text).join("").trim();

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;
const heading = (text: string) => text.replace(EMOJI, "").replace(/[’‘]/g, "'").replace(/\s*\(.*?\)\s*$/, "").replace(/[:\s]+$/, "").trim().toLowerCase();

const journal = registry.sections.find(s => s.id === "journal") as { blocks?: string[] };
const NAMES = new Map<string, string>([
  ...registry.sections.map(s => [heading(s.title), s.id] as const),
  ...(journal.blocks ?? []).map(b => [heading(b), "journal"] as const),
  ["todo list", "todo_list"], ["to do list", "todo_list"],
]);

/** The page as sections of lines, with anything nested (toggles, columns, sub-bullets) kept in its section. */
export function sections(blocks: Block[]): { lines: Map<string, Line[]>; unknown: string[] } {
  const lines = new Map<string, Line[]>(), unknown: string[] = [];
  let section = "";
  const walk = (list: Block[], nested: boolean) => {
    for (const block of list) {
      const kind = block.type ?? "";
      const own = parts(block), text = join(own);
      if (/^heading_[1-4]$/.test(kind) && !nested) {
        const known = NAMES.get(heading(text));
        // Journal sub-headings stay inside the journal.
        section = known ?? (section === "journal" && kind !== "heading_2" ? "journal" : "");
        if (!section && text) unknown.push(text.replace(EMOJI, "").trim());
        if (block.children) walk(block.children, true);
        continue;
      }
      if (section && section !== "journal" && text) {
        if (!lines.has(section)) lines.set(section, []);
        lines.get(section)!.push({ id: String(block.id ?? ""), kind, parts: own, text, done: !!(block[kind] as { checked?: boolean } | undefined)?.checked });
      }
      if (block.children) walk(block.children, true);
    }
  };
  walk(blocks, false);
  return { lines, unknown: [...new Set(unknown)] };
}

/** "05:20 · Claude", the line each bot puts above what it writes. */
const stamp = (line: Line) => line.text.match(/^\d{1,2}:\d{2}\s*[·•|]\s*([^\n]{1,40})$/)?.[1].trim();
/** A bold "Name:" at the start of a line, and what follows it. */
const labelled = (line: Line) => {
  let i = 0, label = "";
  while (line.parts[i]?.bold) label += line.parts[i++].text;
  const m = label.trim().match(/^(.{1,40}?):$/);
  return m ? { label: m[1], text: join(line.parts.slice(i)) } : null;
};
const sentences = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z0-9£"'])/).map(s => s.trim()).filter(Boolean);

/** The 🚲 line: "In (08:00): 6°C, …, rain 0%. Home (17:00): …. Lights on: sunset 15:52." A ride with a time but no figures yet is kept as that. */
function weather(line: string, headline: string) {
  const ride = (name: string) => {
    const m = line.match(new RegExp(`\\b${name} \\((\\d{1,2}:\\d{2})\\):(.*?)(?:\\.(?=\\s|$)|$)(\\s*\\(day forecast\\))?`, "i"));
    if (!m) return null;
    const temp = m[2].match(/^\s*(-?\d+)\s*°C/)?.[1], rain = m[2].match(/\brain (\d+)%/i)?.[1];
    const dayForecast = !!m[3] || /\(day forecast\)\s*$/i.test(m[2]);
    return { time: m[1], temp: temp === undefined ? null : Number(temp), rain: rain === undefined ? null : Number(rain), ...(dayForecast && { dayForecast }) };
  };
  const rideIn = ride("In"), rideHome = ride("Home");
  if (!rideIn && !rideHome) return undefined;
  const time = (word: string) => line.match(new RegExp(`\\b${word} (\\d{1,2}:\\d{2})`, "i"))?.[1] ?? "";
  return { headline, rideIn, rideHome, sunrise: time("sunrise"), sunset: time("sunset"), lights: /\blights on\b/i.test(line) };
}

/** "[Topic] One sentence - link" without the link at the end. */
function todo(line: Line): string {
  const list = [...line.parts];
  while (list.length && (list[list.length - 1].href || !list[list.length - 1].text.trim())) list.pop();
  return join(list).replace(/\s+[-–]\s*$/, "").replace(/\s+[-–]\s+(https?:\/\/\S+|no link)$/i, "").replace(/^\\?\[([^\]\\]{1,40})\\?\]\s*/, "$1: ");
}

/** Every teaching on the page, in order: a line that starts in bold or says what to try. A link goes to that line on the page. */
function teachings(lines: Line[], url: string) {
  const written = lines.filter(l => !stamp(l));
  const led = written.filter(l => l.parts[0]?.bold || /try today:/i.test(l.text));
  return (led.length ? led : written).flatMap(line => {
    let i = 0, bold = "";
    while (line.parts[i]?.bold) bold += line.parts[i++].text;
    const tryAt = line.parts.findIndex(p => /try today:/i.test(p.text));
    const source = line.parts.find(p => p.colour === "gray")?.text.trim() ?? "";
    let tryThis = "";
    if (tryAt >= 0) {
      const rest = line.parts.slice(tryAt);
      const end = rest.findIndex(p => p.colour === "gray" || p.href);
      tryThis = join(end < 0 ? rest : rest.slice(0, end)).replace(/^.*?try today:\s*/is, "").replace(/\s+[-–]\s*$/, "");
    }
    const title = (bold || line.text.split(/try today:/i)[0]).trim().replace(/\.$/, "");
    const link = url && line.id ? `${url.split("#")[0]}#${line.id.replace(/-/g, "")}` : "";
    return title ? [{ title, tryThis, source, link }] : [];
  }).slice(0, MAX_TEACHINGS);
}

const NOTION_LINK = /^https:\/\/(app\.notion\.com|www\.notion\.so)\//;

export function parseDailyPage(date: string, url: string, blocks: Block[]): DeckDay {
  const { lines, unknown } = sections(blocks);
  const slides: Record<string, unknown> = {}, links: Record<string, string> = {};
  const summary = lines.get("daily_summary") ?? [];

  let theme = "";
  const prose: string[] = [];
  for (const line of summary) {
    if (line.text.includes("\u{1F3AF}")) theme = join(line.parts.filter(p => p.bold));
    else if (/\b(In|Home) \(\d{1,2}:\d{2}\):/.test(line.text)) slides.weather = weather(line.text, join(line.parts.filter(p => p.bold)));
    else if (!labelled(line) && !/^quick links\b/i.test(line.text) && !stamp(line)) prose.push(line.text);
  }

  const all = sentences(prose.join(" "));
  const plan = all.flatMap(s => {
    const m = s.match(/\bfrom (\d{1,2}:\d{2}) to (\d{1,2}:\d{2})\b/);
    return m ? [{ start: m[1], end: m[2], label: s.match(/^An? ([\w '-]{1,24}?) day from\b/)?.[1] ?? "Booked" }] : [];
  });
  if (prose.length) slides.day = { plan, summary: prose.join(" ") };

  // Decisions are the unticked to-dos tagged [Needs you], and nothing else; no other to-do is shown. The standing reminder
  // to open the Needs Nick database is not a decision.
  const open = (lines.get("todo_list") ?? []).filter(l => l.kind === "to_do" && !l.done).map(todo);
  const needs = open.flatMap(t => {
    const title = t.match(/^needs you:\s*(.*)$/is)?.[1].trim();
    return title && !/^open (the )?needs nick( database)?( to see (every|all)( the)? open items?)?\.?$/i.test(title) ? [{ title, from: "" }] : [];
  });
  if (needs.length) slides.needs = { items: needs };

  const lessons = teachings(lines.get("teaching_of_the_day") ?? [], NOTION_LINK.test(url) ? url : "");
  if (lessons.length) slides.teaching = { items: lessons };

  let author = "";
  const news: Record<string, { source: string; summary: string; more: { label: string; text: string }[] }> = {};
  const extra: { label: string; text: string }[] = [];
  for (const line of lines.get("aec_ai_news") ?? []) {
    author = stamp(line) ?? author;
    const item = labelled(line);
    const key = item && /^aec([ -]?tech)?$/i.test(item.label) ? "aec" : item && /^ai$/i.test(item.label) ? "ai" : "";
    if (key && item!.text) news[key] = { source: author, summary: item!.text, more: [] };
    else if (item?.text) extra.push({ label: item.label, text: item.text });
    const link = line.parts.find(p => NOTION_LINK.test(p.href))?.href;
    if (link) links.aec = links.ai = link;
  }
  if (extra.length && news.aec) news.aec.more = extra;
  Object.assign(slides, news);

  return { date, theme: themeFor(date, theme), sample: false, notionUrl: NOTION_LINK.test(url) ? url : undefined, links, unread: unknown, slides };
}
