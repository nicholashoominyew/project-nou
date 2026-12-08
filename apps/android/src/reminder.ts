// One daily notification at the chosen time, scheduled on the phone. Tapping it opens the deck.
import { LocalNotifications } from "@capacitor/local-notifications";

const KEY = "nou-phone-reminder";
const ID = 1;
export type Reminder = { on: boolean; time: string };

export function readReminder(): Reminder {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.time)) return { on: !!v.on, time: v.time };
  } catch { /* the default */ }
  return { on: false, time: "04:45" };
}

/** Replaces whatever was scheduled. Throws when notifications are not allowed. */
export async function setReminder(reminder: Reminder): Promise<void> {
  await LocalNotifications.cancel({ notifications: [{ id: ID }] });
  if (reminder.on) {
    let { display } = await LocalNotifications.checkPermissions();
    if (display !== "granted") ({ display } = await LocalNotifications.requestPermissions());
    if (display !== "granted") throw new Error("Notifications are off for Nou. Allow them in the phone's settings.");
    const [hour, minute] = reminder.time.split(":").map(Number);
    await LocalNotifications.schedule({ notifications: [{ id: ID, title: "Morning Deck", body: "Today's deck is ready.", schedule: { on: { hour, minute }, allowWhileIdle: true } }] });
  }
  localStorage.setItem(KEY, JSON.stringify(reminder));
}

export const onReminderTapped = (open: () => void) => LocalNotifications.addListener("localNotificationActionPerformed", open);
