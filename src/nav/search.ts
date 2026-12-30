import { common, type Index, type WorldFile } from "../data";
import type { Pick } from "./atlas";
import { sectionOf } from "./legend";
import { label, onto } from "./sheet";

/** Of each place, the names the map of the world does not carry: name, kind, east, north, height. */
type Names = Record<string, Record<"streets" | "food" | "shops", [string, string, number, number, number][]>>;
/** Something found: the town it belongs to, metres from the rider as the crow flies, and how close to look at it. */
export interface Hit extends Pick { town: string; away: number; wide: boolean }

const MOST = 7, SAME = 3000;                // hits shown; metres within which one name means one thing
export const NEARBY = 10000;

/** Finds towns, villages, sights, streets, food stops and shops in every place, whether or not it is open. */
export class Search {
  private all: Omit<Hit, "away">[];
  private asked?: Promise<void>;

  constructor(private readonly world: WorldFile, private readonly index: Index) {
    this.all = this.places.flatMap((s) => {
      const [e, n] = s.main[0], home = s.sights.find((q) => q.name === s.town);
      return [{ name: s.town, what: s.kind ?? "Town", place: s.id, e: home?.e ?? e, n: home?.n ?? n, h: home?.h, ...onto(s, home?.e ?? e, home?.n ?? n), town: s.town, wide: true },
        ...s.sights.map((q) => ({ name: q.name, what: q.what, place: s.id, e: q.e, n: q.n, h: q.h, ...onto(s, q.e, q.n), town: s.town, wide: true }))];
    });
  }

  private get places() { return this.world.places.filter((s) => this.index.places.some((p) => p.id === s.id)); }

  /** Fetch the smaller names, the first time somebody searches. */
  ready(): Promise<void> {
    return this.asked ??= common<Names>("names.json").then((names) => {
      for (const s of this.places) for (const [group, list] of Object.entries(names[s.id] ?? {})) for (const [name, kind, e, n, h] of list)
        this.all.push({ name, what: group === "streets" ? "Street" : group === "food" ? `Food stop, ${kind}` : label(kind), place: s.id, e, n, h, ...onto(s, e, n), town: s.town, wide: group === "shops" && sectionOf(kind) === "sight" });
    }).catch((error) => { console.error(error); this.asked = undefined; });
  }

  /** The best matches, the very name first, then names that begin with the text, then the closest. near: only within this many metres. */
  find(text: string, me: { x: number; y: number }, near = Infinity): Hit[] {
    const t = text.trim().toLowerCase(), first = (h: Hit) => (h.name.toLowerCase() === t ? 0 : h.name.toLowerCase().startsWith(t) ? 1 : 2), out: Hit[] = [];
    if (!t) return out;
    const hits = this.all.filter((p) => p.name.toLowerCase().includes(t)).map((p): Hit => ({ ...p, away: Math.hypot(p.x - me.x, p.y - me.y) })).filter((h) => h.away < near);
    for (const h of hits.sort((a, b) => first(a) - first(b) || a.away - b.away)) {
      if (!out.some((o) => o.name.toLowerCase() === h.name.toLowerCase() && Math.hypot(o.x - h.x, o.y - h.y) < SAME)) out.push(h);
      if (out.length === MOST) break;
    }
    return out;
  }
}
