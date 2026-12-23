"""Check an extracted CoilPath release offline with Python 3.9+ and no Rhino.

Run `python3 tests/check_package.py` from the package directory. This checks
the shipped assets against each other. It does not rerun the Rhino solver.
"""
import csv
import hashlib
import json
import math
import re
import sys
import zlib
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / "examples"
NUMBER = r"-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)"
MOVE = re.compile(r"G1\s+" + r"\s+".join(f"{axis}({NUMBER})" for axis in "XYZF"))


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    return path.read_text(encoding="utf-8-sig")


def check_files():
    # Check UTF-16 as well as ASCII for native model metadata.
    for path in [*ROOT.glob("*.gh"), *EXAMPLES.glob("*.3dm")]:
        data = path.read_bytes()
        if path.suffix == ".gh":
            data = zlib.decompress(data, -15)
        for prefix in ("/Users/", "/private/tmp/", "/home/", "/tmp/", "C:\\Users\\"):
            for codec in ("utf-8", "utf-16le", "utf-16be"):
                require(prefix.encode(codec) not in data, f"Local path metadata in {path.name}")
    result = json.loads(read(ROOT / "tests/results.json"))
    digest = hashlib.sha256((ROOT / "CoilPath.gh").read_bytes()).hexdigest()
    require(digest == result["sha256"], "CoilPath.gh differs from the Rhino test report")
    other = json.loads(read(ROOT / "tests/results.en.json"))
    digest_en = hashlib.sha256((ROOT / "CoilPath.en.gh").read_bytes()).hexdigest()
    require(digest_en == other["sha256"], "English GH differs from the tested file")
    for key in ("cases", "rejected", "blocked", "file_checks"):
        require(result[key] == other[key], f"Language results differ for {key}")
    for name in ("LICENSE", "CITATION.cff", "NOTICE.md"):
        require(read(ROOT / name).strip(), f"Empty {name}")
    for name in ("README.md", "README.en.md", "README.zh-CN.md", "NOTICE.md", *ROOT.glob("docs/*.md")):
        doc = read(ROOT / name)
        require(doc.strip(), f"Empty {name}")
        for link in re.findall(r"\]\(\s*(<[^>]+>|[^\s)]+)", doc):
            url = urlsplit(link.strip("<>"))
            if url.scheme in ("https", "http", "mailto") or not url.path:
                continue
            path = ((ROOT / name).parent / unquote(url.path)).resolve()
            require(ROOT in path.parents or path == ROOT, f"{name} links outside package: {link}")
            require(path.exists(), f"{name} missing linked file: {link}")


class OfflineHTML(HTMLParser):
    """Allow reference links, but require locally embedded runtime assets."""

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ("src", "srcset", "poster") or (key == "href" and tag != "a"):
                require((value or "").startswith(("data:", "#")),
                        f"Preview.html loads a separate {tag} resource: {value}")


def check_viewer(samples):
    page = read(ROOT / "Preview.html")
    parser = OfflineHTML()
    parser.feed(page)
    parser.close()
    require(not re.search(r"@import\b|url\(\s*['\"]?(?:https?:|//)", page, re.I),
            "Preview.html contains an external stylesheet or URL")
    require(not re.search(r"\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|import)\s*\(", page),
            "Review network or module dependency in Preview.html")
    # Match the JSON representation used by tools/build_viewer.py. Newlines
    # have been normalized by read_text, including on Windows checkouts.
    for name, content in samples.items():
        encoded = json.dumps(content).replace("<", r"\u003c")
        require(encoded in page, f"Preview.html is missing the current {name} data")


@dataclass
class Layer:
    number: int
    kind: str
    start: int  # index of the last point before this layer's G1 commands
    arc: int = 0
    rim: int = 0


def header(lines, prefix, keys):
    rows = [line for line in lines if line.startswith(prefix)]
    require(len(rows) == 1, f"Expected one {prefix} header")
    values = dict(re.findall(r"(\w+)=(\S+)", rows[0]))
    result = {key: float(values[key]) for key in keys.split()}
    require(all(map(math.isfinite, result.values())), f"Non-finite {prefix} value")
    return result


