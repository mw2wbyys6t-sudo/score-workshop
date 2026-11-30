import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    css: true,
  },
  build: {
    // VexFlow 5 以单一 ESM 入口发布，完整 vendor 约 1.2 MB；它已是独立懒加载 chunk。
    chunkSizeWarningLimit: 1300,
    rollupOptions: {
      output: {
        // Phase 8 代码分割：重型 vendor 独立 chunk（three/@react-three、tone、vexflow、react），
        // 配合 App 中 React.lazy 动态 import，使 3D/乐谱 vendor 仅在对应面板加载时下载。
        manualChunks(id) {
          const path = id.replace(/\\/g, "/");
          if (!path.includes("node_modules")) return undefined;
          if (/node_modules\/(three|@react-three|three-stdlib|react-reconciler|troika-three-text|troika-worker-utils|maath|camera-controls|meshline|stats-gl|webgl-constants|glsl-noise)\//.test(path)) {
            return "vendor-three";
          }
          if (path.includes("node_modules/tone/")) return "vendor-tone";
          if (path.includes("node_modules/vexflow/")) return "vendor-vexflow";
          if (/node_modules\/(react|react-dom|scheduler)\//.test(path)) return "vendor-react";
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:8080", changeOrigin: true },
    },
  },
  preview: {
    port: 4173,
    host: true,
    allowedHosts: [".trycloudflare.com", "localhost", "127.0.0.1"],
    proxy: {
      "/api": { target: "http://127.0.0.1:8080", changeOrigin: true },
    },
  },
});