// Invented data for building and trying the deck. This repository is public: nothing here may come from a real daily page.
import { themeFor } from "./themes";
import type { DeckDay } from "./types";

export const sampleDay = (date: string): DeckDay => ({
  date, theme: themeFor(date), sample: true,
  slides: {
    weather: { headline: "Take a waterproof", rideIn: { time: "08:00", temp: 9, rain: 10 }, rideHome: { time: "17:00", temp: 7, rain: 40 }, sunrise: "07:45", sunset: "16:05", lights: true },
    day: {
      plan: [{ start: "05:00", end: "06:00", label: "Reading" }, { start: "09:00", end: "17:00", label: "Work" }, { start: "19:00", end: "20:00", label: "Cooking" }],
      todos: ["Home: Water the plants", "Bills: Pay the example subscription", "Reply to the sample message"],
    },
    needs: { items: [{ title: "Choose a colour for the example shelf", from: "Sample bot" }, { title: "Approve the sample plan", from: "Sample bot" }] },
    aec: { title: "Example studio ships a drawing checker", source: "Sample feed", summary: "An invented tool that reads plans and lists clashes.", points: ["Upload the model", "Check for clashes", "Send the list to site"] },
    ai: { title: "Example lab writes about agent testing", source: "Sample feed", summary: "An invented article about checking what an agent did.", points: ["Give it a task", "Record each step", "Compare with the goal"], more: [{ label: "Learn", text: "A made-up short course on evaluation" }] },
    japanese: { phrase: [{ jp: "七転び八起き", reading: "ななころび やおき", meaning: "Fall seven times, get up eight" }] },
    teaching: { items: [
      { title: "Small steps beat big plans", tryThis: "Do the first two minutes of the task you are putting off.", source: "Invented for testing", steps: ["Pick one task", "Start for two minutes", "Decide whether to carry on"] },
      { title: "Finish one thing before starting the next", tryThis: "Close one open job before lunch.", source: "Invented for testing" },
      { title: "Ask before you assume", tryThis: "Check one thing you were about to guess.", source: "Invented for testing" },
    ] },
  },
});
