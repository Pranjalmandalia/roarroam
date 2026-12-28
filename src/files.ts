/** Where a file of the game is: on the server, or inside the page itself in the one-file download (tools/pack.mjs). */
const packed = (globalThis as { packed?: Record<string, string> }).packed;
export const url = (path: string) => packed?.[path] ?? import.meta.env.BASE_URL + path;
