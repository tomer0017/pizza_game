"""The logo and the app icon."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props import *

FRONT_VIEW = (math.pi / 2, 0, 0)


def smooth_outline(half, steps=10):
    """A closed curve through the right half of a shape, given from top to bottom, and its mirror image."""
    pts = [Vector((x, y)) for x, y in half] + [Vector((-x, y)) for x, y in reversed(half[1:-1])]
    out = []
    n = len(pts)
    for i in range(n):
        a, b, c, d = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        for k in range(steps):
            t = k / steps
            out.append(tuple(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out


def grow(outline, by):
    out = []
    n = len(outline)
    for i, (x, y) in enumerate(outline):
        x0, y0 = outline[i - 1]
        x1, y1 = outline[(i + 1) % n]
        normal = Vector((-(y1 - y0), x1 - x0)).normalized()
        out.append((x + normal.x * by, y + normal.y * by))
    return out


def arc_text(word, size, radius, middle, mat, shade, depth=0.26, gap=0.035, z=0.0):
    """Letters that stand on an arc. The middle of the word is at height `middle`."""
    letters = []
    for ch in word:
        o = text(ch, size, depth, mat, bevel=0.012)
        bpy.context.view_layer.update()
        letters.append((o, o.dimensions.x))
    total = sum(w for _, w in letters) + gap * (len(letters) - 1)
    at = -total / 2
    for o, w in letters:
        s = at + w / 2
        a = s / radius
        place = Vector((math.sin(a) * radius, middle - radius * (1 - math.cos(a)), z))
        o.location, o.rotation_euler = place, (0, 0, -a)
        dark = o.copy()
        dark.data = o.data.copy()
        dark.data.materials.clear()
        dark.data.materials.append(shade)
        dark.data.offset, dark.data.extrude = 0.045, depth * 0.36
        dark.location = place + Vector((0.0, -0.045, -0.12))
        bpy.context.collection.objects.link(dark)
        at += w + gap


def sprig(x, y, side, mat):
    stem = [(x, y - 0.34, 0.12), (x + side * 0.05, y, 0.13), (x + side * 0.16, y + 0.36, 0.12)]
    tube(stem, 0.022, mat)
    for k, t in enumerate((0.05, 0.35, 0.65)):
        p = Vector(stem[0]).lerp(Vector(stem[2]), t)
        for s in (-1, 1):
            ingredients.leaf(mat, 0.27, 0.085, 0.05, p + Vector((side * 0.03, 0, 0.02)), (0.25, 0, s * 0.95 - side * 0.35), 0.02)
    ingredients.leaf(mat, 0.27, 0.085, 0.05, stem[2], (0.25, 0, -side * 0.35), 0.02)


def badge():
    half = [(0, 1.66), (0.72, 1.52), (1.12, 1.16), (1.75, 1.02), (2.42, 0.94), (2.80, 0.55), (2.70, 0.02), (2.82, -0.46), (2.46, -0.92), (1.70, -1.06), (0.85, -1.16), (0, -1.19)]
    outline = smooth_outline(half)
    wood = material("rim", "#c98a45", rough=0.35, coat=0.5, vary=0.6, vary_scale=2, vary_colour="#a5672c")
    cream = material("line", "#ffe9bd", rough=0.4, coat=0.4)
    green = material("panel", "#1d5a38", rough=0.42, coat=0.45, vary=0.4, vary_scale=0.8, vary_colour="#174a2e")
    extrude_outline(grow(outline, 0.17), 0.34, wood, 0.09, location=(0, 0, -0.18))
    extrude_outline(grow(outline, 0.05), 0.30, cream, 0.05, location=(0, 0, -0.10))
    extrude_outline(grow(outline, -0.03), 0.30, green, 0.05, location=(0, 0, -0.07))
    letters = material("letters", "#fff3d6", rough=0.28, coat=0.6, sss=0.1, sss_colour="#ffdca0")
    shade = material("shade", "#7a3d18", rough=0.5)
    arc_text("DOUGH", 1.22, 7.5, 0.46, letters, shade, z=0.24, gap=0.055)
    arc_text("DISTRICT", 1.02, 8.5, -0.47, letters, shade, z=0.24, gap=0.045)
    leaves = material("leaves", "#8cc152", rough=0.4, coat=0.3)
    sprig(-2.30, 0.10, -1, leaves)
    sprig(2.30, 0.10, 1, leaves)
    group(pizza_slice, (0.0, 1.33, 0.16), (math.radians(8), 0, 0), 0.46)
    for i, c in enumerate(("#2f8f4e", "#fff8ea", "#d8372b")):
        o = rounded_box((0.42, 0.40, 0.12), 0.04, material(f"flag{i}", c, rough=0.5, sheen=0.2), ((i - 1) * 0.40, -1.36 - 0.02 * abs(i - 1), 0.05), (0, 0, (1 - i) * 0.05))


def light_front():
    set_world("#fff2e0", 0.7)
    area("key", (-3.2, 4.2, 6.0), (0, 0, 0), 3.0, 620, "#fff4e4")
    area("fill", (4.5, -2.5, 5.0), (0, 0, 0), 4.0, 230, "#ffe6c8")


def main():
    quick = "--quick" in args()
    w = 700 if quick else 1400
    reset(w, 40 if quick else 160, size_y=int(w * 0.585))
    badge()
    light_front()
    camera(90, 6.15, (0, 0.10, 0))
    render("logo/logo.png")

    size = 256 if quick else 1024
    for name, inset in (("icon", 1.0), ("icon-maskable", 0.78)):
        reset(size, 40 if quick else 128)
        green = material("panel", "#1f6a41", rough=0.5, coat=0.4, vary=0.4, vary_scale=0.6, vary_colour="#185634")
        gold_rim = gold(0.25)
        extrude_outline(rounded_outline(4 if name.endswith("maskable") else 2.28, 4 if name.endswith("maskable") else 2.28, 0.02 if name.endswith("maskable") else 0.52, 16), 0.20, green, 0.0 if name.endswith("maskable") else 0.06, location=(0, 0, -0.15))
        if name == "icon":
            tube([(x, y, -0.03) for x, y in rounded_outline(2.06, 2.06, 0.42, 10)], 0.030, gold_rim, cyclic=True)
        group(pizza_slice, (0.0, 0.05, 0.05), (math.radians(6), 0, math.radians(20)), 0.80 * inset)
        light_front()
        gradient_world()
        camera(90, 2.36 if name.endswith("maskable") else 2.52, (0, 0, 0))
        render(f"logo/{name}.png")


if __name__ == "__main__":
    main()
