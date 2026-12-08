// "Ask Claude": the text and the addresses. The chat opens filled in and not sent.
export const MAX_LINK = 14000;
const APP = "claude://claude.ai/new?q=", WEB = "https://claude.ai/new?q=";

export const QUESTIONS = [
  { id: "simply", label: "Explain it simply", ask: "Explain it simply." },
  { id: "matters", label: "Why does it matter to me?", ask: "Why does it matter to me?" },
  { id: "enquiry", label: "Enquiry", ask: "My question: " },
] as const;
export type QuestionId = (typeof QUESTIONS)[number]["id"];

/** Context, a blank line, then the question. A very long context is shortened so the link stays within the limit. */
export function askText(context: string, question: QuestionId): string {
  const ask = QUESTIONS.find(q => q.id === question)!.ask;
  let chars = Array.from(context); // by code point, so Japanese and other wide characters are never cut in half
  const build = () => `Context: ${chars.join("")}\n\n${ask}`;
  while (chars.length && appLink(build()).length > MAX_LINK) chars = chars.slice(0, Math.floor(chars.length * 0.9));
  return build();
}
// encodeURIComponent leaves ' alone; encode it too so the native side can refuse any quote outright.
const encode = (text: string) => encodeURIComponent(text).replace(/'/g, "%27");
export const appLink = (text: string) => APP + encode(text);
export const webLink = (text: string) => WEB + encode(text);
