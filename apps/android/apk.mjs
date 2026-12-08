// Builds the debug APK with the Gradle wrapper. Run through "npm run apk". Needs the Android SDK and JDK 21.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("./android", import.meta.url));
const windows = process.platform === "win32";
const env = { ...process.env };
const usual = join(env.LOCALAPPDATA ?? join(homedir(), "Android"), windows ? "Android/Sdk" : "Sdk");
if (!env.ANDROID_HOME && existsSync(usual)) env.ANDROID_HOME = usual;
// The full path: Windows does not always look in the current folder. Quoted for folders with spaces.
execFileSync(windows ? `"${join(project, "gradlew.bat")}"` : "./gradlew",["testDebugUnitTest", "assembleDebug"], { cwd: project, env, stdio: "inherit", shell: windows });
console.log("\nAPK: apps/android/android/app/build/outputs/apk/debug/app-debug.apk");
