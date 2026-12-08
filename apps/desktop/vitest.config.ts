import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
const deck = fileURLToPath(new URL("../../packages/deck", import.meta.url));
export default defineConfig({ plugins: [react()], resolve: { alias: { "@nou/deck": deck } }, test: { environment: "jsdom", setupFiles: ["./src/testSetup.ts"], include: ["src/**/*.test.{ts,tsx}"] } });
