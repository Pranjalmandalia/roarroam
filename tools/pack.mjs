// Puts the built game into one page, dist/RoarRoam.html, that opens with a double click and needs no internet.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const DIST = new URL("../dist/", import.meta.url), read = (f) => readFileSync(new URL(f, DIST));
// The stages of the long roads would make the file far too big: it holds the towns, and the browser version has everything.
const places = JSON.parse(read("routes/index.json")), stages = places.places.filter((p) => p.road).map((p) => `routes/${p.id}/`);
const files = ["routes", "shared", "audio"].flatMap((d) => readdirSync(new URL(d, DIST), { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !f.name.startsWith(".")).map((f) => `${f.parentPath}/${f.name}`.split("/dist/").pop().replace(/\/+/g, "/"))).filter((f) => !stages.some((s) => f.startsWith(s)));

let html = read("index.html").toString(), code = "";
html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, f) => { code = f; return ""; })
  .replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, f) => `<style>${read(f)}</style>`)
  .replace(/<link rel="modulepreload"[^>]*>/g, "");
if (!code || /(src|href)="\.\//.test(html)) throw new Error("The built page still points at files outside itself");

files.push(code);
const kept = places.places.filter((p) => !p.road);
const towns = Buffer.from(JSON.stringify({ ...places, places: kept, trips: [], sections: places.sections.map((s) => ({ ...s, places: s.places.filter((id) => kept.some((p) => p.id === id)) })).filter((s) => s.places.length) }));
const alone = Buffer.from(JSON.stringify({ joins: [], borders: [] }));       // no neighbours in this file, so a town keeps the land up to its edge
const parts = files.map((f) => (f === "routes/index.json" ? towns : f.endsWith("/joins.json") ? alone : read(f))), index = files.map((f, i) => [f, parts[i].length]);

/** Runs in the page: unpack every file, then start the game. */
async function open(index, code) {
  const text = document.getElementById("files").textContent, raw = atob(text), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const all = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const type = { jpg: "image/jpeg", json: "application/json" };
  let at = 0;
  globalThis.packed = {};
  for (const [name, size] of index) {
    const part = all.slice(at, at += size);
    if (name === code) { const s = document.createElement("script"); s.type = "module"; s.textContent = new TextDecoder().decode(part); document.body.append(s); }
    else if (name.endsWith(".js")) globalThis.packed[name] = `data:text/javascript,${encodeURIComponent(new TextDecoder().decode(part))}`;      // sound code from a blob is refused on a page opened from disk
    else globalThis.packed[name] = URL.createObjectURL(new Blob([part], { type: type[name.split(".").pop()] ?? "" }));
  }
  document.getElementById("files").remove();
}

const tail = `<script id="files" type="text/plain">${gzipSync(Buffer.concat(parts), { level: 9 }).toString("base64")}</script>
<script>(${open})(${JSON.stringify(index)}, ${JSON.stringify(code)});</script>\n`;
writeFileSync(new URL("RoarRoam.html", DIST), html.replace("</body>", () => `${tail}</body>`));
console.log(`dist/RoarRoam.html, ${files.length} files`);
