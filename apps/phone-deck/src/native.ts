// The bridge to the NOU Android app (deck/DeckBridge.kt): Notion, the Keystore, the saved deck and opening links.
// One JSON message out, one back with the same id. Commands carry the desktop's names.
import { webLink } from "@nou/deck/ask";
import type { DeckActions } from "@nou/deck/DeckPlayer";
import type { Call, PlanBlock } from "@nou/deck/source";

type Bridge = { postMessage(text: string): void; onmessage: ((event: { data: string }) => void) | null };
type Reply = { id: number; ok?: unknown; error?: { kind: string; message: string } };

const bridge = (window as unknown as { nouDeck?: Bridge }).nouDeck;
const waiting = new Map<number, { resolve: (value: any) => void; reject: (error: unknown) => void }>();
let last = 0;

if (bridge) bridge.onmessage = event => {
  const reply = JSON.parse(event.data) as Reply;
  const one = waiting.get(reply.id);
  if (!one) return;
  waiting.delete(reply.id);
  if (reply.error) one.reject(reply.error); else one.resolve(reply.ok ?? null);
};

export const call: Call = <T,>(command: string, args?: Record<string, unknown>) => new Promise<T>((resolve, reject) => {
  if (!bridge) return reject({ kind: "other", message: "This page only works inside the NOU app." });
  const id = ++last;
  waiting.set(id, { resolve, reject });
  bridge.postMessage(JSON.stringify({ id, command, args: args ?? {} }));
});

/** The timetable the app already holds. */
export const timetable = (date: string) => call<{ plan: PlanBlock[] }>("deck_timetable", { date }).then(reply => reply.plan);

export const close = () => void call("deck_close").catch(() => undefined);

export const phoneActions: DeckActions = {
  // Claude's Android app takes the text from this address and fills its box without sending it.
  askClaude: async text => {
    await call("open_link", { url: webLink(text) });
    return "Opened Claude. Nothing is sent yet.";
  },
  openNotion: async url => { await call("open_link", { url }); },
};
