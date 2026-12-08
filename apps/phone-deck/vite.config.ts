import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The page is served from inside the app's own files, so every address is relative.
  base: "./",
  resolve: { alias: { "@nou/deck": fileURLToPath(new URL("../../packages/deck", import.meta.url)) } },
  build: { target: "chrome120", assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined) },
});
