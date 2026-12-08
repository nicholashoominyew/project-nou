import { Dial } from "../diagrams";
import { Capped, Kicker, Row, Title } from "../parts";
import { list, longDate, obj, str, texts } from "../read";
import type { SlideModule } from "../types";

export type YourDay = { plan: { start: string; end: string; label: string }[]; todos: string[]; summary: string };

export const yourDay: SlideModule<YourDay> = {
  id: "day", name: "Your day", kanji: "日",
  load: day => {
    const raw = obj(day.slides.day);
    const data = {
      plan: list(raw.plan, v => { const p = obj(v); return str(p.start) && str(p.label) ? { start: str(p.start), end: str(p.end), label: str(p.label) } : null; }),
      todos: texts(raw.todos),
      summary: str(raw.summary),
    };
    return Object.values(data).some(x => x.length) ? data : null;
  },
  Component: ({ data }) => <>
    <Kicker>Today</Kicker>
    <Title size="s">Your day</Title>
    {data.summary && <p className="dk-summary">{data.summary}</p>}
    {data.plan.length > 0 && <><Dial blocks={data.plan} /><ul className="dk-plan"><Capped items={data.plan} max={data.summary ? 2 : 3}>{(p, i) => <li key={i}><time>{p.start}</time><span>{p.label}</span></li>}</Capped></ul></>}
    {data.todos.length > 0 && <Row label="To do"><Capped items={data.todos} max={3}>{(t, i) => <p key={i}>{t}</p>}</Capped></Row>}
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: (d, day) => [`My plan for ${longDate(day.date)}.`, d.summary, ...d.plan.map(p => `${p.start}${p.end ? "-" + p.end : ""} ${p.label}.`), d.todos.length ? `To do: ${d.todos.join("; ")}.` : ""].filter(Boolean).join(" "),
};
