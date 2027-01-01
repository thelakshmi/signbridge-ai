import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// SignBridge AI frontend — plain React + Vite + Tailwind.
// The FastAPI backend runs separately on 127.0.0.1:8000 and allows CORS from this origin.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    // three.js is large by nature; it is lazy-loaded in its own chunk (see App.tsx),
    // so raise the warning threshold instead of failing on it.
    chunkSizeWarningLimit: 1400,
  },
});
