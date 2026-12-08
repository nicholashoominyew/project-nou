import { Kicker, Stats, Title } from "../parts";
import { longDate } from "../read";
import type { SlideModule } from "../types";

export const done: SlideModule<true> = {
  id: "done", name: "Done", kanji: "終", frame: true,
  load: () => true,
  Component: ({ deck, day }) => <>
    <svg className="dk-art" viewBox="0 0 342 180" role="img" aria-label="Deck complete">
      <circle cx="171" cy="90" r="70" fill="none" stroke="var(--line)" strokeWidth="12" />
      <circle className="dk-draw" cx="171" cy="90" r="70" pathLength="1" fill="none" stroke="var(--accent)" strokeWidth="12" strokeDasharray="1 2" transform="rotate(-90 171 90)" />
      <path className="dk-draw" d="M138 92l23 23 45-48" pathLength="1" fill="none" stroke="var(--accent)" strokeWidth="12" strokeDasharray="1 2" style={{ animationDelay: "0.6s" }} />
    </svg>
    <Kicker>{deck.position} of {deck.total}</Kicker>
    <Title size="l">That's it.<br />Go create!</Title>
    <Stats stats={deck.stats.slice(0, 3)} />
    <p className="dk-lead">The next deck arrives tomorrow.</p>
    {!!day.unread?.length && <p className="dk-more">Not read from the page: {day.unread.slice(0, 4).join(", ")}</p>}
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: (_, day) => `The end of my morning deck for ${longDate(day.date)}.`,
};
