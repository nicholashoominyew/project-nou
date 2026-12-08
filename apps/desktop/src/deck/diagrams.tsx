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

/** A clock axis from 05:00 to 22:00, read only: hour marks, a flag for each ride and the sunset. No track or round handles, so it is not taken for a slider. */
export function RideTimeline({ sunrise, sunset, rideIn, rideHome }: { sunrise: string; sunset: string; rideIn: string; rideHome: string }) {
  const at = (m: number) => Math.min(342, Math.max(0, ((m - 300) / 1020) * 342));
  const x = (time: string) => { const m = minutes(time); return m === null ? null : at(m); };
  const rise = x(sunrise), set = x(sunset), flags = [["TO WORK", rideIn, x(rideIn)], ["HOME", rideHome, x(rideHome)]] as const;
  const inside = (n: number) => Math.min(300, Math.max(42, n));
  return <svg className="dk-art" viewBox="0 0 342 112" role="img" aria-label={`Times of day: to work ${rideIn || "unknown"}, home ${rideHome || "unknown"}${sunrise ? `, sunrise ${sunrise}` : ""}${sunset ? `, sunset ${sunset}` : ""}`}>
    <text className="dk-small" x="0" y="10">WHEN YOU RIDE</text>
    {rise !== null && set !== null && set > rise && <rect className="dk-grow" x={rise} y="58" width={set - rise} height="6" fill="var(--accent)" opacity="0.45" />}
    <line x1="0" x2="342" y1="64" y2="64" stroke="var(--line)" strokeWidth="2" />
    {[6, 9, 12, 15, 18, 21].map(h => <g key={h}><line x1={at(h * 60)} x2={at(h * 60)} y1="64" y2="70" stroke="var(--line)" strokeWidth="2" /><text className="dk-small" x={at(h * 60)} y="82" textAnchor="middle">{String(h).padStart(2, "0")}:00</text></g>)}
    {flags.map(([label, time, px]) => px !== null && <g className="dk-pop" key={label} style={{ transformOrigin: `${px}px 64px`, animationDelay: "0.5s" }}><line x1={px} x2={px} y1="36" y2="64" stroke="var(--text)" strokeWidth="2" /><text className="dk-small" x={inside(px)} y="30" textAnchor="middle">{label} {time}</text></g>)}
    {rise !== null && <text className="dk-small accent" x={inside(rise)} y="106" textAnchor="middle">SUNRISE {sunrise}</text>}
    {set !== null && <><line x1={set} x2={set} y1="46" y2="94" stroke="var(--accent)" strokeWidth="2" strokeDasharray="4 3" /><text className="dk-small accent" x={inside(set)} y="106" textAnchor="middle">SUNSET {sunset}</text></>}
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
