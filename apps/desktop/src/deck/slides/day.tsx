import { Dial } from "../diagrams";
import { Capped, Kicker, Row, Title } from "../parts";
import { list, longDate, obj, str, texts } from "../read";
import type { SlideModule } from "../types";

export type YourDay = { plan: { start: string; end: string; label: string }[]; home: string[]; money: { label: string; amount: string }[]; todos: string[] };

export const yourDay: SlideModule<YourDay> = {
  id: "day", name: "Your day", kanji: "日",
  load: day => {
    const raw = obj(day.slides.day);
    const data = {
      plan: list(raw.plan, v => { const p = obj(v); return str(p.start) && str(p.label) ? { start: str(p.start), end: str(p.end), label: str(p.label) } : null; }),
      home: texts(raw.home),
      money: list(raw.money, v => { const m = obj(v); return str(m.label) ? { label: str(m.label), amount: str(m.amount) } : null; }),
      todos: texts(raw.todos),
    };
    return Object.values(data).some(x => x.length) ? data : null;
  },
  Component: ({ data }) => <>
    <Kicker>Today</Kicker>
    <Title size="s">Your day</Title>
    {data.plan.length > 0 && <><Dial blocks={data.plan} /><ul className="dk-plan"><Capped items={data.plan} max={3}>{(p, i) => <li key={i}><time>{p.start}</time><span>{p.label}</span></li>}</Capped></ul></>}
    {data.home.length > 0 && <Row label="At home"><Capped items={data.home} max={2}>{(t, i) => <p key={i}>{t}</p>}</Capped></Row>}
    {data.money.length > 0 && <Row label="Money out"><Capped items={data.money} max={2}>{(m, i) => <p key={i}>{m.label}{m.amount && `, ${m.amount}`}</p>}</Capped></Row>}
    {data.todos.length > 0 && <Row label="To do"><Capped items={data.todos} max={2}>{(t, i) => <p key={i}>{t}</p>}</Capped></Row>}
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: (d, day) => [`My plan for ${longDate(day.date)}.`, ...d.plan.map(p => `${p.start}${p.end ? "-" + p.end : ""} ${p.label}.`), d.home.length ? `At home: ${d.home.join("; ")}.` : "", d.money.length ? `Money out: ${d.money.map(m => `${m.label} ${m.amount}`.trim()).join("; ")}.` : "", d.todos.length ? `To do: ${d.todos.join("; ")}.` : ""].filter(Boolean).join(" "),
};
