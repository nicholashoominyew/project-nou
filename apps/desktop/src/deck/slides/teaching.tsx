import { Flow, Illustration } from "../diagrams";
import { Kicker, Row, Title } from "../parts";
import { list, obj, str, texts } from "../read";
import type { DeckDay, SlideModule } from "../types";

export const MAX_TEACHINGS = 5;
type Item = { title: string; tryThis: string; source: string; link: string; steps: string[] };
export type Teaching = Item & { number: number; of: number };

const items = (day: DeckDay) => list(obj(day.slides.teaching).items, v => {
  const t = obj(v);
  return str(t.title) ? { title: str(t.title), tryThis: str(t.tryThis), source: str(t.source), link: str(t.link), steps: texts(t.steps) } : null;
}).slice(0, MAX_TEACHINGS);

const slide = (n: number): SlideModule<Teaching> => ({
  id: `teaching-${n}`, name: `Teaching ${n}`, kanji: "学",
  load: day => { const all = items(day), item = all[n - 1]; return item ? { ...item, number: n, of: all.length } : null; },
  Component: ({ data, day }) => <>
    <Kicker>Teaching {data.number} of {data.of}</Kicker>
    <Title>{data.title}</Title>
    {/* There is one drawn illustration a day, so only the first teaching shows it. */}
    <Illustration src={data.number === 1 ? day.illustration : undefined} alt={"Illustration for: " + data.title} fallback={<Flow steps={data.steps} />} />
    {data.tryThis && <Row label="Try today"><p>{data.tryThis}</p></Row>}
    {data.source && <Row label="Book"><p>{data.source}</p></Row>}
  </>,
  notionLink: (t, day) => t.link || day.notionUrl,
  context: t => `Teaching: ${t.title}.${t.tryThis ? ` To try today: ${t.tryThis}` : ""}${t.source ? ` Book: ${t.source}.` : ""}`,
});

/** One slide for each of the day's teachings; those the page does not have are left out. */
export const teachings = Array.from({ length: MAX_TEACHINGS }, (_, i) => slide(i + 1));
