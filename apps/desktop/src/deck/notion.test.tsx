// Every page, name, link and number here is invented. The layout mirrors a daily page; the words do not.
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
import { invoke } from "@tauri-apps/api/core";
import MorningDeck from "./MorningDeck";
import { parseDailyPage, type Block } from "@nou/deck/notion";
import { SLIDES } from "@nou/deck/registry";
import { todaysDeck, type Call } from "@nou/deck/source";
import { loadSlides } from "@nou/deck/types";

type R = [string, { bold?: boolean; italic?: boolean; color?: string; href?: string }?];
const rich = (list: (string | R)[]) => list.map(item => {
  const [text, o = {}] = typeof item === "string" ? [item] as R : item;
  return { plain_text: text, href: o.href ?? null, annotations: { bold: !!o.bold, italic: !!o.italic, color: o.color ?? "default" } };
});
const block = (type: string, list: (string | R)[], more: object = {}, children?: Block[]): Block => ({ type, [type]: { rich_text: rich(list), ...more }, children });
const h2 = (text: string) => block("heading_2", [text]);
const p = (...list: (string | R)[]) => block("paragraph", list);
const b = (text: string): R => [text, { bold: true }];
const DROP = "https://app.notion.com/p/example-news";

const PAGE: Block[] = [
  h2("📋 Daily summary"),
  p("🎯 ", b("Garden Day"), " · Monday\n", ["Beds and pots.", { italic: true, color: "gray" }]),
  p("🚲 ", b("Gloves, some rain"), " · In (07:30): -1°C, feels like -4°C, rain 20%. Home (18:00): 3°C, feels like 1°C, rain 60%. Lights on: sunset 16:10."),
  p("A Studio day from 10:00 to 16:00. The one thing that most needs you is mentioned only here."),
  p(b("Braindump:"), " 2 entries were filed."),
  p("Quick links: ", ["Index", { href: "https://www.notion.so/index" }]),
  h2("📖 Teaching of the day"),
  p(b("05:20 · Claude")),
  block("bulleted_list_item", [b("Water early, not often."), " ", ["Try today:", { italic: true }], " Check one pot before breakfast. ", ["The Invented Book, A. Writer", { italic: true, color: "gray" }], " - ", ["Source", { href: "https://example.com/a" }]]),
  block("bulleted_list_item", [b("A second teaching."), " ", ["Try today:", { italic: true }], " Move one pot into the sun. ", ["Another Invented Book, B. Writer", { color: "gray" }]]),
  h2("✅ To-do list"),
  p(b("06:00 · Helper")),
  block("to_do", ["[Home] Post the example parcel - ", ["Mail", { href: "https://example.com/m" }]], { checked: false }),
  block("to_do", ["[Home] Already done"], { checked: true }),
  block("to_do", ["[Needs you] Pick a colour for the example shelf - ", ["Note", { href: "https://www.notion.so/note" }]], { checked: false }),
  block("to_do", ["[Needs you] Already decided"], { checked: true }),
  block("to_do", ["[Bills] Pay the example bill"], { checked: false }),
  h2("🗞️ AEC & AI news"),
  p(b("07:15 · NewsBot")),
  p(b("AEC-tech:"), " An invented firm released an invented viewer."),
  p(b("AI:"), " An invented lab wrote about testing."),
  p(b("Competitor watch:"), " A made-up rival added a button."),
  p(["News drop", { href: DROP }]),
  h2("🤖 GrokBot updates"),
  p("Not for the deck."),
  h2("📓 Journal"),
  block("heading_3", ["Notes"]),
  p("PRIVATE journal line"),
  h2("🎲 Something new"),
  p("Unknown content"),
];

const day = parseDailyPage("2026-01-05", "https://www.notion.so/example-day", PAGE);

