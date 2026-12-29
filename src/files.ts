/** Where a file of the game is: on the server, or inside the page itself in the one-file download (tools/pack.mjs). */
const packed = (globalThis as { packed?: Record<string, string> }).packed;
export const url = (path: string) => packed?.[path] ?? import.meta.env.BASE_URL + path;
export const inside = !!packed;

type Watcher = (path: string, bytes: number) => void;
let tell: Watcher | undefined;
/** Hear how much of each file has arrived. */
export const watch = (watcher?: Watcher) => { tell = watcher; };

let busy = 0, since = 0, spent = 0.5, got = 5e5;
/** Bytes a second that lately arrived. */
export const rate = () => got / spent;
function meter(open: boolean, bytes = 0) {
  if (open && !busy++) since = performance.now();
  if (open) return;
  got += bytes;
  if (!--busy) { spent += (performance.now() - since) / 1000; if (spent > 20) { spent /= 2; got /= 2; } }      // what is long ago counts for less
}

/** A file that did not arrive, as opposed to one that arrived and made no sense. */
export class Missing extends Error {}

/** Fetch a file piece by piece. */
export async function load(path: string): Promise<Blob> {
  let size = 0;
  meter(true);
  try {
    const r = await fetch(url(path));
    if (!r.ok) throw new Error(String(r.status));
    const parts: BlobPart[] = [], from = r.body!.getReader();
    for (;;) {
      const { done, value } = await from.read();
      if (done) return new Blob(parts);
      parts.push(value as BlobPart); tell?.(path, (size += value.length));
    }
  } catch (error) { throw new Missing(`${path}: ${error}`); } finally { meter(false, size); }
}
