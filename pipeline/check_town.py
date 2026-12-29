"""Checks for a town's streets and the highway: ground, slopes and bridges. Run after town.py."""
import json
import numpy as np
from scipy.ndimage import map_coordinates
from common import OUT, R
from features import Ground
from streets import GRADE


def main():
    d, ground, ok = json.loads((OUT / "streets.json").read_text()), Ground(), True

    def z(e, n):
        a, b = e // 512 * 512, n // 512 * 512
        t = ground.z[(a, b)]
        c = 512 / (len(t) - 1)
        return float(map_coordinates(t, [[(n - b) / c], [(e - a) / c]], order=1)[0])

    def say(good, name, note):
        nonlocal ok
        ok &= good
        print("PASS" if good else "FAIL", name, "|", note)
    over, total, floats, steep = [], 0, 0, []
    for s in d["streets"]:
        p, st = np.array(s["points"]), s["step_m"]
        v = np.gradient(p[:, :2], axis=0)
        v /= np.hypot(*v.T)[:, None]
        g = np.abs(np.diff(p[:, 2])) / st
        steep.append((float(g.max()), s["kind"], s["name"], int(g.argmax() * st)))
        spans = [(b["from_m"] / st - 2, b["to_m"] / st + 2) for b in s["bridges"]]
        inside = [(t["from_m"] / st - 1, t["to_m"] / st + 1) for t in s.get("tunnels", []) if not t["shed"]]
        for i in range(0, len(p), 2):
            if any(a <= i <= b for a, b in inside):
                continue
            bridge = any(a <= i <= b for a, b in spans)
            for x in (-s["width_m"] / 2, 0, s["width_m"] / 2):
                gap = z(p[i, 0] + v[i, 1] * x, p[i, 1] - v[i, 0] * x) - p[i, 2]
                total += 1
                if gap > -.02:
                    over.append((s["name"], int(i * st), round(gap, 2)))
                side = "left" if x < 0 else "right"
                walled = any(w["side"] == side and w["from_m"] - 3 < i * st < w["to_m"] + 3 for w in s["walls"])
                floats += gap < -1 and not bridge and not walled and x != 0
    say(len(over) / total < .005, "Ground stays under the streets", f"{len(over)} of {total} spots touch, highest {max([o[2] for o in over], default=0)} m {over[:3]}")
    say(floats == 0, "No raised street without a wall", f"{floats} spots")
    top = max(steep)
    say(top[0] < R.STEEPEST_STREET, f"No street steeper than {R.STEEPEST_STREET:.0%}", f"steepest {top[0]:.1%} on {top[2] or 'an unnamed ' + top[1]}; trunk road {max((s[0] for s in steep if s[1] in ('trunk', 'highway')), default=0):.1%}")
    clear = []
    for s in d["streets"]:
        for b in s["bridges"]:
            if b["river"]:
                q = s["points"][int((b["from_m"] + b["to_m"]) / 2 / s["step_m"])]
                w = min((w for r in d["rivers"] for w in r["points"]), key=lambda a: np.hypot(a[0] - q[0], a[1] - q[1]))
                clear.append((round(q[2] - w[2] - .75, 1), b["river"]))
    if clear:
        say(min(clear)[0] > 2, "Bridges stand clear of the water", str(clear))
    return ok


if __name__ == "__main__":
    main()