describe("reading a daily page", () => {
  it("takes the theme from the page", () => {
    expect(day.theme).toBe("Garden Day");
    expect(parseDailyPage("2026-01-05", "", [h2("Daily summary"), p("Hello.")]).theme).toBe("Personal Strategy");
  });
  it("reads the rides, rain and daylight", () => {
    expect(day.slides.weather).toEqual({ headline: "Gloves, some rain", rideIn: { time: "07:30", temp: -1, rain: 20 }, rideHome: { time: "18:00", temp: 3, rain: 60 }, sunrise: "", sunset: "16:10", lights: true });
  });
  it("keeps a ride that has no figures yet, and claims no sunset or lights the line does not give", async () => {
    const early = parseDailyPage("2026-01-05", "", [h2("Daily summary"), p("🚲 ", b("Layers"), " · In (08:00): 4°C, feels like 2°C, rain 0%. Home (17:00): no figures yet, check before you leave.")]);
    expect(early.slides.weather).toEqual({ headline: "Layers", rideIn: { time: "08:00", temp: 4, rain: 0 }, rideHome: { time: "17:00", temp: null, rain: null }, sunrise: "", sunset: "", lights: false });
    const slide = (await loadSlides(SLIDES, early)).find(s => s.module.id === "weather")!;
    expect(slide.module.context(slide.data, early)).toContain("To work 08:00: 4°C, rain 0%. Home 17:00: no figures yet.");
  });
  it("notes a day forecast on the ride that has one", () => {
    const line = (home: string) => parseDailyPage("2026-01-05", "", [h2("Daily summary"), p(`In (08:00): 4°C, rain 0%. Home (17:00): ${home} Lights on: sunset 16:10.`)]).slides.weather;
    expect(line("6°C, feels like 5°C, rain 10% (day forecast).")).toMatchObject({ rideIn: { time: "08:00", temp: 4, rain: 0 }, rideHome: { temp: 6, rain: 10, dayForecast: true }, sunset: "16:10" });
    expect(line("6°C, rain 10%. (day forecast)")).toMatchObject({ rideHome: { dayForecast: true } });
    expect((line("6°C, rain 10%.") as { rideHome: object }).rideHome).not.toHaveProperty("dayForecast");
  });
  it("builds your day from the summary, without any to-dos", () => {
    expect(day.slides.day).toEqual({
      plan: [{ start: "10:00", end: "16:00", label: "Studio" }],
      summary: "A Studio day from 10:00 to 16:00. The one thing that most needs you is mentioned only here.",
    });
  });
  it("takes decisions only from unticked to-dos tagged [Needs you]", () => {
    expect(day.slides.needs).toEqual({ items: [{ title: "Pick a colour for the example shelf", from: "" }] });
  });
  it("neither shows nor counts the reminder to open the Needs Nick database", async () => {
    const todo = (text: string) => block("to_do", [text, ["Needs Nick", { href: "https://www.notion.so/needs" }]], { checked: false });
    const page = (...items: ReturnType<typeof block>[]) => parseDailyPage("2026-01-05", "", [h2("To-do list"), ...items]);
    const pointer = todo("[Needs you] Open the Needs Nick database to see every open item - ");
    expect(page(pointer, todo("[Needs you] Pick a pot - ")).slides.needs).toEqual({ items: [{ title: "Pick a pot", from: "" }] });
    expect(page(pointer).slides.needs).toBeUndefined();
    expect(page(todo("[Needs you] Open the Needs Nick database and approve the pot - ")).slides.needs).toBeDefined();
  });
  it("has no Needs you slide when no to-do is tagged, whatever the summary says", async () => {
    const none = parseDailyPage("2026-01-05", "", [h2("Daily summary"), p("The open decision needs you."), h2("To-do list"), block("to_do", ["[Home] Sweep"], { checked: false })]);
    expect(none.slides.needs).toBeUndefined();
    expect((await loadSlides(SLIDES, none)).map(s => s.module.id)).toEqual(["cover", "day", "done"]);
  });
  it("takes every teaching with what to try and its book", () => {
    expect(day.slides.teaching).toMatchObject({ items: [
      { title: "Water early, not often", tryThis: "Check one pot before breakfast.", source: "The Invented Book, A. Writer" },
      { title: "A second teaching", tryThis: "Move one pot into the sun.", source: "Another Invented Book, B. Writer" },
    ] });
  });
  it("gives up to five teachings a slide each, linked to its own line and told to Claude alone", async () => {
    const lines = Array.from({ length: 7 }, (_, i) => ({ ...block("bulleted_list_item", [b(`Lesson ${i + 1}.`)]), id: `0000000${i}-0000-0000-0000-000000000000` }));
    const many = parseDailyPage("2026-01-05", "https://www.notion.so/example-day", [h2("Teaching of the day"), ...lines]);
    const slides = await loadSlides(SLIDES, many);
    expect(slides.map(s => s.module.id)).toEqual(["cover", "teaching-1", "teaching-2", "teaching-3", "teaching-4", "teaching-5", "done"]);
    const second = slides[2];
    expect(second.data).toMatchObject({ number: 2, of: 5 });
    expect(second.module.context(second.data, many)).toBe("Teaching: Lesson 2.");
    expect(second.module.notionLink(second.data, many)).toBe("https://www.notion.so/example-day#00000001000000000000000000000000");
  });
  it("splits the news and links both slides to the news page", () => {
    expect(day.slides.aec).toEqual({ source: "NewsBot", summary: "An invented firm released an invented viewer.", more: [{ label: "Competitor watch", text: "A made-up rival added a button." }] });
    expect(day.slides.ai).toEqual({ source: "NewsBot", summary: "An invented lab wrote about testing.", more: [] });
    expect(day.links).toEqual({ aec: DROP, ai: DROP });
  });
  it("reports an unknown heading, and never reads the journal or the bot log", () => {
    expect(day.unread).toEqual(["Something new"]);
    expect(JSON.stringify(day)).not.toMatch(/PRIVATE|Not for the deck|Unknown content/);
  });
  it("makes the slides, with each opening the right page", async () => {
    const slides = await loadSlides(SLIDES, day);
    expect(slides.map(s => s.module.id)).toEqual(["cover", "weather", "day", "needs", "aec", "ai", "teaching-1", "teaching-2", "done"]);
    const link = (id: string) => { const s = slides.find(x => x.module.id === id)!; return s.module.notionLink(s.data, day); };
    expect(link("ai")).toBe(DROP);
    expect(link("weather")).toBe("https://www.notion.so/example-day");
  });
  it("copes with nonsense and an empty page", async () => {
    const odd = parseDailyPage("2026-01-05", "javascript:alert(1)", [{}, { type: "table" }, { type: "heading_2" }, h2("Daily summary"), { type: "paragraph", paragraph: {} }]);
    expect(odd.notionUrl).toBeUndefined();
    expect(await loadSlides(SLIDES, odd)).toEqual([]);
  });
});

