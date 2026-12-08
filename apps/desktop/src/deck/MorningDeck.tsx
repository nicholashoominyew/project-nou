// The desktop host: the native bridge and Windows links around the shared deck screen. The only deck file that uses Tauri.
import { invoke } from "@tauri-apps/api/core";
import { appLink } from "@nou/deck/ask";
import type { DeckActions } from "@nou/deck/DeckPlayer";
import DeckScreen from "@nou/deck/DeckScreen";
import type { Call } from "@nou/deck/source";
import WindowControls from "../WindowControls";

const call: Call = (command, args) => invoke(command, args);
const open = (url: string) => invoke<string>("deck_open_link", { url });

export const desktopActions: DeckActions = {
  askClaude: async text => {
    try { return (await open(appLink(text))) === "web" ? "Opened claude.ai in your browser. Nothing is sent yet." : "Opened Claude. Nothing is sent yet."; }
    catch (error) {
      try { await navigator.clipboard.writeText(text); } catch { throw error; }
      return "Could not open Claude. Copied the text instead.";
    }
  },
  openNotion: async url => { await open(url); },
};

export default function MorningDeck({ onClose }: { onClose: () => void }) {
  return <DeckScreen call={call} actions={desktopActions} onClose={onClose} keeps="protected by Windows and stays on this computer"
    chrome={<div className="dk-window" data-tauri-drag-region><WindowControls /></div>} />;
}
