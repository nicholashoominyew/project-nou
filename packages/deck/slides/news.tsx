// AEC-tech and AI are the same slide with different data.
import { Flow } from "../diagrams";
import { Capped, Kicker, Row, Title } from "../parts";
import { list, obj, str, texts } from "../read";
import type { SlideModule } from "../types";

export type News = { title: string; source: string; summary: string; points: string[]; more: { label: string; text: string }[] };

function newsSlide(id: string, name: string, kanji: string): SlideModule<News> {
  return {
    id, name, kanji,
    load: day => {
      const raw = obj(day.slides[id]);
      if (!str(raw.title) && !str(raw.summary)) return null;
      return { title: str(raw.title), source: str(raw.source), summary: str(raw.summary), points: texts(raw.points), more: list(raw.more, v => { const m = obj(v); return str(m.text) ? { label: str(m.label) || "Also", text: str(m.text) } : null; }) };
    },
    Component: ({ data }) => <>
      <Kicker>{name}{data.source && ` · ${data.source}`}</Kicker>
      {data.title && <Title>{data.title}</Title>}
      {data.summary && <p className={data.title ? "dk-lead" : "dk-story"}>{data.summary}</p>}
      <Flow steps={data.points} />
      <Capped items={data.more} max={2}>{(m, i) => <Row key={i} label={m.label}><p>{m.text}</p></Row>}</Capped>
    </>,
    notionLink: (_, day) => day.links?.[id] ?? day.notionUrl,
    context: n => [`${name} news:${n.title ? ` ${n.title}.` : ""}`, n.summary, n.points.length ? n.points.join("; ") + "." : "", ...n.more.map(m => `${m.label}: ${m.text}.`)].filter(Boolean).join(" "),
  };
}

export const aecTech = newsSlide("aec", "AEC-tech", "建");
export const ai = newsSlide("ai", "AI", "知");
