// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

function copyPgliteAssetsForVercel(): Plugin {
  const copyAssets = () => {
    if (!process.env["VERCEL"]) return;
    const funcDir = path.resolve(process.cwd(), ".vercel/output/functions/__server.func");
    if (!fs.existsSync(funcDir)) return;
    const srcDir = path.resolve(process.cwd(), "node_modules/@electric-sql/pglite/dist");
    const destDir = path.join(funcDir, "pglite");
    fs.mkdirSync(destDir, { recursive: true });
    for (const file of ["pglite.wasm", "initdb.wasm", "pglite.data"]) {
      const src = path.join(srcDir, file);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(destDir, file));
      }
    }
  };

  return {
    name: "copy-pglite-assets-for-vercel",
    apply: "build",
    enforce: "post",
    buildApp: {
      order: "post",
      async handler() {
        copyAssets();
      },
    },
    closeBundle() {
      copyAssets();
    },
  };
}

export default defineConfig({
  plugins: [copyPgliteAssetsForVercel()],
  vite: {
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
      warmup: {
        clientFiles: ["./src/routes/**/*.tsx", "./src/components/**/*.tsx"],
      },
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-router",
        "@tanstack/react-query",
        "firebase/app",
        "firebase/auth",
        "lucide-react",
        "recharts",
        "sonner",
        "date-fns",
        "zod",
        "clsx",
        "tailwind-merge",
        "class-variance-authority",
        "@radix-ui/react-checkbox",
        "@radix-ui/react-dialog",
        "@radix-ui/react-label",
        "@radix-ui/react-select",
        "@radix-ui/react-slot",
        "@radix-ui/react-switch",
      ],
    },
  },
  nitro: {
    preset: process.env["VERCEL"] ? "vercel" : "node-server",
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
