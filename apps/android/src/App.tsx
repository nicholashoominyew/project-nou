import { App as Device } from "@capacitor/app";
import { useCallback, useEffect, useRef, useState } from "react";
import DeckScreen from "@nou/deck/DeckScreen";
import { call, phoneActions } from "./native";
import { onReminderTapped } from "./reminder";
import Settings from "./Settings";
import Today from "./Today";

type Screen = "today" | "deck" | "settings";

export default function App() {
  const [screen, setScreen] = useState<Screen>("today");
  const shown = useRef(screen);
  shown.current = screen;
  const today = useCallback(() => setScreen("today"), []);

  useEffect(() => {
    const listeners = [
      // The phone's back button closes whatever is on top, in the same way as Esc; on the opening screen it leaves the app.
      Device.addListener("backButton", () => {
        if (document.querySelector(".tt-focus") || shown.current === "deck") window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        else if (shown.current === "settings") setScreen("today");
        else void Device.minimizeApp();
      }),
      onReminderTapped(() => setScreen("deck")),
    ];
    return () => { for (const l of listeners) void l.then(h => h.remove()).catch(() => undefined); };
  }, []);

  if (screen === "deck") return <DeckScreen call={call} actions={phoneActions} onClose={today} keeps="protected by the Android Keystore and stays on this phone" />;
  if (screen === "settings") return <Settings onBack={today} />;
  return <Today openDeck={() => setScreen("deck")} openSettings={() => setScreen("settings")} />;
}
