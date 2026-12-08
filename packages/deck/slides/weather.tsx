import { RideTimeline } from "../diagrams";
import { Kicker, Stats, Title } from "../parts";
import { longDate, num, obj, str } from "../read";
import type { SlideModule } from "../types";

type Ride = { time: string; temp: number | null; rain: number | null; dayForecast: boolean };
export type Weather = { headline: string; rideIn: Ride | null; rideHome: Ride | null; sunrise: string; sunset: string; lights: boolean };
const ride = (v: unknown): Ride | null => { const r = obj(v); return str(r.time) ? { time: str(r.time), temp: num(r.temp), rain: num(r.rain), dayForecast: r.dayForecast === true } : null; };
const rides = (w: Weather) => [
  ...(w.rideIn ? [{ ...w.rideIn, label: `To work ${w.rideIn.time}` }] : []),
  ...(w.rideHome ? [{ ...w.rideHome, label: `Home ${w.rideHome.time}` }] : []),
];
const rainText = (r: Ride) => (r.rain === null ? "" : `Rain ${r.rain}%`);
const figures = (r: Ride) => [r.temp === null ? "" : `${r.temp}°C`, rainText(r).toLowerCase()].filter(Boolean).join(", ") + (r.dayForecast ? " (day forecast)" : "") || "no figures yet";

export const weather: SlideModule<Weather> = {
  id: "weather", name: "Weather", kanji: "天",
  load: day => {
    const raw = obj(day.slides.weather);
    const w = { headline: str(raw.headline), rideIn: ride(raw.rideIn), rideHome: ride(raw.rideHome), sunrise: str(raw.sunrise), sunset: str(raw.sunset), lights: raw.lights === true };
    return w.rideIn || w.rideHome ? w : null;
  },
  Component: ({ data }) => <>
    <Kicker>Ride weather</Kicker>
    <Title>{data.headline || "Today's rides"}</Title>
    <Stats stats={rides(data).map(r => ({ value: r.temp === null ? "–" : `${r.temp}°C`, label: r.label, note: r.temp === null && r.rain === null ? "No figures yet" : rainText(r), small: r.dayForecast ? "day forecast" : undefined }))} />
    {(data.lights || data.sunset) && <p className="dk-lights">{data.lights && <b>Lights on</b>}{data.sunset && <span>Sunset {data.sunset}</span>}</p>}
    <RideTimeline sunrise={data.sunrise} sunset={data.sunset} rideIn={data.rideIn?.time ?? ""} rideHome={data.rideHome?.time ?? ""} />
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: (w, day) => `Ride weather for ${longDate(day.date)}. ${w.headline ? w.headline + ". " : ""}${rides(w).map(r => `${r.label}: ${figures(r)}.`).join(" ")}${w.sunset ? ` Sunset ${w.sunset}.` : ""}${w.lights ? " Lights on." : ""}`,
  stat: w => (w.rideIn && w.rideIn.temp !== null ? { value: `${w.rideIn.temp}°C`, label: `To work ${w.rideIn.time}` } : undefined),
};
