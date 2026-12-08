import { Kicker, Title } from "../parts";
import { list, obj, str } from "../read";
import type { SlideModule } from "../types";

export type JapaneseSource = "mistake" | "phrase" | "anki";
export type JapaneseItem = { jp: string; reading: string; meaning: string };
export type Japanese = JapaneseItem & { source: JapaneseSource };
const SOURCES: JapaneseSource[] = ["mistake", "phrase", "anki"];
const LABEL: Record<JapaneseSource, string> = { mistake: "From a test mistake", phrase: "Daily phrase", anki: "From Anki" };

/** One item a day, chosen from the date alone so desktop and phone agree. The source rotates daily; an empty one is passed over. */
export function pickJapanese(date: string, pools: Record<JapaneseSource, JapaneseItem[]>): Japanese | null {
  const day = Math.floor(Date.parse(date + "T00:00:00Z") / 86400000);
  for (let step = 0; step < SOURCES.length; step++) {
    const source = SOURCES[(day + step) % SOURCES.length], pool = pools[source];
    if (pool.length) return { source, ...pool[Math.floor(day / SOURCES.length) % pool.length] };
  }
  return null;
}
const item = (v: unknown): JapaneseItem | null => { const j = obj(v); return str(j.jp) ? { jp: str(j.jp), reading: str(j.reading), meaning: str(j.meaning) } : null; };

export const japanese: SlideModule<Japanese> = {
  id: "japanese", name: "Japanese", kanji: "語",
  load: day => { const raw = obj(day.slides.japanese); return pickJapanese(day.date, { mistake: list(raw.mistake, item), phrase: list(raw.phrase, item), anki: list(raw.anki, item) }); },
  Component: ({ data, day }) => <>
    <Kicker>{LABEL[data.source]}{day.sample && " · sample item"}</Kicker>
    <p className={"dk-japanese" + (Array.from(data.jp).length > 8 ? " long" : "")} lang="ja">{data.jp}</p>
    {data.reading && <p className="dk-lead" lang="ja">{data.reading}</p>}
    {data.meaning && <Title size="s">{data.meaning}</Title>}
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: j => `Japanese item of the day: ${j.jp}${j.reading ? ` (${j.reading})` : ""}${j.meaning ? `, meaning "${j.meaning}"` : ""}.`,
};
