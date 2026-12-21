import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Relative asset paths so the built app loads under file:// (window) and fjord:// (pages)
  base: "./",
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // fjord:// pages are served through the main process; point vite's live reload at the dev server itself
    hmr: { host: "localhost", port: 5173, protocol: "ws" },
  },
});
