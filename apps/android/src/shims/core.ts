// Stands in for Tauri on the phone. The desktop's timetable code asks for one thing here: the timetable, which comes from the imported file.
import { stored } from "../timetable";

export async function invoke<T = unknown>(command: string, _args?: Record<string, unknown>): Promise<T> {
  if (command === "timetable_get") return stored() as T;
  throw new Error(`Not available on the phone: ${command}`);
}
