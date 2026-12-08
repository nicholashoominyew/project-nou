import { WeekRing } from "../diagrams";
import { Kicker, Stats, Title } from "../parts";
import { longDate } from "../read";
import { weekday } from "../themes";
import type { SlideModule } from "../types";

export const cover: SlideModule<true> = {
  id: "cover", name: "Cover", kanji: "始", frame: true,
  load: () => true,
  Component: ({ day, deck }) => <>
    <WeekRing today={weekday(day.date)} label={longDate(day.date)} />
    <Kicker>{longDate(day.date)}</Kicker>
    <Title size="l">{day.theme}</Title>
    <Stats stats={[...deck.stats.slice(0, 2), { value: String(deck.total), label: "Slides" }]} />
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: (_, day) => `The cover of my morning deck for ${longDate(day.date)}. Today's theme is ${day.theme}.`,
};