/** A pretend native side. */
function bridge(over: Record<string, (args?: any) => unknown>): { call: Call; asked: string[] } {
  const asked: string[] = [];
  const all: Record<string, (args?: any) => unknown> = {
    deck_notion_status: () => ({ connected: true, name: "Daily" }),
    deck_notion_fetch: () => ({ page: { url: "https://www.notion.so/example-day" }, blocks: PAGE }),
    deck_cache_save: () => undefined,
    deck_cache_load: () => null,
    ...over,
  };
  return { asked, call: (async (command: string, args?: Record<string, unknown>) => { asked.push(command); return all[command](args); }) as Call };
}
const offline = () => { throw { kind: "offline", message: "Could not reach Notion" }; };
const copy = (date: string) => ({ savedAt: "2026-01-05T05:10:00Z", day: { ...day, date } });

describe("today's deck", () => {
  it("shows the invented deck until Notion is connected, without asking Notion", async () => {
    const { call, asked } = bridge({ deck_notion_status: () => ({ connected: false, name: "" }) });
    const got = await todaysDeck(call, "2026-01-05");
    expect(got).toMatchObject({ kind: "deck", connected: false, day: { sample: true } });
    expect(asked).toEqual(["deck_notion_status"]);
  });
  it("reads today's page and saves a copy", async () => {
    const save = vi.fn();
    const { call } = bridge({ deck_cache_save: save });
    const got = await todaysDeck(call, "2026-01-05", new Date("2026-01-05T05:00:00Z"));
    expect(got).toMatchObject({ kind: "deck", day: { sample: false, theme: "Garden Day" } });
    expect(save).toHaveBeenCalledWith({ deck: { savedAt: "2026-01-05T05:00:00.000Z", day: (got as { day: unknown }).day } });
  });
  it("says there is no page rather than showing an old copy", async () => {
    const { call, asked } = bridge({ deck_notion_fetch: () => ({ page: null }), deck_cache_load: () => copy("2026-01-04") });
    expect(await todaysDeck(call, "2026-01-05")).toEqual({ kind: "missing" });
    expect(asked).not.toContain("deck_cache_load");
  });
  it("opens the saved copy offline and says when it is from", async () => {
    const today = await todaysDeck(bridge({ deck_notion_fetch: offline, deck_cache_load: () => copy("2026-01-05") }).call, "2026-01-05");
    expect(today).toMatchObject({ kind: "deck", day: { notice: "Offline copy, saved 05:10" } });
    const older = await todaysDeck(bridge({ deck_notion_fetch: offline, deck_cache_load: () => copy("2026-01-02") }).call, "2026-01-05");
    expect(older).toMatchObject({ kind: "deck", day: { date: "2026-01-02", notice: "Not today: saved deck for Friday 2 January 2026" } });
  });
  it("shows the problem when there is no copy, or the token is refused", async () => {
    expect(await todaysDeck(bridge({ deck_notion_fetch: offline }).call, "2026-01-05")).toEqual({ kind: "error", message: "Could not reach Notion" });
    const refused = bridge({ deck_notion_fetch: () => { throw { kind: "auth", message: "Notion refused the token." }; }, deck_cache_load: () => copy("2026-01-05") });
    expect(await todaysDeck(refused.call, "2026-01-05")).toEqual({ kind: "error", message: "Notion refused the token." });
    expect(refused.asked).not.toContain("deck_cache_load");
  });
});

