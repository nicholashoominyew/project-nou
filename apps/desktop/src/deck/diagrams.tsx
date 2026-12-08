// Reusable SVG templates, filled from data. Colours come from the theme tokens; drawing-in is CSS and stops for reduced motion.
import { useState, type ReactNode } from "react";
import { minutes } from "./read";

const R = (n: number) => Math.round(n * 1000) / 1000;
/** A ring segment from `from` to `to`, both 0 to 1 clockwise from the top. */
const Arc = ({ cx, cy, r, from, to, width, delay = 0, colour = "var(--accent)" }: { cx: number; cy: number; r: number; from: number; to: number; width: number; delay?: number; colour?: string }) =>
  <circle className="dk-draw" cx={cx} cy={cy} r={r} pathLength={1} fill="none" stroke={colour} strokeWidth={width} strokeDasharray={`${R(to - from)} 2`} transform={`rotate(${R(-90 + from * 360)} ${cx} ${cy})`} style={{ animationDelay: delay + "s" }} />;

export const Cog = ({ size = 22 }: { size?: number }) => <svg className="dk-spin" width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
  {Array.from({ length: 12 }, (_, i) => <rect key={i} x="90" y="19" width="20" height="15" fill="var(--accent)" transform={`rotate(${i * 30} 100 100)`} />)}
</svg>;

/** Seven segments, today filled; the day of the month sits in the middle. */
export function WeekRing({ today, label }: { today: number; label: string }) {
  return <svg className="dk-art" viewBox="0 0 342 170" role="img" aria-label={label}>
    {Array.from({ length: 7 }, (_, i) => <Arc key={i} cx={171} cy={85} r={70} width={i === today ? 16 : 8} from={i / 7 + 0.008} to={(i + 1) / 7 - 0.008} delay={i * 0.08} colour={i === today ? "var(--accent)" : "var(--line)"} />)}
    <text className="dk-big" x="171" y="98" textAnchor="middle">{label.match(/\d+/)?.[0].padStart(2, "0")}</text>
  </svg>;
}

/** A 24 hour dial, midnight at the top. Blocks without an end time are marked as points. */
export function Dial({ blocks }: { blocks: { start: string; end: string; label: string }[] }) {
  const spans = blocks.flatMap(b => { const a = minutes(b.start), z = minutes(b.end); return a === null ? [] : [{ a, z: z !== null && z > a ? z : null }]; });
  const total = spans.reduce((sum, b) => sum + (b.z === null ? 0 : b.z - b.a), 0);
  return <svg className="dk-art" viewBox="0 0 342 196" role="img" aria-label={"24 hour dial: " + blocks.map(b => `${b.label} ${b.start}${b.end ? " to " + b.end : ""}`).join(", ")}>
    <circle cx="171" cy="98" r="72" fill="none" stroke="var(--line)" strokeWidth="16" />
    {spans.map((b, i) => <Arc key={i} cx={171} cy={98} r={72} width={16} from={b.a / 1440} to={(b.z ?? b.a + 10) / 1440} delay={0.3 + i * 0.15} />)}
    <text className="dk-big" x="171" y="103" textAnchor="middle">{total ? `${Math.round(total / 6) / 10} H` : spans.length}</text>
    <text className="dk-small" x="171" y="122" textAnchor="middle">{total ? "PLANNED" : "TIMED"}</text>
    <text className="dk-small" x="171" y="10" textAnchor="middle">00</text><text className="dk-small" x="266" y="101" textAnchor="middle">06</text>
    <text className="dk-small" x="171" y="195" textAnchor="middle">12</text><text className="dk-small" x="76" y="101" textAnchor="middle">18</text>
  </svg>;
}

/** The day from 05:00 to 22:00: daylight as a bar, the two rides as dots. */
export function RideTimeline({ sunrise, sunset, rideIn, rideHome }: { sunrise: string; sunset: string; rideIn: string; rideHome: string }) {
  const x = (time: string) => { const m = minutes(time); return m === null ? null : Math.min(342, Math.max(0, ((m - 300) / 1020) * 342)); };
  const rise = x(sunrise), set = x(sunset), dots = [["RIDE IN", x(rideIn)], ["HOME", x(rideHome)]] as const;
  return <svg className="dk-art" viewBox="0 0 342 76" role="img" aria-label={`Daylight ${sunrise || "unknown"} to ${sunset || "unknown"}; ride in ${rideIn || "unknown"}, ride home ${rideHome || "unknown"}`}>
    <rect x="0" y="30" width="342" height="12" rx="6" fill="var(--line)" />
    {rise !== null && set !== null && set > rise && <rect className="dk-grow" x={rise} y="30" width={set - rise} height="12" rx="6" fill="var(--accent)" />}
    {dots.map(([label, at]) => at !== null && <g className="dk-pop" key={label} style={{ transformOrigin: `${at}px 36px`, animationDelay: "0.7s" }}><circle cx={at} cy="36" r="9" fill="var(--text)" stroke="var(--bg)" strokeWidth="2" /><text className="dk-small" x={Math.min(318, Math.max(26, at))} y="18" textAnchor="middle">{label}</text></g>)}
    {rise !== null && <text className="dk-small accent" x={Math.max(34, rise)} y="64" textAnchor="middle">UP {sunrise}</text>}
    {set !== null && <text className="dk-small accent" x={Math.min(308, set)} y="64" textAnchor="middle">SET {sunset}</text>}
  </svg>;
}

/** Up to four steps joined in order. */
export function Flow({ steps }: { steps: string[] }) {
  const shown = steps.slice(0, 4);
  if (!shown.length) return null;
  return <svg className="dk-art" viewBox={`0 0 342 ${shown.length * 54 - 14}`} role="img" aria-label={"Steps: " + shown.join(", then ")}>
    {shown.slice(1).map((_, i) => <line key={i} className="dk-flow" x1="22" x2="22" y1={i * 54 + 40} y2={i * 54 + 54} stroke="var(--accent)" strokeWidth="2" />)}
    {shown.map((step, i) => <g className="dk-pop" key={i} style={{ transformOrigin: `22px ${i * 54 + 20}px`, animationDelay: 0.25 + i * 0.15 + "s" }}>
      <rect x="1" y={i * 54 + 1} width="340" height="38" rx="8" fill="none" stroke="var(--line)" strokeWidth="2" />
      <text className="dk-small accent" x="22" y={i * 54 + 24} textAnchor="middle">{i + 1}</text>
      <text className="dk-label" x="44" y={i * 54 + 25}>{step.length > 38 ? step.slice(0, 37) + "…" : step}</text>
    </g>)}
  </svg>;
}

const IMAGE = /^data:image\/(svg\+xml|png|jpeg|webp)[;,]/;
/** The day's drawn illustration, only ever as an image (an <img> runs no script). Anything missing or broken gives the template instead. */
export function Illustration({ src, alt, fallback }: { src?: string; alt: string; fallback: ReactNode }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken || !IMAGE.test(src)) return <>{fallback}</>;
  return <img className="dk-illustration" src={src} alt={alt} draggable={false} onError={() => setBroken(true)} />;
}
