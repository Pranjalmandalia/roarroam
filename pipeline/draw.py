"""Draw the route on a plain map, and the height profile, for checking by eye."""
import json
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.collections import LineCollection, PolyCollection
from common import CACHE, OUT, R, ROOT, hairpins, load_osm, to_local

INK, SOFT, BG = "#0b0b0b", "#52514e", "#fcfcfb"
ROUTE, WATER, WOOD, ROAD, NH3 = "#d03b3b", "#86b6ef", "#dcebd5", "#b5b3ac", "#77756f"
REVIEW = ROOT / "review"
HALO = dict(boxstyle="round,pad=0.25", fc="white", ec="none", alpha=.88)
MINOR = ("trunk", "primary", "secondary", "tertiary", "unclassified", "residential")


def main():
    if R.ID != "manali-rohtang":                                            # the drawings belong to the brief
        return
    REVIEW.mkdir(exist_ok=True)
    route = json.loads((OUT / "route.json").read_text())
    p, step = np.array(route["points"]), route["step_m"]
    nodes, ways = load_osm()
    ids = list(nodes)
    xy = dict(zip(ids, to_local([nodes[i]["lat"] for i in ids], [nodes[i]["lon"] for i in ids])))
    wood, water, roads, nh3 = [], [], [], []
    for w in ways.values():
        t = w.get("tags", {})
        g = np.array([xy[n] for n in w["nodes"] if n in xy])
        if len(g) < 2:
            continue
        if t.get("natural") in ("wood", "scrub") or t.get("landuse") == "forest":
            wood.append(g)
        elif t.get("waterway") in ("river", "stream"):
            water.append((g, 1.6 if t["waterway"] == "river" else .5))
        elif t.get("ref") == "NH3":
            nh3.append(g)
        elif t.get("highway") in MINOR:
            roads.append(g)
    pins = hairpins(p)

    def at(m):
        return p[min(len(p) - 1, int(round(m / step)))]

    def base(ax, lw):
        ax.set_facecolor(BG)
        ax.add_collection(PolyCollection(wood, fc=WOOD, ec="none"))
        ax.add_collection(LineCollection([g for g, _ in water], colors=WATER, linewidths=[k for _, k in water]))
        ax.add_collection(LineCollection(roads, colors=ROAD, linewidths=.7))
        ax.add_collection(LineCollection(nh3, colors=NH3, linewidths=1.6))
        ax.plot(p[:, 0], p[:, 1], color=ROUTE, lw=lw, zorder=5, solid_joinstyle="round")
        ax.set_aspect("equal")
        ax.set_xticks([])
        ax.set_yticks([])
        for s in ax.spines.values():
            s.set_color("#c3c2b7")

    def km_marks(ax, kms):
        for km in kms:
            c = at(km * 1000)
            ax.plot(*c[:2], "o", ms=5, color="white", mec=ROUTE, mew=1.5, zorder=7)
            ax.annotate(f"{km}", c[:2], (7, -7), textcoords="offset points", fontsize=10,
                        color=SOFT, zorder=9, bbox=dict(boxstyle="round,pad=0.1", fc="white", ec="none", alpha=.88))

    def scale(ax, metres, text):
        (x0, x1), (y0, y1) = ax.get_xlim(), ax.get_ylim()
        x, y = x0 + .04 * (x1 - x0), y0 + .03 * (y1 - y0)
        ax.plot([x, x + metres], [y, y], color=INK, lw=3, zorder=9)
        ax.text(x + metres / 2, y + .012 * (y1 - y0), text, ha="center", va="bottom", fontsize=11,
                color=INK, zorder=9, bbox=HALO)
        nx = x1 - .05 * (x1 - x0)
        ax.annotate("N", (nx, y1 - .02 * (y1 - y0)), (nx, y1 - .08 * (y1 - y0)), ha="center", color=INK,
                    fontsize=13, arrowprops=dict(arrowstyle="->", color=INK, lw=1.6), zorder=9)

    places = {q["name"]: q for q in route["places"]}
    a, b = places["Gulaba"]["at_m"], places["Marhi"]["at_m"]
    sec = p[int(a / step):int(b / step) + 1]
    fig, (ax, zx) = plt.subplots(1, 2, figsize=(19, 15), facecolor=BG)
    base(ax, 2.2)
    ax.set_xlim(p[:, 0].min() - 2300, p[:, 0].max() + 1300)
    ax.set_ylim(p[:, 1].min() - 500, p[:, 1].max() + 500)
    side = {"Manali": (14, -4), "Palchan": (-14, -24), "Kothi": (-4, 24), "Gulaba": (-16, 24),
            "Marhi": (-20, 14), "Rohtang Pass": (-20, 8)}
    for q in route["places"]:
        c, (dx, dy) = at(q["at_m"]), side[q["name"]]
        ax.plot(*c[:2], "o", ms=10, color=INK, mec="white", mew=2, zorder=8)
        ax.annotate(f"{q['name']}\n{q['at_m']/1000:.1f} km, {q['height_m']:.0f} m", c[:2], (dx, dy),
                    textcoords="offset points", ha="left" if dx > 0 else "right", va="center",
                    fontsize=12, color=INK, weight="bold", bbox=HALO, zorder=10)
    km_marks(ax, range(5, 50, 5))
    ax.annotate("Left fork: NH3 to Solang\nand Atal Tunnel (not used)", to_local(32.3185, 77.1530)[0],
                (10, 62), textcoords="offset points", ha="left", fontsize=11, color=SOFT, bbox=HALO, zorder=10)
    x0, y0 = sec[:, :2].min(0) - 250
    x1, y1 = sec[:, :2].max(0) + 250
    ax.plot([x0, x1, x1, x0, x0], [y0, y0, y1, y1, y0], color=INK, lw=1, ls=(0, (5, 4)), zorder=6)
    scale(ax, 2000, "2 km")
    title = dict(loc="left", fontsize=17, color=INK, weight="bold", pad=12)
    ax.set_title(f"Manali to Rohtang Pass: {route['length_m']/1000:.1f} km by the old road", **title)

    base(zx, 3)
    zx.set_xlim(x0, x1)
    zx.set_ylim(y0, y1)
    here = np.array([at(m)[:2] for m, _ in pins if a <= m <= b])
    zx.plot(here[:, 0], here[:, 1], "o", ms=11, mfc="none", mec=INK, mew=1.4, zorder=7)
    for n, off in (("Gulaba", (-70, 10)), ("Marhi", (12, 12))):
        c = at(places[n]["at_m"])
        zx.plot(*c[:2], "o", ms=11, color=INK, mec="white", mew=2, zorder=8)
        zx.annotate(n, c[:2], off, textcoords="offset points", fontsize=13, weight="bold", color=INK, bbox=HALO, zorder=10)
    km_marks(zx, range(int(a // 1000) + 1, int(b // 1000) + 1))
    scale(zx, 500, "500 m")
    zx.set_title(f"First section to build: Gulaba to Marhi, {(b-a)/1000:.1f} km", **title)

    line = plt.Line2D
    keys = [(line([], [], color=ROUTE, lw=3), "Our route"), (line([], [], color=NH3, lw=2), "NH3 where we do not use it"),
            (line([], [], color=ROAD, lw=1), "Other roads"), (line([], [], color=WATER, lw=2), "Rivers and streams"),
            (plt.Rectangle((0, 0), 1, 1, fc=WOOD), "Forest and scrub"),
            (line([], [], marker="o", ls="", mfc="none", mec=INK, ms=9),
             f"Hairpin ({len(here)} in this section, {len(pins)} on the route)")]
    fig.legend(*zip(*keys), loc="lower center", ncol=6, frameon=False, fontsize=12, bbox_to_anchor=(.5, .022))
    fig.text(.99, .006, "Map data © OpenStreetMap contributors (ODbL)", ha="right", fontsize=11, color=SOFT)
    fig.tight_layout(rect=(0, .05, 1, 1))
    fig.savefig(REVIEW / "route-map.png", dpi=110)

    dem = np.load(CACHE / "debug.npz")["dem"]
    km = np.arange(len(p)) * step / 1000
    fig, ax = plt.subplots(figsize=(15, 6), facecolor=BG)
    ax.set_facecolor(BG)
    ax.plot(km, dem, color=ROAD, lw=1, label="Raw elevation under the road")
    ax.plot(km, p[:, 2], color="#2a78d6", lw=2, label="Road height used in the game")
    for q in route["places"]:
        ax.plot(q["at_m"] / 1000, q["height_m"], "o", ms=9, color="#2a78d6", mec=BG, mew=2, zorder=5)
        ax.annotate(f"{q['name']}\n{q['height_m']:.0f} m", (q["at_m"] / 1000, q["height_m"]),
                    (4, -38) if q["name"] == "Kothi" else (0, 14),
                    textcoords="offset points", ha="left" if q["name"] in ("Manali", "Kothi") else "right", fontsize=11, color=INK)
    ax.set(xlim=(-.5, 51.5), ylim=(1800, 4200))
    ax.set_xlabel("Distance from Manali (km)", color=SOFT)
    ax.set_ylabel("Height above sea level (m)", color=SOFT)
    ax.grid(axis="y", color="#e1e0d9", lw=.8)
    ax.tick_params(colors=SOFT, length=0)
    for s in ax.spines.values():
        s.set_visible(False)
    ax.legend(frameon=False, loc="lower right", fontsize=11)
    ax.set_title("Height along the route", loc="left", fontsize=15, weight="bold", color=INK)
    credit = json.loads((OUT / "attribution.json").read_text())["credits"][1]["text"]
    fig.text(.01, .01, credit, fontsize=7.5, color=SOFT)
    fig.tight_layout(rect=(0, .03, 1, 1))
    fig.savefig(REVIEW / "height-profile.png", dpi=110)


if __name__ == "__main__":
    main()
