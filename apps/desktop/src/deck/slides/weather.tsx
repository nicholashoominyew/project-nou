import { RideTimeline } from "../diagrams";
import { Kicker, Stats, Title } from "../parts";
import { longDate, num, obj, str } from "../read";
import type { SlideModule } from "../types";

type Ride = { time: string; temp: number };
export type Weather = { headline: string; rideIn: Ride | null; rideHome: Ride | null; rain: number | null; sunrise: string; sunset: string };
const ride = (v: unknown): Ride | null => { const r = obj(v), temp = num(r.temp); return str(r.time) && temp !== null ? { time: str(r.time), temp } : null; };
const rides = (w: Weather) => [
  ...(w.rideIn ? [{ value: `${w.rideIn.temp}°C`, label: "Ride in" }] : []),
  ...(w.rideHome ? [{ value: `${w.rideHome.temp}°C`, label: "Ride home" }] : []),
];

export const weather: SlideModule<Weather> = {
  id: "weather", name: "Weather", kanji: "天",
  load: day => {
    const raw = obj(day.slides.weather);
    const w = { headline: str(raw.headline), rideIn: ride(raw.rideIn), rideHome: ride(raw.rideHome), rain: num(raw.rain), sunrise: str(raw.sunrise), sunset: str(raw.sunset) };
    return w.rideIn || w.rideHome ? w : null;
  },
  Component: ({ data }) => <>
    <Kicker>Ride weather</Kicker>
    <Title>{data.headline || "Today's rides"}</Title>
    <Stats stats={[...rides(data), ...(data.rain === null ? [] : [{ value: `${data.rain}%`, label: "Rain" }])]} />
    <RideTimeline sunrise={data.sunrise} sunset={data.sunset} rideIn={data.rideIn?.time ?? ""} rideHome={data.rideHome?.time ?? ""} />
  </>,
  notionLink: (_, day) => day.notionUrl,
  context: (w, day) => `Ride weather for ${longDate(day.date)}. ${w.headline ? w.headline + ". " : ""}${rides(w).map(r => `${r.label}: ${r.value}.`).join(" ")}${w.rain === null ? "" : ` Chance of rain ${w.rain}%.`}${w.sunset ? ` Sunset ${w.sunset}.` : ""}`,
  stat: w => (w.rideIn ? { value: `${w.rideIn.temp}°C`, label: "Ride in" } : undefined),
};
