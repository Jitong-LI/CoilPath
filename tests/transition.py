"""Read-only check of the helix-to-level spacing audit. Optional extra vase exports."""
import math
import re
import sys
from bisect import bisect_right
from itertools import accumulate
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def progress(pts):
    s = list(accumulate((math.dist(a[:2], b[:2]) for a, b in zip(pts, pts[1:])), initial=0.0))
    require(s[-1] > 0, "No planar length")
    return [v / s[-1] for v in s], s[-1]


def sample(pts, s, u):
    if u >= 1:
        return pts[-1]
    i = bisect_right(s, u)
    t = (u - s[i-1]) / (s[i] - s[i-1])
    return tuple(a + t * (b - a) for a, b in zip(pts[i-1], pts[i]))


def measure(spiral, level, h, w):
    """Independently partition both polylines at spacing threshold crossings."""
    sp, _ = progress(spiral)
    lp, length = progress(level)
    fractions = sorted(set(sp + lp))
    offsets = [tuple(b-a for a, b in zip(sample(spiral, sp, u), sample(level, lp, u)))
               for u in fractions]
    low = 0.0
    for lo, hi, (x, y, z), p in zip(fractions, fractions[1:], offsets, offsets[1:]):
        dx, dy, dz = p[0]-x, p[1]-y, p[2]-z
        candidates = []
        if dz:
            candidates.extend((sign*h*0.5-z)/dz for sign in (-1, 1))
        a, b, c = dx*dx + dy*dy, 2*(x*dx + y*dy), x*x + y*y - w*w
        d = b*b - 4*a*c
        if a and d >= 0:
            candidates.extend((-b + sign*math.sqrt(d))/(2*a) for sign in (-1, 1))
        cuts = [0] + sorted(t for t in candidates if 0 < t < 1) + [1]
        for start, end in zip(cuts, cuts[1:]):
            mid = (start+end)/2
            if abs(z+mid*dz) < h/2 and math.hypot(x+mid*dx, y+mid*dy) < w:
                low += (end-start) * (hi-lo) * length
    return low, length


def check(path, expect):
    text = path.read_text(encoding="utf-8-sig")
    dims = re.search(r"^; H=(\S+) W=(\S+) slices=(\d+)", text, re.M)
    require(dims and text.strip().endswith("; END | strokes=1") and "; TRAVEL" not in text,
            f"{path.name} requires a complete single stroke")
    h, w, n = float(dims[1]), float(dims[2]), int(dims[3])
    matches = list(re.finditer(r"^; LAYER (\d+)\s+(\w+)\s+PATH (\d+)", text, re.M))
    kinds = [m[2] for m in matches]
    transitions = [i for i in range(1, len(kinds)-1)
                   if kinds[i-1:i+2] == ["SPIRAL", "CLOSED", "OPEN"]]
    if expect is None:
        require(not transitions and "; SEAM_CHECK" not in text, f"{path.name} false transition")
        print(f"{path.name} no level transition")
        return
    require(len(transitions) == 1 and len(matches) == n, f"{path.name} missing transition")
    i = transitions[0]
    layer = int(matches[i][1])
    require(layer == i+1 and (expect == "auto" or layer == expect), f"{path.name} wrong layer")
    blocks = [text[m.start():nxt.start()] for m, nxt in zip(matches[i-1:i+1], matches[i:i+2])]
    coord = re.compile(r"^G1 X(\S+) Y(\S+) Z(\S+) F", re.M)
    start = coord.findall(text[:matches[i-1].start()])[-1]
    spiral = [tuple(map(float, p)) for p in [start] + coord.findall(blocks[0])]
    level = [spiral[-1]] + [tuple(map(float, p)) for p in coord.findall(blocks[1])]
    require(level[0] == level[-1] and len(level) > 3 and all(p[2] == level[0][2] for p in level),
            f"{path.name} invalid level pass")
    require(all(a[2] <= b[2] for a, b in zip(spiral, spiral[1:])) and
            abs(spiral[-1][2]-spiral[0][2]-h) <= 0.0002, f"{path.name} invalid incoming helix")
    low, length = measure(spiral, level, h, w)
    row = re.search(r"^; SEAM_CHECK LAYER=(\d+) LOW_MM=(\S+) LOOP_MM=(\S+)$", blocks[1], re.M)
    require(text.count("; SEAM_CHECK") == 1 and row and int(row[1]) == layer,
            f"{path.name} missing or misplaced seam warning")
    require(0 < low <= length and abs(float(row[2])-low) < 1e-6
            and abs(float(row[3])-length) < 1e-6, f"{path.name} incorrect seam measurement")
    if expect == 30:
        require(len(spiral) == len(level) == 127 and
                all(a[:2] == b[:2] for a, b in zip(spiral, level)),
                "Inclined sample no longer aligns in XY")
        require(sum(abs(a[2]-b[2]) < h/2 for a, b in zip(spiral[1:], level[1:])) == 63,
                "Inclined sample half-pitch count changed")
        require(abs(low - length/2) < 0.001, "Inclined low pitch must cover half the level lap")
    print(f"{path.name} layer {layer}, low pitch {low:.4f} / {length:.4f} mm")


if __name__ == "__main__":
    folder = Path(__file__).resolve().parents[1] / "examples"
    for name, expected in [("Inclined", 30), ("Slot", 20), ("Vase", None), ("Wall", None)]:
        check(folder / f"{name}Motion.gcode.txt", expected)
    for arg in sys.argv[1:]:
        check(Path(arg), "auto")
    print("PASS: helix-to-level spacing audit")
