// The opening screen: the current block with its countdown (the desktop's own panel), then the rest of today.
import { now } from "../../desktop/src/timetable/clock";
import NowPanel, { kickerOf } from "../../desktop/src/timetable/NowPanel";
import { colours } from "../../desktop/src/timetable/palette";
import { dayBlocks, hm, names, SLOT_MINUTES, weekdayOf } from "../../desktop/src/timetable/schedule";
import { useTick, useTimetable } from "../../desktop/src/timetable/useTimetable";

export default function Today({ openDeck, openSettings }: { openDeck: () => void; openSettings: () => void }) {
  const { data, timeline, activities, variantNow } = useTimetable();
  const t = useTick(1000, now);
  const minute = t.getHours() * 60 + t.getMinutes();
  const blocks = data ? dayBlocks(timeline.grids[variantNow(t)], weekdayOf(t)).filter(b => b.ids.length) : [];
  return <main className="ph-screen">
    <header className="ph-head">
      <span className="tt-kicker-mono">{kickerOf(t)}</span>
      <h1>Today</h1>
    </header>
    <div className="ph-actions">
      <button type="button" className="tt-btn primary big" onClick={openDeck}>Morning Deck</button>
      <button type="button" className="tt-btn big" onClick={openSettings}>Settings</button>
    </div>
    {data ? <>
      <NowPanel />
      <ol className="ph-blocks" aria-label="Today's blocks">
        {blocks.map(block => {
          const start = block.first * SLOT_MINUTES, end = start + block.count * SLOT_MINUTES;
          const first = activities.find(a => a.id === block.ids[0]);
          return <li key={block.first} className={minute >= start && minute < end ? "now" : minute >= end ? "past" : ""} aria-current={minute >= start && minute < end ? "time" : undefined}>
            <i style={{ background: colours(first).fill }} aria-hidden="true" />
            <time>{hm(start)}–{hm(end)}</time>
            <span>{names(block.ids, activities)}</span>
          </li>;
        })}
      </ol>
    </> : <section className="tt-card">
      <p>No timetable yet. In Nou on your PC, open Life Timetable and press <b>Export for phone</b>, send the file to this phone, then import it in Settings.</p>
      <button type="button" className="tt-btn primary big" onClick={openSettings}>Import timetable</button>
    </section>}
  </main>;
}
