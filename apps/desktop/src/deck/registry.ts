// The slides, in order. To add one: write a module in slides/ and put it in this list (see docs/development/MORNING-DECK.md).
import { cover } from "./slides/cover";
import { weather } from "./slides/weather";
import { yourDay } from "./slides/day";
import { needsYou } from "./slides/needs";
import { aecTech, ai } from "./slides/news";
// Japanese is left out for now: to bring it back, import `japanese` from "./slides/japanese" and put it before `...teachings`.
import { teachings } from "./slides/teaching";
import { done } from "./slides/done";
import type { SlideModule } from "./types";

export const SLIDES: SlideModule[] = [cover, weather, yourDay, needsYou, aecTech, ai, ...teachings, done];
