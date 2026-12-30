#!/usr/bin/env python3
"""The picture link previews show for the whole collection: every painting, whole
and at its own proportions, the largest in the middle and smaller ones in rings
around it, with one gap between all of them and around the edge.

build-paintings-zip.sh runs it whenever the paintings change; the same paintings
always give the same image. Needs Pillow.

The layout is a spiral of strips. The largest painting starts the block; each
step adds a row or a column of the next paintings along the side that is too
short for the image's shape, alternating ends, so every side gets its ring. In a
strip the paintings share their height (row) or width (column), so their
proportions hold. Any such layout has width = alpha * height + gamma * gap, so
the gap that makes it fill the image exactly is solved, not searched. The search
tries many layouts and keeps the one whose gap is closest to the one wanted,
whose sizes fall from the middle out, and whose largest painting sits nearest
the middle.
"""

import math
import random
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "hugo/static/icons/all-paintings.jpg"

WIDTH, HEIGHT = 1200, 630  # what link previews expect
GAP = 7
POWER = 1.6  # a painting's size follows its real area to this power
TRIES = 6000
SEED = 2


def load_paintings():
    text = (ROOT / "hugo/data/paintings.yaml").read_text(encoding="utf-8")
    entries = re.findall(r'slug: "([^"]+)"\n\s+year: \d+\n\s+dimensions: "([\d.]+) x ([\d.]+) cm"', text)
    if len(entries) != text.count("- slug:"):
        sys.exit(f"read {len(entries)} paintings but paintings.yaml has {text.count('- slug:')}")
    paintings = []
    for slug, height_cm, width_cm in entries:
        path = ROOT / "images/gundurraga/900p" / f"{slug}.jpg"
        with Image.open(path) as image:
            aspect = image.width / image.height
        paintings.append({"path": path, "aspect": aspect, "area": float(height_cm) * float(width_cm)})
    return sorted(paintings, key=lambda painting: -painting["area"])


# Every node knows its width as a function of its height:
# width = alpha * height + gamma * gap.
def leaf(index, aspect):
    return {"kind": "leaf", "index": index, "alpha": aspect, "gamma": 0.0}


def row(children):
    return {"kind": "row", "children": children,
            "alpha": sum(child["alpha"] for child in children),
            "gamma": sum(child["gamma"] for child in children) + len(children) - 1}


def column(children):
    scale = sum(1 / child["alpha"] for child in children)
    offset = len(children) - 1 - sum(child["gamma"] / child["alpha"] for child in children)
    return {"kind": "column", "children": children, "alpha": 1 / scale, "gamma": -offset / scale}


def next_strip(paintings, first, length, is_column, targets, chance):
    """How many of the next paintings fill a strip of this length, and how thick
    it comes out: a count that brings their sizes close to their targets, picked
    at random among the near best."""
    options = []
    # A column's paintings share its width, a row's its height.
    shapes = [1 / painting["aspect"] if is_column else painting["aspect"] for painting in paintings]
    for count in range(1, len(paintings) - first + 1):
        chosen = range(first, first + count)
        thickness = (length - (count - 1) * GAP) / sum(shapes[index] for index in chosen)
        if thickness <= 0:
            break
        error = sum(abs(math.log(thickness ** 2 * shapes[index] / targets[index])) for index in chosen) / count
        options.append((error, count, thickness))
    options.sort()
    near_best = [option for option in options if option[0] <= options[0][0] + 0.25][:3]
    _, count, thickness = chance.choice(near_best)
    return count, thickness


