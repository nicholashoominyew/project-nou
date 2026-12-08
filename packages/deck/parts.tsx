// Pieces shared by the slides.
import type { ReactNode } from "react";
import type { Stat } from "./types";

export const Kicker = ({ children, muted }: { children: ReactNode; muted?: boolean }) => <p className={"dk-kicker" + (muted ? " muted" : "")}>{children}</p>;
export const Title = ({ children, size = "m" }: { children: ReactNode; size?: "s" | "m" | "l" }) =>
  // A whole sentence is set smaller so the slide still fits.
  <h2 className={"dk-title " + size + (typeof children === "string" && children.length > 60 ? " long" : "")}>{children}</h2>;
export const Stats = ({ stats }: { stats: Stat[] }) => stats.length ? <div className="dk-stats">{stats.map((s, i) => <div className="dk-stat" key={i} style={{ animationDelay: 0.5 + i * 0.1 + "s" }}><b>{s.value}</b><span>{s.label}</span>{s.note && <em>{s.note}</em>}{s.small && <small>{s.small}</small>}</div>)}</div> : null;
export const Row = ({ label, children }: { label: string; children: ReactNode }) => <div className="dk-row"><Kicker muted>{label}</Kicker><div>{children}</div></div>;
/** Shows the first few of a list and says how many are left, so a slide never scrolls and never drops items silently. */
export function Capped<T>({ items, max, where = "Notion", children }: { items: T[]; max: number; where?: string; children: (item: T, i: number) => ReactNode }) {
  return <>{items.slice(0, max).map(children)}{items.length > max && <p className="dk-more">+{items.length - max} more in {where}</p>}</>;
}
