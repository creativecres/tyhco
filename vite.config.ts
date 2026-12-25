import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function noStoreAppsDevHeaders(): Plugin {
  return {
    name: "nido-no-store-apps",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url && req.url.startsWith("/apps/")) {
          res.setHeader("Cache-Control", "no-store");
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), noStoreAppsDevHeaders()],
  clearScreen: false,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-ui": ["react", "react-dom", "zustand", "cmdk"],
          "vendor-echarts": ["echarts"],
        },
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    fs: {
      allow: [".", "./fonts"],
    },
    watch: {
      ignored: ["**/src-tauri/**", "**/vendor/**"],
    },
  },
});