describe("opening the deck", () => {
  it("reads the page from Notion again each time, so a later correction shows", async () => {
    let wording = "First wording.";
    vi.mocked(invoke).mockImplementation((async (command: string) => {
      if (command === "deck_notion_status") return { connected: true, name: "Daily" };
      if (command === "deck_notion_fetch") return { page: { url: "https://www.notion.so/example-day" }, blocks: [h2("Daily summary"), p(wording)] };
      if (command === "deck_cache_load") throw new Error("the saved copy is not for when Notion answers");
    }) as typeof invoke);
    const look = async () => {
      const deck = render(<MorningDeck onClose={() => {}} />);
      await screen.findByRole("dialog", { name: "Morning Deck" });
      fireEvent.keyDown(window, { key: "ArrowRight" });
      const shown = document.querySelector(".dk-summary")?.textContent;
      deck.unmount();
      return shown;
    };
    expect(await look()).toBe("First wording.");
    wording = "Corrected wording.";
    expect(await look()).toBe("Corrected wording.");
  });
});

describe("Notion settings", () => {
  it("sends the token to the native side once, hides it, and reads again", async () => {
    let connected = false;
    vi.mocked(invoke).mockImplementation((async (command: string) => {
      if (command === "deck_notion_status") return { connected, name: "Daily" };
      if (command === "deck_notion_connect") { connected = true; return { connected, name: "Daily" }; }
      if (command === "deck_notion_fetch") return { page: null };
    }) as typeof invoke);
    render(<MorningDeck onClose={() => {}} />);
    const connect = await screen.findByRole("button", { name: "Connect Notion" });
    await act(async () => { fireEvent.click(connect); });
    const token = screen.getByLabelText("Integration token") as HTMLInputElement;
    expect(token.type).toBe("password");
    fireEvent.change(token, { target: { value: "invented-token" } });
    fireEvent.change(screen.getByLabelText("Daily database link"), { target: { value: "https://www.notion.so/example-db" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(invoke).toHaveBeenCalledWith("deck_notion_connect", { token: "invented-token", database: "https://www.notion.so/example-db" });
    expect(await screen.findByText("There is no daily page for today yet.")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("invented-token");
    expect(JSON.stringify({ ...localStorage })).not.toContain("invented-token");
  });
});
