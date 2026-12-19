import { defineConfig } from "vite";

const editions = ["lite", "standard", "full"] as const;
type Edition = (typeof editions)[number];
function editionForMode(mode: string): Edition {
  return editions.includes(mode as Edition) ? mode as Edition : "standard";
}

export default defineConfig(({ mode }) => ({
  define: { __ASTRAL_EDITION__: JSON.stringify(editionForMode(mode)) },
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari14.1",
    minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
    sourcemap: Boolean(process.env.TAURI_ENV_DEBUG),
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("/pdfjs-dist/")) return "pdf-engine";
          if (id.includes("/leaflet/")) return "map-engine";
          if (id.includes("/sql.js/")) return "offline-sql";
          if (id.includes("/mammoth/")) return "mammoth-parser";
          return "vendor";
        }
      }
    }
  }
});
