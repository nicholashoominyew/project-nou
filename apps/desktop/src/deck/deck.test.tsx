// Every value here is invented.
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
// @ts-ignore node built-ins are available in the test runner
import { readFileSync } from "node:fs";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
import { invoke } from "@tauri-apps/api/core";
import { appLink, askText, MAX_LINK, webLink } from "@nou/deck/ask";
import DeckPlayer from "@nou/deck/DeckPlayer";
import { Illustration } from "@nou/deck/diagrams";
import MorningDeck, { desktopActions } from "./MorningDeck";
import { SLIDES } from "@nou/deck/registry";
import { withTimetable } from "@nou/deck/source";
import { sampleDay } from "@nou/deck/sample";
import { pickJapanese } from "@nou/deck/slides/japanese";
import { DECK_THEMES, themeFor } from "@nou/deck/themes";
import { loadSlides, type DeckDay, type SlideModule } from "@nou/deck/types";

const day = sampleDay("2026-01-05"); // a Monday

async function start(source: DeckDay = day) {
  const actions = { askClaude: vi.fn(async () => "Asked"), openNotion: vi.fn(async () => {}) };
  const onClose = vi.fn();
  const slides = await loadSlides(SLIDES, source);
  render(<DeckPlayer day={source} slides={slides} actions={actions} onClose={onClose} />);
  const frame = screen.getByRole("dialog", { name: "Morning Deck" });
  frame.getBoundingClientRect = () => ({ left: 100, top: 0, width: 400, height: 800, right: 500, bottom: 800, x: 100, y: 0, toJSON() {} });
  return { actions, onClose, frame, slides };
}
const slideName = () => document.querySelector(".dk-slide")!.getAttribute("aria-label");
/** A press and release. jsdom has no PointerEvent, so mouse events carry the pointer names. */
function press(target: Element, x: number, y: number, toX = x, toY = y) {
  fireEvent(target, new MouseEvent("pointerdown", { bubbles: true, clientX: x, clientY: y }));
  fireEvent(target, new MouseEvent("pointerup", { bubbles: true, clientX: toX, clientY: toY }));
}
const key = (k: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key: k });
const sheet = () => screen.queryByRole("group", { name: /^Options for/ });

describe("which slides a day has", () => {
  it("shows the eight in order, with Japanese left out for now", async () => {
    expect((await loadSlides(SLIDES, day)).map(s => s.module.name)).toEqual(["Cover", "Weather", "Your day", "Needs you", "AEC-tech", "AI", "Teaching 1", "Teaching 2", "Teaching 3", "Done"]);
  });
  it("leaves out a slide with nothing, and counts only what is shown", async () => {
    const { slides, frame } = await start({ ...day, slides: { needs: { items: [{ title: "Pick one" }] }, aec: { title: "" }, day: { plan: [] } } });
    expect(slides.map(s => s.module.id)).toEqual(["cover", "needs", "done"]);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe("3");
    press(frame, 450, 300); press(frame, 450, 300);
    expect(screen.getByText("3 of 3")).toBeTruthy();
  });
  it("is empty when only the cover and ending would be left", async () => {
    expect(await loadSlides(SLIDES, { ...day, slides: {} })).toEqual([]);
  });
  it("survives a module that throws and takes a new one with no other change", async () => {
    const extra = (id: string, load: SlideModule["load"]): SlideModule => ({ id, name: id, kanji: "趣", load, Component: () => null, notionLink: () => undefined, context: () => id });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const got = await loadSlides([...SLIDES, extra("broken", () => { throw new Error("bad data"); }), extra("hobbies", async () => ({}))], day);
    expect(got.map(s => s.module.id).slice(-2)).toEqual(["done", "hobbies"]);
    vi.restoreAllMocks();
  });
  it("uses the weekday theme unless the page gives one", () => {
    expect(DECK_THEMES).toHaveLength(7);
    expect(themeFor("2026-01-05")).toBe("Personal Strategy");
    expect(themeFor("2026-01-11")).toBe("Household Management");
    expect(themeFor("2026-01-05", "Holiday")).toBe("Holiday");
  });
});

