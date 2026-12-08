import { Dial } from "../diagrams";
import { Capped, Kicker, Title } from "../parts";
import { list, longDate, obj, str } from "../read";
import type { SlideModule } from "../types";

export type YourDay = { plan: { start: string; end: string; label: string }[]; summary: string; fromTimetable: boolean };
/** A timetable day has many blocks: they get the whole slide, without the dial. */
const WHOLE_DAY = 18;

export const yourDay: SlideModule<YourDay> = {
  id: "day", name: "Your day", kanji: "日",
  load: day => {
    const raw = obj(day.slides.day);
    const data = {
      plan: list(raw.plan, v => { const p = obj(v); return str(p.start) && str(p.label) ? { start: str(p.start), end: str(p.end), label: str(p.label) } : null; }),
      summary: str(raw.summary),
      fromTimetable: raw.fromTimetable === true,
    };
    return data.plan.length || data.summary ? data : null;
  },
  Component: ({ data }) => <>
    <Kicker>Today</Kicker>
    <Title size="s">Your day</Title>
    {data.summary && <p className={data.fromTimetable ? "dk-summary short" : "dk-summary"}>{data.summary}</p>}
    {data.fromTimetable ? <ul className="dk-plan day"><Capped items={data.plan} max={data.summary ? WHOLE_DAY - 3 : WHOLE_DAY} where="your timetable">{(p, i) => <li key={i}><time>{p.start}</time><span>{p.label}</span></li>}</Capped></ul>
      : data.plan.length > 0 && <><Dial blocks={data.plan} /><ul className="dk-plan"><Capped items={data.plan} max={data.summary ? 2 : 3}>{(p, i) => <li key={i}><time>{p.start}</time><span>{p.label}</span></li>}</Capped></ul></>}
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: (d, day) => [`My plan for ${longDate(day.date)}.`, d.summary, ...d.plan.map(p => `${p.start}${p.end ? "-" + p.end : ""} ${p.label}.`)].filter(Boolean).join(" "),
};
