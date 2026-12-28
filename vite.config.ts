import { defineConfig } from "vite";

const CDN = "https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js";

export default defineConfig({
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
