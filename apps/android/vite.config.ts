import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  plugins: [react()],
  resolve: { alias: {
    "@nou/deck": here("../../packages/deck"),
    // The timetable's countdown is the desktop's own code. Its few "native" calls are answered from the imported file.
    "@tauri-apps/api/core": here("./src/shims/core.ts"),
  } },
  build: { target: "chrome120", assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined) },
});
