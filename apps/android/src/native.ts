// The app's native side (DeckNativePlugin.java): Notion, the Keystore, the saved deck and opening links.
import { registerPlugin } from "@capacitor/core";
import { webLink } from "@nou/deck/ask";
import type { DeckActions } from "@nou/deck/DeckPlayer";
import type { Call } from "@nou/deck/source";

type Plugin = Record<"status" | "connect" | "disconnect" | "fetch" | "cacheSave" | "cacheLoad" | "openLink", (args?: Record<string, unknown>) => Promise<any>>;
const DeckNative = registerPlugin<Plugin>("DeckNative");

/** The shared deck asks by the desktop's command names. */
const COMMANDS: Record<string, keyof Plugin> = {
  deck_notion_status: "status", deck_notion_connect: "connect", deck_notion_disconnect: "disconnect",
  deck_notion_fetch: "fetch", deck_cache_save: "cacheSave", deck_cache_load: "cacheLoad",
};

export const call: Call = async <T,>(command: string, args?: Record<string, unknown>): Promise<T> => {
  const method = COMMANDS[command];
  if (!method) throw new Error(`Unknown command: ${command}`);
  try {
    const reply = await DeckNative[method](args);
    return (command === "deck_cache_load" ? reply.deck ?? null : reply) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    throw { kind: e.code ?? "other", message: e.message ?? String(error) };
  }
};

export const phoneActions: DeckActions = {
  // Claude's Android app takes the text from this address and fills its box without sending it.
  askClaude: async text => {
    await DeckNative.openLink({ url: webLink(text) });
    return "Opened Claude. Nothing is sent yet.";
  },
  openNotion: async url => { await DeckNative.openLink({ url }); },
};
