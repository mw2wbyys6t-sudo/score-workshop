import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  publicDir: "qoder-site-public",
  define: {
    "import.meta.env.VITE_QODER_SITE_DEMO": JSON.stringify("1"),
  },
  build: {
    outDir: "qoder-site-dist",
    emptyOutDir: true,
    // 与本地构建一致：VexFlow 是独立懒加载的单入口 vendor，阈值对齐实测体积。
    chunkSizeWarningLimit: 1300,
    rollupOptions: {
      output: {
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
});
