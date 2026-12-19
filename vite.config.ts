import { defineConfig, type Plugin } from "vite";
import { createEditionBuildManifest } from "./scripts/edition-build-metadata.mjs";

const editions = ["lite", "standard", "full"] as const;
type Edition = (typeof editions)[number];
function editionForMode(mode: string): Edition { return editions.includes(mode as Edition) ? mode as Edition : "standard"; }
function editionManifestPlugin(edition: Edition): Plugin {
  return { name: "astral-edition-build-manifest", generateBundle(_options, bundle) {
    const manifest = createEditionBuildManifest(edition, bundle);
    this.emitFile({ type: "asset", fileName: "astral-edition-manifest.json", source: JSON.stringify(manifest, null, 2) + "\n" });
  }};
}

export default defineConfig(({ mode }) => {
  const edition = editionForMode(mode);
  return {
    define: { __ASTRAL_EDITION__: JSON.stringify(edition), __ASTRAL_IS_LITE__: JSON.stringify(edition === "lite"), __ASTRAL_HAS_ADVANCED_RESEARCH__: JSON.stringify(edition === "full"), __ASTRAL_HAS_MAPS__: JSON.stringify(edition !== "lite"), __ASTRAL_HAS_LOCAL_AI__: JSON.stringify(edition !== "lite"), __ASTRAL_HAS_KNOWLEDGE_GRAPH__: JSON.stringify(edition === "full") },
    plugins: [editionManifestPlugin(edition)],
    clearScreen: false,
    server: { host: "127.0.0.1", port: 1420, strictPort: true },
    envPrefix: ["VITE_", "TAURI_ENV_*"],
    build: {
      target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari14.1",
      minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
      sourcemap: Boolean(process.env.TAURI_ENV_DEBUG),
      cssCodeSplit: true, assetsInlineLimit: 4096, reportCompressedSize: true, chunkSizeWarningLimit: 650,
      rollupOptions: { output: { manualChunks(id) {
        if (!id.includes("node_modules")) return;
        if (id.includes("/pdfjs-dist/")) return "pdf-engine";
        if (id.includes("/leaflet/")) return "map-engine";
        if (id.includes("/sql.js/")) return "offline-sql";
        if (id.includes("/mammoth/")) return "document-parser";
        if (id.includes("/@codemirror/") || id.includes("/codemirror/")) return "code-editor";
        if (id.includes("/isomorphic-git/") || id.includes("/lightning-fs/")) return "git-workspace";
        if (id.includes("/jszip/")) return "archive-engine";
        if (id.includes("/@tauri-apps/")) return "tauri-bridge";
        return "vendor";
      }}}
    }
  };
});