describe("controls", () => {
  it("goes on with the right 65% and back with the left 35%", async () => {
    const { frame } = await start();
    press(frame, 100 + 400 * 0.36, 300);
    expect(slideName()).toBe("Slide 2 of 10: Weather");
    press(frame, 100 + 400 * 0.34, 300);
    expect(slideName()).toBe("Slide 1 of 10: Cover");
  });
  it("ends: nothing past the last slide or before the first", async () => {
    const { frame } = await start();
    press(frame, 120, 300);
    expect(slideName()).toBe("Slide 1 of 10: Cover");
    for (let i = 0; i < 12; i++) press(frame, 450, 300);
    expect(slideName()).toBe("Slide 10 of 10: Done");
    expect(screen.queryByRole("button", { name: /refresh|more|replay/i })).toBeNull();
  });
  it("opens the sheet on a swipe up without also changing slide, and closes it on a swipe down", async () => {
    const { frame } = await start();
    press(frame, 450, 600, 450, 500);
    expect(sheet()).not.toBeNull();
    expect(slideName()).toBe("Slide 1 of 10: Cover");
    press(sheet()!, 300, 600, 300, 700);
    expect(sheet()).toBeNull();
    expect(slideName()).toBe("Slide 1 of 10: Cover");
  });
  it("ignores a sideways drag", async () => {
    const { frame } = await start();
    press(frame, 450, 300, 300, 310);
    expect(slideName()).toBe("Slide 1 of 10: Cover");
    expect(sheet()).toBeNull();
  });
  it("opens the sheet from the chevron and closes it with × or a tap outside", async () => {
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Options: Notion and Claude" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(sheet()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Options: Notion and Claude" }));
    fireEvent.click(screen.getByRole("button", { name: "Close options" }));
    expect(sheet()).toBeNull();
    expect(slideName()).toBe("Slide 1 of 10: Cover");
  });
  it("works from the keyboard", async () => {
    const { onClose } = await start();
    key("ArrowRight"); key(" ");
    expect(slideName()).toBe("Slide 3 of 10: Your day");
    key("ArrowLeft");
    expect(slideName()).toBe("Slide 2 of 10: Weather");
    key("ArrowUp");
    expect(sheet()).not.toBeNull();
    key("ArrowRight");
    expect(slideName()).toBe("Slide 2 of 10: Weather");
    key("Escape");
    expect(sheet()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    key("Escape");
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("asks Claude with the slide's context, and keeps Notion off until there is a page", async () => {
    const { actions, frame } = await start();
    press(frame, 450, 300);
    key("ArrowUp");
    expect((screen.getByRole("button", { name: /Open in Notion/ }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enquiry" })); });
    const text = (actions.askClaude.mock.calls[0] as unknown as [string])[0];
    expect(text).toMatch(/^Context: Ride weather for Monday 5 January 2026\..*\n\nMy question: $/s);
    expect(screen.getByText("Asked")).toBeTruthy();
  });
  it("opens the slide's Notion page when there is one", async () => {
    const { actions } = await start({ ...day, notionUrl: "https://www.notion.so/example" });
    key("ArrowUp");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Open in Notion" })); });
    expect(actions.openNotion).toHaveBeenCalledWith("https://www.notion.so/example");
  });
});

describe("links to Claude", () => {
  it("builds the context, a blank line, then the question", () => {
    expect(askText("A slide.", "simply")).toBe("Context: A slide.\n\nExplain it simply.");
    expect(askText("A slide.", "matters")).toBe("Context: A slide.\n\nWhy does it matter to me?");
    expect(appLink("a b'c")).toBe("claude://claude.ai/new?q=a%20b%27c");
    expect(webLink("x")).toBe("https://claude.ai/new?q=x");
  });
  it("shortens a long context so the link stays within the limit, keeping the question", () => {
    const text = askText("語😀".repeat(5000), "enquiry");
    expect(appLink(text).length).toBeLessThanOrEqual(MAX_LINK);
    expect(text.endsWith("\n\nMy question: ")).toBe(true);
  });
  it("copies the text when Windows cannot open anything", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    vi.mocked(invoke).mockRejectedValueOnce("no");
    expect(await desktopActions.askClaude("hello")).toMatch(/Copied/);
    expect(writeText).toHaveBeenCalledWith("hello");
    vi.mocked(invoke).mockResolvedValueOnce("web");
    expect(await desktopActions.askClaude("hello")).toMatch(/browser/);
    expect(invoke).toHaveBeenLastCalledWith("deck_open_link", { url: "claude://claude.ai/new?q=hello" });
  });
});

describe("the Japanese item", () => {
  const item = (jp: string) => ({ jp, reading: "", meaning: "" });
  const pools = { mistake: [item("a")], phrase: [item("b")], anki: [item("c")] };
  const dates = ["2026-01-05", "2026-01-06", "2026-01-07"];
  it("rotates the source by date and is the same every time", () => {
    expect(new Set(dates.map(d => pickJapanese(d, pools)!.source)).size).toBe(3);
    expect(pickJapanese(dates[0], pools)).toEqual(pickJapanese(dates[0], pools));
  });
  it("passes over an empty source, and gives nothing when all are empty", () => {
    for (const d of dates) expect(pickJapanese(d, { mistake: [], phrase: [item("b")], anki: [] })!.jp).toBe("b");
    expect(pickJapanese(dates[0], { mistake: [], phrase: [], anki: [] })).toBeNull();
  });
});

describe("look", () => {
  it("shows an illustration only as an image, and the template when it is missing, not an image or broken", () => {
    const draw = (src?: string) => render(<Illustration src={src} alt="art" fallback={<p>template</p>} />);
    for (const bad of [undefined, "https://example.com/a.png", "data:text/html,<script>1</script>"]) { const r = draw(bad); expect(r.getByText("template")).toBeTruthy(); r.unmount(); }
    const r = draw("data:image/svg+xml,<svg/>");
    fireEvent.error(r.getByRole("img", { name: "art" }));
    expect(r.getByText("template")).toBeTruthy();
  });
  it("stops for reduced motion and uses no gradients, shadows, emoji or remote files", () => {
    // @ts-ignore process is available in the test runner
    const css = readFileSync(process.cwd() + "/../../packages/deck/deck.css", "utf8") as string;
    expect(css).toContain("@media (prefers-reduced-motion:reduce){.dk-frame *{animation:none!important");
    expect(css.replace("No gradients or drop shadows.", "")).not.toMatch(/gradient|drop-shadow|box-shadow:(?!none)|url\(|https?:/);
    expect(JSON.stringify(sampleDay("2026-01-05"))).not.toMatch(/\p{Extended_Pictographic}/u);
  });
  it("labels the invented deck as a sample", async () => {
    vi.mocked(invoke).mockResolvedValue({ connected: false, name: "" });
    render(<MorningDeck onClose={() => {}} />);
    expect(await screen.findByText("Sample")).toBeTruthy();
  });
});

describe("the phone's timetable", () => {
  const blocks = [{ start: "07:00", end: "08:00", label: "Reading" }, { start: "19:00", end: "20:00", label: "Cooking" }];

  it("lists the whole day without the dial, and drops the sample's summary", async () => {
    const mine = withTimetable(day, blocks);
    const slides = await loadSlides(SLIDES, mine);
    const slide = slides.find(s => s.module.id === "day")!;
    const view = render(<slide.module.Component data={slide.data as never} day={mine} deck={{ position: 1, total: 1, stats: [] }} />);
    expect(view.container.querySelectorAll(".dk-plan.day li")).toHaveLength(2);
    expect(view.container.querySelector("svg")).toBeNull();
    expect(view.container.querySelector(".dk-summary")).toBeNull();
    expect(slide.module.context(slide.data as never, mine)).toContain("19:00-20:00 Cooking.");
  });

  it("keeps the page's summary, and changes nothing when there are no blocks", () => {
    const read = { ...day, sample: false, slides: { day: { summary: "An invented summary.", plan: [] } } };
    expect(withTimetable(read, blocks).slides.day).toEqual({ plan: blocks, summary: "An invented summary.", fromTimetable: true });
    expect(withTimetable(read, [])).toBe(read);
  });
});