def motion(name, text):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    require(lines and lines[0].startswith("; CoilPath ") and "XYZ MOTION ONLY" in lines[0],
            f"{name} missing CoilPath XYZ header")
    require(re.fullmatch(r"; END\s*\|\s*strokes=1", lines[-1]), f"{name} must be one stroke")
    size = header(lines, "; H=", "H W slices")
    header(lines, "; ORIGIN_MM ", "X Y Z")
    flow = header(lines, "; FLOW ", "EFFECTIVE_MM2 MEASURED_MM2 GAIN MAX_ML_MIN FEED_MM_MIN")
    h, w, count = size["H"], size["W"], int(size["slices"])
    require(h > 0 and w > 0 and count == size["slices"] and count > 0, f"{name} invalid dimensions")
    require(flow["EFFECTIVE_MM2"] > 0 and flow["MEASURED_MM2"] >= 0 and
            flow["MAX_ML_MIN"] >= 0 and 0 <= flow["GAIN"] <= 1, f"{name} invalid FLOW values")
    points, layers = [], []
    setup = []
    for n, line in enumerate(lines, start=1):
        where = f"{name} line {n}"
        if line.startswith(";"):
            require(not line.startswith(("; TRAVEL", "; RESUME")), f"{where} unexpected travel")
            if line.startswith("; LAYER "):
                fields = line.split()
                require(points and int(fields[2]) == len(layers) + 1 and
                        fields[3] in ("SPIRAL", "OPEN", "CLOSED"), f"{where} invalid layer")
                layers.append(Layer(int(fields[2]), fields[3], len(points) - 1))
            elif line.startswith("; TURN "):
                turn = header([line], "; TURN ", "R STEPS")
                require(layers and not layers[-1].arc and 0 < turn["R"] < h / 2 and
                        turn["STEPS"].is_integer() and turn["STEPS"] > 0, f"{where} bad turn")
                layers[-1].arc = int(turn["STEPS"])
            elif line.startswith("; RIM "):
                require(layers and not layers[-1].rim and layers[-1].start == len(points) - 1,
                        f"{where} misplaced RIM")
                layers[-1].rim = int(line.split()[2])
            continue
        if not points and line in ("G21", "G90"):
            setup.append(line)
            continue
        match = MOVE.fullmatch(line)
        require(match and setup == ["G21", "G90"], f"{where} unexpected command: {line}")
        values = tuple(map(float, match.groups()))
        p, feed = values[:3], values[3]
        require(all(map(math.isfinite, values)) and feed > 0, f"{where} invalid XYZ or feed")
        if not points:
            require(p == (0, 0, 0), f"{where} local origin must be zero")
        else:
            require(layers and p != points[-1] and p[2] >= points[-1][2], f"{where} invalid motion")
            require(abs(feed - flow["FEED_MM_MIN"]) < 0.00006, f"{where} feed mismatch")
        points.append(p)

    # The final spiral reaches the next slice without a separate layer marker.
    require(layers and len(layers) + (layers[-1].kind == "SPIRAL") == count,
            f"{name} inconsistent slice count")
    for i, layer in enumerate(layers):
        end = layers[i + 1].start if i + 1 < len(layers) else len(points) - 1
        z = (i + (layer.kind == "SPIRAL")) * h
        require(end > layer.start and abs(points[end][2] - z) < 0.0002,
                f"{name} layer {layer.number} incomplete or incorrect final Z")
        if layer.arc:
            require(i > 0 and layer.kind == "OPEN" and layer.arc < layer.rim <= end - layer.start,
                    f"{name} layer {layer.number} invalid arc or ramp length")
    print(f"{name}: {count} slices, {len(points)} XYZ points, one stroke")
    return points, layers, h, w, flow


def distance_xy(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    x, y = p[0] - a[0], p[1] - a[1]
    t = (x * dx + y * dy) / (dx * dx + dy * dy)
    t = min(1, max(0, t))
    return math.hypot(x - t * dx, y - t * dy)


def check_flow(job, table):
    """Recompute the shipped inclined example, which uses an elliptic footprint."""
    points, layers, h, w, flow = job
    area = flow["MEASURED_MM2"] or math.pi * w * h / 4
    require(abs(area - flow["EFFECTIVE_MM2"]) < 0.00006, "Inclined area mismatch")
    gain, feed = flow["GAIN"], flow["FEED_MM_MIN"]
    require(gain > 0, "Inclined example should demonstrate overlap compensation")
    rows = csv.DictReader(table.splitlines())
    turns = segments = 0
    for i, layer in enumerate(layers):
        if not layer.arc:
            continue
        turns += 1
        first = layer.start
        lower = [(a, b) for a, b in zip(points[layers[i-1].start:first], points[layers[i-1].start+1:first+1])
                 if a[2] == b[2] == points[first][2] and a[:2] != b[:2]]
        require(lower, f"No lower contour for layer {layer.number}")
        walked = 0
        # RIM counts all connecting moves. Its first STEPS belong to the arc.
        for step in range(layer.arc + 1, layer.rim + 1):
            a, b = points[first + step - 1], points[first + step]
            ds = math.dist(a, b)
            mid = tuple((x + y) / 2 for x, y in zip(a, b))
            xy = min(distance_xy(mid, u, v) for u, v in lower)
            dz = mid[2] - points[first][2]
            d = min(1, math.hypot(xy / w, dz / h))
            overlap = 2 * (math.acos(d) - d * math.sqrt(1 - d * d)) / math.pi
            per_mm = area * (1 - gain * overlap)
            expected = dict(layer=layer.number, segment=step-layer.arc, x_end_mm=b[0],
                            y_end_mm=b[1], z_end_mm=b[2], ds_mm=ds, s_mid_mm=walked + ds/2,
                            xy_mid_mm=xy, z_gap_mid_mm=dz, overlap_pct=100*overlap, gain=gain,
                            cut_pct=100*gain*overlap, feed_mm_min=feed, base_ml_min=area*feed/1000,
                            target_ml_min=per_mm*feed/1000, target_mm3_per_mm=per_mm,
                            target_mm3=per_mm*ds, profile_id=0, effective_mm2=area,
                            measured_mm2=flow["MEASURED_MM2"])
            row = next(rows, None)
            require(row is not None, f"Missing flow row for layer {layer.number}, step {step}")
            for key, target in expected.items():
                require(abs(float(row[key]) - target) < 1e-6,
                        f"Flow CSV line {rows.line_num} {key}: expected {target}, got {row[key]}")
            segments += 1
            walked += ds
    require(turns == 19 and next(rows, None) is None, f"Expected 19 turns and {segments} CSV rows")
    print(f"Inclined: {turns} arcs, {segments} verified flow segments")


def main():
    check_files()
    samples = {}
    for name in ("Inclined", "Vase", "Wall", "Slot"):
        samples[name] = read(EXAMPLES / f"{name}Motion.gcode.txt")
        job = motion(name, samples[name])
        if name == "Inclined":
            samples["flow"] = read(EXAMPLES / "InclinedMotion.flow.csv")
            check_flow(job, samples["flow"])
    check_viewer(samples)
    print("PASS: release files, Rhino report hash, motion, flow and offline preview")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, IndexError, TypeError, csv.Error) as error:
        sys.exit(f"FAIL: {error}")
