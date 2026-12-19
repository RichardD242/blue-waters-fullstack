import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Relative asset paths so the built app loads under file:// in Electron
  base: "./",
  plugins: [react(), tailwindcss()],
});
