import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { defineConfig } from "vite";

const CDN = "https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js";

/** What the loading screen counts: every file a route needs at the start and the pictures all routes share, its size, and its size as the server sends it. Terrain comes later, tile by tile. */
const PUBLIC = fileURLToPath(new URL("public/", import.meta.url));
const routes = (readdirSync(`${PUBLIC}routes`, { recursive: true }) as string[]).filter((f) => /^[^/]+\/[^./][^/]*\.\w+$/.test(f)).map((f) => `routes/${f}`);
const shared = readdirSync(`${PUBLIC}shared`).filter((f) => f.endsWith(".jpg")).map((f) => `shared/${f}`);
const sizes = Object.fromEntries([...routes, ...shared].map((f) => { const raw = readFileSync(PUBLIC + f); return [f, [raw.length, f.endsWith(".jpg") ? raw.length : gzipSync(raw).length]]; }));

export default defineConfig({
  define: { SIZES: JSON.stringify(sizes) },
  base: "./",
  server: { watch: { ignored: ["**/pipeline/**", "**/.tools/**", "**/dist/**", "**/review/**", "**/routes/**/terrain/**"] } },
  build: { target: "es2022", rollupOptions: { input: ["index.html", "starter/index.html"] } },
  plugins: [
    {
      // The starter asks a CDN for three.js. Serve the same version from public/vendor instead.
      name: "starter-local-three",
      transformIndexHtml: {
        order: "pre",
        handler: (html) => html.replace(CDN, "../vendor/three-0.149.0/three.min.js"),
      },
    },
  ],
});
