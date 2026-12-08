import { Capped, Kicker, Title } from "../parts";
import { list, longDate, obj, str } from "../read";
import type { SlideModule } from "../types";

export type NeedsYou = { items: { title: string; from: string }[] };

export const needsYou: SlideModule<NeedsYou> = {
  id: "needs", name: "Needs you", kanji: "要",
  load: day => {
    const items = list(obj(day.slides.needs).items, v => { const n = obj(v); return str(n.title) ? { title: str(n.title), from: str(n.from) } : null; });
    return items.length ? { items } : null;
  },
  Component: ({ data }) => <>
    <Kicker>Waiting on you · {data.items.length}</Kicker>
    <Title>Decide</Title>
    <ol className="dk-cards"><Capped items={data.items} max={3}>{(item, i) => <li key={i} className={i === 0 ? "first" : ""} style={{ animationDelay: 0.3 + i * 0.15 + "s" }}><b>{i + 1}</b><div><p>{item.title}</p>{item.from && <Kicker muted>{item.from}</Kicker>}</div></li>}</Capped></ol>
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: (d, day) => `Decisions waiting on me on ${longDate(day.date)}: ${d.items.map(i => i.title).join("; ")}.`,
  stat: d => ({ value: String(d.items.length), label: "To decide" }),
};
