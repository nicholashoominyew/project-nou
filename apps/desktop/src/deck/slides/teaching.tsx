import { Flow, Illustration } from "../diagrams";
import { Kicker, Row, Title } from "../parts";
import { obj, str, texts } from "../read";
import type { SlideModule } from "../types";

export type Teaching = { title: string; tryThis: string; source: string; steps: string[] };

export const teaching: SlideModule<Teaching> = {
  id: "teaching", name: "Teaching", kanji: "学",
  load: day => { const raw = obj(day.slides.teaching); return str(raw.title) ? { title: str(raw.title), tryThis: str(raw.tryThis), source: str(raw.source), steps: texts(raw.steps) } : null; },
  Component: ({ data, day }) => <>
    <Kicker>Teaching of the day</Kicker>
    <Title>{data.title}</Title>
    <Illustration src={day.illustration} alt={"Illustration for: " + data.title} fallback={<Flow steps={data.steps} />} />
    {data.tryThis && <Row label="Try today"><p>{data.tryThis}</p></Row>}
    {data.source && <Row label="Source"><p>{data.source}</p></Row>}
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: t => `Teaching of the day: ${t.title}.${t.tryThis ? ` To try: ${t.tryThis}` : ""}${t.source ? ` Source: ${t.source}.` : ""}`,
};
