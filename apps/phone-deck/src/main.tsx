import { createRoot } from "react-dom/client";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/barlow-condensed/700.css";
import "../../desktop/src/styles.css";
import "../../desktop/src/theme.css";
import "./phone.css";
import DeckScreen from "@nou/deck/DeckScreen";
import { call, close, phoneActions, timetable } from "./native";

// Light or dark is the app's own theme setting, passed in the address.
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light";

createRoot(document.getElementById("root")!).render(
  <DeckScreen fill timetable={timetable} call={call} actions={phoneActions} onClose={close} keeps="protected by the Android Keystore and stays on this phone" />,
);