def spiral(paintings, targets, chance):
    """One layout. Returns its tree and its strips, from the middle out."""
    aspect = paintings[0]["aspect"]
    block = leaf(0, aspect)
    height = math.sqrt(targets[0] / aspect)
    width = height * aspect
    goes_first = {"column": chance.random() < 0.5, "row": chance.random() < 0.5}
    strips = [(0, 1)]
    first = 1
    while first < len(paintings):
        is_column = width / height < WIDTH / HEIGHT
        count, thickness = next_strip(paintings, first, height if is_column else width, is_column, targets, chance)
        leaves = [leaf(index, paintings[index]["aspect"]) for index in range(first, first + count)]
        strip = column(leaves) if is_column else row(leaves)
        kind = strip["kind"] if count > 1 else ("column" if is_column else "row")
        pair = [strip, block] if goes_first[kind] else [block, strip]
        goes_first[kind] = not goes_first[kind]
        if is_column:
            block = row(pair)
            width += thickness + GAP
        else:
            block = column(pair)
            height += thickness + GAP
        strips.append((first, count))
        first += count
    return block, strips


def filling_gap(tree):
    """The gap, also the outer margin, that makes the layout fill the image."""
    return (WIDTH - tree["alpha"] * HEIGHT) / (tree["gamma"] + 2 - 2 * tree["alpha"])


def place(node, x, y, width, height, gap, boxes):
    """Every painting's box, by its place in the list."""
    if node["kind"] == "leaf":
        boxes[node["index"]] = (x, y, width, height)
        return boxes
    for child in node["children"]:
        if node["kind"] == "row":
            child_width = child["alpha"] * height + child["gamma"] * gap
            place(child, x, y, child_width, height, gap, boxes)
            x += child_width + gap
        else:
            child_height = (width - child["gamma"] * gap) / child["alpha"]
            place(child, x, y, width, child_height, gap, boxes)
            y += child_height + gap
    return boxes


def score(boxes, strips, gap):
    """Lower is better."""
    sides = [math.sqrt(boxes[index][2] * boxes[index][3]) for index in range(len(boxes))]
    strip_sides = [sum(sides[first:first + count]) / count for first, count in strips]
    rising = sum(max(0.0, math.log(after / before)) for before, after in zip(strip_sides, strip_sides[1:]))
    x, y, width, height = boxes[0]
    off_center = math.hypot((x + width / 2) / WIDTH - 0.5, (y + height / 2) / HEIGHT - 0.5)
    return 4 * abs(math.log(gap / GAP)) + 3 * rising + 6 * off_center


def best_layout(paintings):
    chance = random.Random(SEED)
    weights = [painting["area"] ** POWER for painting in paintings]
    best = None
    for _ in range(TRIES):
        fill = chance.uniform(0.55, 1.1)  # share of the image the targets add up to
        targets = [weight * fill * WIDTH * HEIGHT / sum(weights) for weight in weights]
        tree, strips = spiral(paintings, targets, chance)
        gap = filling_gap(tree)
        if not GAP * 0.7 < gap < GAP * 1.4:
            continue
        boxes = place(tree, gap, gap, WIDTH - 2 * gap, HEIGHT - 2 * gap, gap, {})
        value = score(boxes, strips, gap)
        if best is None or value < best[0]:
            best = (value, gap, boxes)
    if best is None:
        sys.exit("no layout fills the image with a gap near the one wanted")
    return best


def main():
    paintings = load_paintings()
    print(f"==> Laying out {len(paintings)} paintings for the share image ...", flush=True)
    value, gap, boxes = best_layout(paintings)
    canvas = Image.new("RGB", (WIDTH, HEIGHT), "white")
    for index, (x, y, width, height) in boxes.items():
        left, top, right, bottom = round(x), round(y), round(x + width), round(y + height)
        with Image.open(paintings[index]["path"]) as image:
            canvas.paste(image.convert("RGB").resize((right - left, bottom - top), Image.LANCZOS), (left, top))
    canvas.save(OUTPUT, quality=85, optimize=True, progressive=True)
    smallest = min(min(width, height) for _, _, width, height in boxes.values())
    print(f"    {OUTPUT.relative_to(ROOT)}: {OUTPUT.stat().st_size // 1000} KB, "
          f"gap {gap:.1f} px, smallest side {smallest:.0f} px, score {value:.2f}")


if __name__ == "__main__":
    main()
