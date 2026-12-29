/** Where a file of the game is: on the server, or inside the page itself in the one-file download (tools/pack.mjs). */
const packed = (globalThis as { packed?: Record<string, string> }).packed;
export const url = (path: string) => packed?.[path] ?? import.meta.env.BASE_URL + path;
export const inside = !!packed;

type Watcher = (path: string, bytes: number) => void;
let tell: Watcher | undefined;
/** Hear how much of each file has arrived. */
export const watch = (watcher?: Watcher) => { tell = watcher; };

/** Fetch a file piece by piece. */
export async function load(path: string): Promise<Blob> {
  const r = await fetch(url(path));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const parts: BlobPart[] = [], from = r.body!.getReader();
  for (let got = 0; ;) {
    const { done, value } = await from.read();
    if (done) return new Blob(parts);
    parts.push(value as BlobPart); tell?.(path, (got += value.length));
  }
}
