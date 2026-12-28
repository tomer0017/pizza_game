"""Coins, dice, the shop, delivery trucks, the pictures on the action cards and everything else that is not food or people."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
import ingredients, pizza

FONT = os.path.join(HERE, "..", "fonts", "TitanOne-Regular.ttf")
GREEN, DEEP, CREAM, RED, GOLD = "#2f7d4f", "#1f5236", "#fff1d6", "#d8372b", "#ffbd2e"


def gold(rough=0.24):
    return material("gold", "#ffc42e", rough=rough, metal=0.82, coat=0.6, spec=0.8)


def group(build, location=(0, 0, 0), rotation=(0, 0, 0), scale=1.0):
    """Everything `build` makes, held by one handle."""
    before = set(bpy.data.objects)
    build()
    return parent([o for o in bpy.data.objects if o not in before], "group", location, rotation, scale)


def text(body, size, depth, mat, location=(0, 0, 0), rotation=(0, 0, 0), bevel=0.006, spacing=1.0):
    curve = bpy.data.curves.new("text", "FONT")
    curve.body, curve.size = body, size
    curve.font = bpy.data.fonts.load(FONT, check_existing=True)
    curve.align_x, curve.align_y = "CENTER", "CENTER"
    curve.extrude, curve.bevel_depth, curve.bevel_resolution = depth / 2, bevel, 4
    curve.space_character = spacing
    obj = bpy.data.objects.new("text", curve)
    bpy.context.collection.objects.link(obj)
    obj.location, obj.rotation_euler = location, rotation
    curve.materials.append(mat)
    return obj


def rounded_outline(w, h, r, steps=8):
    pts = []
    for cx, cy, start in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(steps + 1):
            a = math.radians(start + 90 * i / steps)
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def image_plane(path, w, h, location=(0, 0, 0), parent_to=None):
    """A picture with transparency, for cards that show a character."""
    bpy.ops.mesh.primitive_plane_add(size=1)
    obj = bpy.context.object
    obj.scale = (w, h, 1)
    obj.location = location
    mat = bpy.data.materials.new("picture")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path, check_existing=True)
    bsdf = nodes["Principled BSDF"]
    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Emission Strength"].default_value = 0.35
    bsdf.inputs["Roughness"].default_value = 0.8
    give(obj, mat)
    if parent_to:
        obj.parent = parent_to
    return obj


# ------------------------------------------------------------ small things

def slice_outline(r=1.0, half=24):
    return [(0, -r * 0.62)] + [(math.sin(math.radians(a)) * r, math.cos(math.radians(a)) * r - r * 0.62) for a in range(half, -half - 1, -4)]


def pizza_slice(flat=False):
    crust = material("crust", "#e09a4a", rough=0.5, sss=0.2, vary=0.6, vary_scale=5, vary_colour="#b8682a")
    cheese = material("cheese", "#ffcf52", rough=0.3, coat=0.4, sss=0.3, sss_colour="#ffb02e")
    sauce = material("sauce", "#d5301a", rough=0.3, coat=0.4)
    extrude_outline(slice_outline(1.30, 25), 0.16, sauce, 0.05, location=(0, 0, 0.10))
    extrude_outline(slice_outline(1.20, 23), 0.14, cheese, 0.06, location=(0, 0.02, 0.18))
    a = [math.radians(-27 + 54 * i / 8) for i in range(9)]
    tube([(math.sin(t) * 1.34, math.cos(t) * 1.34 - 0.80, 0.17) for t in a], 0.19, crust, radii=[0.86, 1, 1.05, 1, 1.05, 1, 1.04, 1, 0.86])
    # A drip of cheese on each side.
    for x, y, l in ((-0.24, -0.15, 0.16), (0.18, -0.36, 0.13)):
        ball((x, y, 0.06), (0.09, 0.09, l), cheese, 24)
    olive = material("olive", "#231d2c", rough=0.15, coat=1)
    for x, y in ((-0.22, 0.22), (0.10, -0.12)):
        ring = tube([(x + math.cos(TAU * i / 16) * 0.10, y + math.sin(TAU * i / 16) * 0.10, 0.28) for i in range(16)], 0.045, olive, cyclic=True)
    pepper = material("tomato", "#e8412c", rough=0.2, coat=0.8)
    for x, y, s in ((0.20, 0.26, 0.15), (-0.02, -0.42, 0.10)):
        ball((x, y, 0.27), (s, s, 0.05), pepper, 32)
    leafm = material("basil", "#3f9440", rough=0.4, coat=0.3)
    ingredients.leaf(leafm, 0.42, 0.15, 0.06, (-0.05, 0.02, 0.28), (0, 0, math.radians(-150)), 0.02)


def coin(tilt=True):
    g = gold()
    disc = lathe([(0, 0.05), (0.74, 0.05), (0.78, 0.11), (0.94, 0.12), (1.0, 0.07), (1.0, -0.07), (0.94, -0.12), (0, -0.12)], g, 96)
    face = material("face", "#ff9d1c", rough=0.28, metal=0.7, coat=0.6)
    s = extrude_outline(slice_outline(0.86, 24), 0.12, face, 0.03, location=(0, -0.02, 0.08))
    for x, y in ((-0.13, 0.17), (0.12, 0.05), (-0.01, -0.20)):
        ball((x, y, 0.15), (0.085, 0.085, 0.03), g, 24)
    return disc


def star(face=False):
    pts = []
    for i in range(10):
        r = 1.0 if i % 2 == 0 else 0.56
        a = math.radians(90 + 36 * i)
        pts.append((math.cos(a) * r, math.sin(a) * r))
    extrude_outline(pts, 0.42, gold(0.2), 0.17, segments=8)
    if face:
        dark = material("dark", "#4a2410", rough=0.2, coat=1)
        for x in (-0.24, 0.24):
            ball((x, 0.10, 0.24), (0.085, 0.12, 0.05), dark, 24)
            ball((x - 0.03, 0.145, 0.285), (0.028, 0.034, 0.02), material("g", "#ffffff", emit=1.2), 12)
            ball((x * 1.75, -0.08, 0.225), (0.10, 0.07, 0.02), material("cheek", "#ff7a4a", rough=0.6), 20)
        tube([(-0.17, -0.09, 0.25), (-0.09, -0.19, 0.255), (0, -0.22, 0.258), (0.09, -0.19, 0.255), (0.17, -0.09, 0.25)], 0.035, dark, radii=[0.6, 1, 1.1, 1, 0.6])


PIPS = {1: [(0, 0)], 2: [(-1, 1), (1, -1)], 3: [(-1, 1), (0, 0), (1, -1)], 4: [(-1, 1), (1, 1), (-1, -1), (1, -1)],
        5: [(-1, 1), (1, 1), (0, 0), (-1, -1), (1, -1)], 6: [(-1, 1), (1, 1), (-1, 0), (1, 0), (-1, -1), (1, -1)]}


def die():
    """A die with 1 on top, 2 in front, 3 on the right; opposite faces add up to seven."""
    body = material("ivory", "#fffaf0", rough=0.16, coat=0.9, sss=0.25, sss_colour="#ffe0b8", sss_radius=0.2)
    ink = material("ink", "#7a1f1a", rough=0.3, coat=0.5)
    g = parent([], "die")
    box = rounded_box((2, 2, 2), 0.34, body, segments=10)
    box.parent = g
    faces = {1: Euler((0, 0, 0)), 6: Euler((math.pi, 0, 0)), 2: Euler((math.pi / 2, 0, 0)), 5: Euler((-math.pi / 2, 0, 0)), 3: Euler((0, math.pi / 2, 0)), 4: Euler((0, -math.pi / 2, 0))}
    for value, turn in faces.items():
        m = turn.to_matrix()
        for x, y in PIPS[value]:
            size = 0.29 if value == 1 else 0.215
            p = ball(m @ Vector((x * 0.50, y * 0.50, 0.985)), (size, size, 0.045), ink, 32)
            p.rotation_euler = turn
            p.parent = g
    return g


TOP = {1: (0, 0, 0), 6: (math.pi, 0, 0), 2: (-math.pi / 2, 0, 0), 5: (math.pi / 2, 0, 0), 3: (0, -math.pi / 2, 0), 4: (0, math.pi / 2, 0)}


def number_token(n, colour=CREAM, ink=DEEP):
    lathe([(0, 0.10), (0.80, 0.10), (0.86, 0.15), (0.97, 0.13), (1.0, 0.05), (1.0, -0.05), (0.95, -0.10), (0, -0.10)], material("token", colour, rough=0.4, coat=0.4), 72)
    tube([(math.cos(TAU * i / 40) * 0.87, math.sin(TAU * i / 40) * 0.87, 0.145) for i in range(40)], 0.045, material("ring", RED if n in (6, 8) else GREEN, rough=0.35, coat=0.5), cyclic=True)
    text(str(n), 1.25 if n < 10 else 0.98, 0.08, material("ink", RED if n in (6, 8) else ink, rough=0.35, coat=0.4), (0, -0.02, 0.13))


def swap_arrows(r=1.05, thick=0.12, colour=GREEN):
    mat = material("arrow", colour, rough=0.3, coat=0.6)
    for turn in (0, math.pi):
        pts = [(math.cos(turn + math.radians(a)) * r, math.sin(turn + math.radians(a)) * r * 0.86, 0) for a in range(22, 141, 10)]
        tube(pts, thick, mat)
        end = Vector(pts[-1])
        way = (Vector(pts[-1]) - Vector(pts[-2])).normalized()
        side = Vector((-way.y, way.x, 0))
        tri = [end + way * thick * 3.3, end + side * thick * 2.5 - way * 0.05, end - side * thick * 2.5 - way * 0.05]
        extrude_outline([(p.x, p.y) for p in tri], thick * 2, mat, thick * 0.5)


def crate(front_only=False):
    wood = material("wood", "#d79a57", rough=0.6, vary=0.7, vary_scale=3.5, vary_colour="#b87638", bump=0.12, bump_scale=14)
    dark = material("inside", "#7a4a24", rough=0.8)
    front = []
    w, d, h = 2.3, 1.5, 0.30
    for z in (0.20, 0.56, 0.92):
        front.append(rounded_box((w, 0.12, h), 0.035, wood, (0, -d / 2, z)))
        rounded_box((w, 0.12, h), 0.035, wood, (0, d / 2, z))
        for s in (-1, 1):
            rounded_box((0.12, d, h), 0.035, wood, (s * w / 2, 0, z))
    for sx in (-1, 1):
        front.append(rounded_box((0.20, 0.10, 1.12), 0.035, wood, (sx * (w / 2 - 0.10), -d / 2 - 0.09, 0.56)))
    rounded_box((w, d, 0.08), 0.02, dark, (0, 0, 0.05))
    badge = lathe([(0, 0.05), (0.27, 0.05), (0.30, 0.0), (0, 0.0)], material("badge", GREEN, rough=0.4, coat=0.4), 48, rotation=(math.pi / 2, 0, 0), location=(0, -d / 2 - 0.07, 0.56))
    front.append(badge)
    return front


def awning(width, depth, z, y, stripes=7, a=RED, b=CREAM, drop=0.42):
    """Striped cloth over a shop front."""
    one, two = material("stripe a", a, rough=0.6, sheen=0.2), material("stripe b", b, rough=0.6, sheen=0.2)
    step = width / stripes
    for i in range(stripes):
        mat = one if i % 2 == 0 else two
        x0, x1 = -width / 2 + i * step, -width / 2 + (i + 1) * step
        rows = 10
        verts, faces = [], []
        for j in range(rows + 1):
            t = j / rows
            yy = y - depth * t
            zz = z - drop * t ** 1.5
            for k in range(7):
                u = k / 6
                verts.append((x0 + (x1 - x0) * u, yy, zz + 0.05 * math.sin(math.pi * u)))
        for k in range(7):
            u = k / 6
            verts.append((x0 + (x1 - x0) * u, y - depth - 0.02, z - drop - 0.10 - 0.16 * math.sin(math.pi * u)))
        for j in range(rows + 1):
            for k in range(6):
                q = j * 7 + k
                faces.append((q, q + 1, q + 8, q + 7))
        mesh = bpy.data.meshes.new("awning")
        mesh.from_pydata(verts, [], faces)
        obj = bpy.data.objects.new("awning", mesh)
        bpy.context.collection.objects.link(obj)
        obj.modifiers.new("s", "SOLIDIFY").thickness = 0.05
        smooth(obj)
        give(obj, mat)


def stall(shut=False):
    wood = material("wood", "#c98a4b", rough=0.55, vary=0.6, vary_scale=3, vary_colour="#a7672f")
    green = material("green", GREEN, rough=0.45, coat=0.3)
    wall = material("wall", "#ffe9c4", rough=0.7)
    rounded_box((2.5, 0.12, 1.9), 0.04, wall, (0, 0.55, 1.0))
    for s in (-1, 1):
        rounded_box((0.16, 0.16, 2.1), 0.05, green, (s * 1.22, -0.30, 1.05))
        rounded_box((0.16, 0.16, 2.1), 0.05, green, (s * 1.22, 0.50, 1.05))
    rounded_box((2.66, 1.0, 0.16), 0.06, wood, (0, -0.02, 0.92))
    rounded_box((2.50, 0.14, 0.86), 0.04, green, (0, -0.42, 0.45))
    for x in (-0.62, 0.62):
        rounded_box((1.02, 0.06, 0.58), 0.03, material("panel", "#3f9963", rough=0.45, coat=0.3), (x, -0.50, 0.46))
    awning(2.9, 1.0, 2.52, 0.42)
    rounded_box((2.9, 0.16, 0.16), 0.05, wood, (0, 0.46, 2.52))
    if shut:
        steel = material("steel", "#b9c1c7", rough=0.35, metal=0.5, coat=0.3)
        for i in range(8):
            rounded_box((2.28, 0.10, 0.135), 0.045, steel, (0, -0.36, 1.06 + i * 0.14))
        lock = material("lock", GOLD, rough=0.25, metal=0.5, coat=0.6)
        rounded_box((0.62, 0.24, 0.50), 0.10, lock, (0, -0.72, 1.08))
        tube([(-0.18, -0.72, 1.28), (-0.18, -0.72, 1.52), (-0.10, -0.72, 1.66), (0.10, -0.72, 1.66), (0.18, -0.72, 1.52), (0.18, -0.72, 1.28)], 0.062, steel)
        ball((0, -0.85, 1.12), (0.075, 0.03, 0.075), material("hole", "#4a2a10", rough=0.6), 20)
        rounded_box((0.06, 0.05, 0.16), 0.015, material("hole", "#4a2a10", rough=0.6), (0, -0.845, 1.03))
    else:
        reds = material("tomato", "#e2331f", rough=0.18, coat=0.9)
        greens = material("basil", "#4c9a3a", rough=0.45)
        yellow = material("cheese", "#ffc93d", rough=0.35, coat=0.3)
        rng = random.Random(4)
        for i in range(9):
            ball((-0.78 + (i % 4) * 0.19 + rng.uniform(-0.02, 0.02), -0.30 + (i // 4) * 0.20, 1.10 + (0.12 if i > 7 else 0)), 0.125, reds, 24)
        for i in range(16):
            ingredients.leaf(greens, 0.30, 0.11, 0.05, (0.02 + rng.uniform(-0.16, 0.16), -0.20 + rng.uniform(-0.1, 0.1), 1.04), (math.radians(rng.uniform(20, 75)), 0, rng.uniform(0, TAU)), 0.012)
        lathe([(0, 0.28), (0.28, 0.28), (0.34, 0.22), (0.34, 0.03), (0.28, 0), (0, 0)], yellow, 40, location=(0.74, -0.16, 1.01))


def truck():
    """A little three-wheeled van. Returns the parts in front of the load."""
    green = material("paint", "#35905a", rough=0.22, coat=0.9)
    cream = material("cream", CREAM, rough=0.3, coat=0.6)
    glass = material("glass", "#bfe6ee", rough=0.05, coat=1.0, spec=0.9)
    rubber, chrome = material("rubber", "#2a2422", rough=0.75), material("chrome", "#d8dde0", rough=0.2, metal=0.7)
    wood = material("wood", "#d79a57", rough=0.6, vary=0.6, vary_scale=3, vary_colour="#b87638")

    def wheel(x, y, r=0.36):
        o = lathe([(0, 0.13), (0.55 * r, 0.13), (0.7 * r, 0.15), (r, 0.10), (r, -0.10), (0.7 * r, -0.15), (0, -0.13)], rubber, 48, location=(x, y, r), rotation=(math.pi / 2, 0, 0))
        lathe([(0, 0.20), (0.36 * r, 0.19), (0.56 * r, 0.14), (0.56 * r, 0.0), (0, 0.0)], chrome, 40, location=(x, y, r), rotation=(math.pi / 2, 0, 0))
        lathe([(0, 0.20), (0.36 * r, 0.19), (0.56 * r, 0.14), (0.56 * r, 0.0), (0, 0.0)], chrome, 40, location=(x, y, r), rotation=(-math.pi / 2, 0, 0))
    wheel(-0.75, -0.62)
    wheel(-0.75, 0.62)
    wheel(1.32, 0.0, 0.32)
    # Cab
    cab = rounded_box((1.05, 1.30, 1.42), 0.26, green, (1.02, 0, 1.12), segments=8)
    for v in cab.data.vertices:
        if v.co.z > 0.1:
            v.co.x -= (v.co.z - 0.1) * 0.22 if v.co.x > 0 else 0
    rounded_box((1.06, 1.33, 0.16), 0.07, cream, (1.02, 0, 0.92))
    ws = rounded_box((0.06, 1.0, 0.48), 0.028, glass, (1.475, 0, 1.44), (0, math.radians(-12), 0))
    rounded_box((0.52, 0.05, 0.46), 0.024, glass, (0.96, -0.652, 1.44))
    ball((1.56, 0, 0.84), (0.10, 0.17, 0.17), chrome, 32)
    ball((1.60, 0, 0.84), (0.09, 0.13, 0.13), material("lamp", "#fff3b0", rough=0.1, coat=1, emit=0.5), 32)
    tube([(1.50, -0.55, 0.52), (1.62, -0.35, 0.52), (1.65, 0, 0.52), (1.62, 0.35, 0.52), (1.50, 0.55, 0.52)], 0.055, chrome)
    # Bed
    rounded_box((1.95, 1.34, 0.12), 0.04, green, (-0.55, 0, 0.62))
    back = [rounded_box((1.95, 0.09, 0.22), 0.03, wood, (-0.55, 0.64, z)) for z in (0.82, 1.06)]
    front = [rounded_box((1.95, 0.09, 0.22), 0.03, wood, (-0.55, -0.64, z)) for z in (0.82, 1.06)]
    for z in (0.82, 1.06):
        rounded_box((0.09, 1.30, 0.22), 0.03, wood, (-1.50, 0, z))
        rounded_box((0.09, 1.30, 0.22), 0.03, wood, (0.40, 0, z))
    for x in (-1.36, -0.55, 0.26):
        front.append(rounded_box((0.12, 0.08, 0.56), 0.025, green, (x, -0.70, 0.94)))
    return front


def raccoon(item=None, paws=True, look=0.0):
    """The cheeky thief of the district."""
    grey = material("fur", "#8f8a92", rough=0.85, sheen=0.5, vary=0.5, vary_scale=6, vary_colour="#aaa4ab")
    dark = material("mask", "#3a3440", rough=0.8, sheen=0.4)
    light = material("light", "#f6eee4", rough=0.85, sheen=0.4)
    black = material("nose", "#17131a", rough=0.15, coat=1)
    pink = material("ear", "#e8a0a0", rough=0.7)
    head = ball((0, 0, 0), (1.0, 0.86, 0.84), grey, 72)
    for v in head.data.vertices:
        cheek = math.exp(-((v.co.z + 0.25) / 0.35) ** 2)
        v.co.x *= 1 + 0.14 * cheek
        v.co.z += 0.05 * abs(v.co.x) ** 2 * (1 if v.co.z < 0 else 0)
    ball((0, -0.52, -0.30), (0.42, 0.46, 0.31), light, 48)
    ball((0, -0.965, -0.20), (0.125, 0.09, 0.09), black, 32)
    for s in (-1, 1):
        patch = ball((s * 0.40, -0.50, 0.03), (0.40, 0.36, 0.27), dark, 48, (0, s * math.radians(24), s * math.radians(28)))
        ball((s * 0.36, -0.52, 0.32), (0.33, 0.30, 0.10), light, 40, (0, s * math.radians(20), s * math.radians(24)))
        white = material("white", "#fffdf8", rough=0.1, coat=0.8)
        ball((s * 0.33, -0.755, 0.06), (0.165, 0.10, 0.185), white, 40, (0, 0, s * 0.35))
        ball((s * 0.31 + look, -0.842, 0.055), (0.092, 0.05, 0.115), black, 32, (0, 0, s * 0.3))
        ball((s * 0.31 + look - 0.035, -0.892, 0.105), (0.03, 0.015, 0.035), material("g", "#ffffff", emit=1.5), 16)
        ear = ball((s * 0.68, 0.0, 0.66), (0.25, 0.14, 0.29), dark, 40, (0, s * 0.45, 0))
        ball((s * 0.68, -0.08, 0.65), (0.165, 0.09, 0.20), pink, 32, (0, s * 0.45, 0))
        ball((s * 0.80, -0.22, -0.28), (0.30, 0.36, 0.24), light, 32, (0, s * 0.3, s * 0.5))
        for k in (-1, 0, 1):
            tube([(s * 0.22, -0.90, -0.28 + k * 0.05), (s * 0.55, -0.98, -0.25 + k * 0.10), (s * 0.85, -0.92, -0.22 + k * 0.17)], 0.010, dark, radii=[1, 0.8, 0.2])
    tube([(-0.20, -0.86, -0.40), (-0.08, -0.93, -0.47), (0.05, -0.94, -0.46), (0.22, -0.86, -0.34)], 0.030, black, radii=[0.4, 1, 1, 0.5])
    # A thief needs a hat.
    cloth = material("beanie", DEEP, rough=0.85, sheen=0.4)
    hat = lathe([(0.86, 0.40), (0.88, 0.52), (0.80, 0.78), (0.58, 1.02), (0.28, 1.12), (0, 1.14)], cloth, 64)
    hat.scale = (0.92, 0.84, 0.80)
    rim = tube([(math.cos(TAU * i / 32) * 0.82, math.sin(TAU * i / 32) * 0.74, 0.36 + 0.03 * math.sin(TAU * i / 32)) for i in range(32)], 0.105, material("rim", "#2c6b47", rough=0.85, sheen=0.4), cyclic=True)
    if paws:
        for s in (-1, 1):
            ball((s * 0.62, -0.80, -0.90), (0.21, 0.19, 0.17), dark, 32)
            for k in (-1, 0, 1):
                ball((s * 0.62 + k * 0.12, -0.96, -0.92), (0.065, 0.09, 0.09), dark, 20)


def bag():
    cloth = material("bag", "#c9935a", rough=0.85, vary=0.5, vary_scale=5, vary_colour="#b07a42", bump=0.2, bump_scale=40)
    o = lathe([(0, 0), (0.72, 0.02), (0.98, 0.25), (1.05, 0.62), (0.92, 1.02), (0.62, 1.30), (0.56, 1.42), (0.70, 1.62), (0.86, 1.72), (0.80, 1.70), (0.52, 1.48), (0, 1.40)], cloth, 72)
    wobble(o, 0.05, 2.2, 2)
    tube([(math.cos(TAU * i / 24) * 0.60, math.sin(TAU * i / 24) * 0.60, 1.37) for i in range(24)], 0.06, material("rope", RED, rough=0.6), cyclic=True)


def playing_card(front=None, colour=CREAM, picture=None, w=1.5, h=2.1):
    extrude_outline(rounded_outline(w, h, 0.18), 0.07, material("card", colour, rough=0.45, coat=0.2), 0.025)
    if front:
        front(w, h)
    if picture:
        extrude_outline(rounded_outline(w * 0.84, h * 0.78, 0.13), 0.03, material("field", "#bfe0d0", rough=0.6), 0.008, location=(0, -h * 0.02, 0.035))
        image_plane(picture, w * 0.92, w * 0.92, (0, -h * 0.02 - (h * 0.78 - w * 0.92) / 2 + 0.0, 0.062))


def back_face(w, h):
    """The back of every action card."""
    extrude_outline(rounded_outline(w * 0.90, h * 0.93, 0.14), 0.03, material("green", "#22633f", rough=0.4, coat=0.4), 0.010, location=(0, 0, 0.035))
    g = gold(0.3)
    tube([(x, y, 0.055) for x, y in rounded_outline(w * 0.80, h * 0.85, 0.12, 6)], 0.012, g, cyclic=True)
    lines = material("lines", "#2f7a50", rough=0.45, coat=0.3)
    for i in range(-7, 8):
        for s in (-1, 1):
            pts = []
            for t in (-1, 1):
                pts.append((i * 0.20 + s * t * h * 0.5, t * h * 0.5))
            (x0, y0), (x1, y1) = pts
            k = [max(-w * 0.37, min(w * 0.37, x)) for x in (x0, x1)]
            if abs(x1 - x0) < 1e-6 or k[0] == k[1]:
                continue
            yy = [y0 + (y1 - y0) * (x - x0) / (x1 - x0) for x in k]
            if max(abs(yy[0]), abs(yy[1])) > h * 0.40:
                clipped = []
                for y in yy:
                    y2 = max(-h * 0.395, min(h * 0.395, y))
                    clipped.append((x0 + (x1 - x0) * (y2 - y0) / (y1 - y0), y2))
                if any(abs(c[0]) > w * 0.375 for c in clipped):
                    continue
                k, yy = [c[0] for c in clipped], [c[1] for c in clipped]
            tube([(k[0], yy[0], 0.050), (k[1], yy[1], 0.050)], 0.008, lines)
    lathe([(0, 0.05), (0.40, 0.05), (0.44, 0.02), (0.44, 0), (0, 0)], material("disc", DEEP, rough=0.4, coat=0.4), 64, location=(0, 0, 0.045))
    tube([(math.cos(TAU * i / 40) * 0.42, math.sin(TAU * i / 40) * 0.42, 0.085) for i in range(40)], 0.022, g, cyclic=True)
    s = group(lambda: pizza_slice(), (0, 0.03, 0.08), scale=0.33)


def stink(x, z, colour="#8fae3a", s=1.0):
    mat = material("stink", colour, rough=0.6, emit=0.15)
    pts = [(x + math.sin(i * 1.35) * 0.13 * s, -0.2, z + i * 0.13 * s) for i in range(8)]
    tube(pts, 0.05 * s, mat, radii=[0.3, 0.8, 1, 1, 1, 0.9, 0.7, 0.1])


def trophy():
    g = gold(0.18)
    lathe([(0, 1.02), (0.60, 1.04), (0.72, 1.62), (0.86, 1.66), (0.90, 1.60), (0.84, 1.10), (0.62, 0.66), (0.28, 0.44), (0.15, 0.34), (0.15, 0.10), (0.36, 0.02), (0.46, -0.10), (0, -0.10)], g, 96)
    for s in (-1, 1):
        tube([(s * 0.80, 0, 1.45), (s * 1.12, 0, 1.46), (s * 1.24, 0, 1.18), (s * 1.02, 0, 0.88), (s * 0.68, 0, 0.78)], 0.075, g)
    lathe([(0, 0.0), (0.62, 0.0), (0.66, -0.06), (0.66, -0.34), (0.70, -0.40), (0, -0.40)], material("base", "#7a3a1c", rough=0.35, coat=0.6), 72, location=(0, 0, -0.06))
    group(lambda: pizza_slice(), (0.0, -0.80, 1.14), (math.radians(84), 0, 0), 0.44)


# ------------------------------------------------------------ decoration

def bowl(colour, r=1.0, inner=None):
    lathe([(0.35 * r, 0), (0.42 * r, 0.02), (0.78 * r, 0.22), (0.98 * r, 0.50), (1.0 * r, 0.56), (0.94 * r, 0.56), (0.74 * r, 0.28), (0.36 * r, 0.12), (0, 0.10)], material("bowl", colour, rough=0.35, coat=0.6, vary=0.4, vary_scale=4), 96)


def oil_bottle():
    glass = material("glass", "#d8c23a", rough=0.05, coat=1, alpha=1, sss=0.35, sss_colour="#ffd83a", vary=0.4, vary_colour="#b99a1c")
    clear = material("clear", "#e6efe0", rough=0.04, coat=1, spec=0.9)
    lathe([(0, 0), (0.46, 0.0), (0.54, 0.06), (0.54, 0.95), (0.40, 1.22), (0.20, 1.40)], glass, 72)
    lathe([(0.20, 1.40), (0.16, 1.52), (0.16, 1.92), (0.21, 1.96), (0.21, 2.04), (0.10, 2.05)], clear, 48)
    lathe([(0, 2.30), (0.13, 2.29), (0.15, 2.20), (0.13, 1.98), (0, 1.98)], material("cork", "#c79255", rough=0.8, bump=0.3), 32)
    lathe([(0.548, 0.28), (0.552, 0.30), (0.552, 0.78), (0.548, 0.80)], material("label", CREAM, rough=0.7), 72)
    leafm = material("leaf", "#5c8f3a", rough=0.5)
    for a in (-0.5, 0.45):
        ingredients.leaf(leafm, 0.34, 0.07, 0.0, (0.02, -0.565, 0.44), (math.pi / 2, a, 0), 0.01)


def basil_plant(pot=True, seed=3, spread=1.0):
    rng = random.Random(seed)
    if pot:
        lathe([(0, 0.02), (0.46, 0.0), (0.62, 0.72), (0.70, 0.74), (0.71, 0.92), (0.62, 0.92), (0.58, 0.80), (0, 0.78)], material("pot", "#c8643a", rough=0.7, vary=0.5, vary_colour="#dd8455"), 64)
    mats = [material(f"basil{k}", c, rough=0.42, coat=0.25, sss=0.15, sss_colour="#9ddc5a") for k, c in enumerate(("#4f9e3c", "#3c8a34", "#6bb34a"))]
    base = 0.72 if pot else 0.0
    # Broad leaves lie on a dome like scales: each one points outwards and a little down, so its face is seen.
    for ring_, (count, polar, r, size, rise) in enumerate(((11, 74, 0.62, 0.62, -34), (10, 54, 0.56, 0.60, -14), (8, 34, 0.46, 0.55, 8), (5, 14, 0.30, 0.46, 28), (2, 4, 0.10, 0.34, 55))):
        for i in range(count):
            a = TAU * (i + 0.5 * (ring_ % 2)) / count + rng.uniform(-0.10, 0.10)
            t = math.radians(polar)
            at = (math.cos(a) * math.sin(t) * r * spread, math.sin(a) * math.sin(t) * r * spread, base + math.cos(t) * r * 1.35 + 0.06)
            long = size * rng.uniform(0.88, 1.12)
            ingredients.leaf(mats[(i + ring_) % 3], long, long * 0.36, 0.20, at, (math.radians(rise + rng.uniform(-7, 7)), 0, a - math.pi / 2), 0.012)


def tomatoes():
    bowl("#a9683a", 1.15)
    red = material("tomato", "#e0301c", rough=0.14, coat=1.0, sss=0.2, sss_colour="#ff3a1a")
    stem = material("stem", "#4c8a34", rough=0.6)
    for x, y, z, r in ((-0.46, 0.10, 0.62, 0.44), (0.44, 0.16, 0.60, 0.46), (0.02, -0.40, 0.66, 0.45), (0.06, 0.22, 0.98, 0.42)):
        o = ball((x, y, z), (r, r, r * 0.86), red, 48, (random.random() * 0.3, 0.1, 0))
        for k in range(5):
            a = TAU * k / 5
            tube([(x, y, z + r * 0.82), (x + math.cos(a) * r * 0.25, y + math.sin(a) * r * 0.25, z + r * 0.90), (x + math.cos(a) * r * 0.55, y + math.sin(a) * r * 0.55, z + r * 0.72)], 0.03, stem, radii=[1.2, 1, 0.2])
        tube([(x, y, z + r * 0.80), (x + 0.02, y, z + r * 1.0), (x + 0.06, y, z + r * 1.12)], 0.035, stem)


def flour():
    bowl("#b9754a", 1.1)
    o = lathe([(0, 0.98), (0.30, 0.90), (0.62, 0.66), (0.92, 0.46), (0.94, 0.40)], material("flour", "#fffaf2", rough=0.95, sss=0.2, sss_colour="#fff0dd", bump=0.3, bump_scale=12), 72)
    wobble(o, 0.07, 2.2, 5)


def cheese_wedge():
    cheese = material("parm", "#ffd77a", rough=0.45, sss=0.35, sss_colour="#ffb648", vary=0.4, vary_scale=5, vary_colour="#ffe6a6", bump=0.22, bump_scale=9)
    rind = material("rind", "#d79a3c", rough=0.6)
    pts = [(0, -0.9), (1.25, 0.45), (0.9, 0.80), (0.42, 1.0), (-0.1, 1.0)]
    extrude_outline(pts, 0.86, cheese, 0.05, location=(-0.35, 0, 0.43))
    tube([(0.98, 0.52, 0.43), (0.62, 0.86, 0.43), (0.08, 1.05, 0.43), (-0.42, 1.04, 0.43)], 0.10, rind)
    rng = random.Random(2)
    for i in range(6):
        o = rounded_box((rng.uniform(0.18, 0.34), rng.uniform(0.16, 0.28), rng.uniform(0.14, 0.22)), 0.04, cheese, (rng.uniform(-1.2, -0.45), rng.uniform(-0.75, 0.1), 0.10), (0, 0, rng.random() * 3), 3)
        wobble(o, 0.06, 3, i)


def cloth_corner():
    """A checkered cloth, drawn over the corner of a table."""
    n = 90
    mats = [material("red", "#cf2f28", rough=0.8, sheen=0.3), material("white", "#fff7ec", rough=0.8, sheen=0.3), material("pink", "#ea9a90", rough=0.8, sheen=0.3)]
    verts, faces, slot = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = i / n * 4 - 2, j / n * 4 - 2
            z = 0.05 * math.sin(x * 2.2 + y * 0.8) + 0.04 * math.sin(y * 2.7 - x) + 0.03 * noise.noise(Vector((x * 1.4, y * 1.4, 0)))
            verts.append((x, y, z))
    for j in range(n):
        for i in range(n):
            faces.append((j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i))
            a, b = (i // 6) % 2, (j // 6) % 2
            slot.append(0 if a and b else 1 if not a and not b else 2)
    mesh = bpy.data.meshes.new("cloth")
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("cloth", mesh)
    bpy.context.collection.objects.link(obj)
    for m in mats:
        obj.data.materials.append(m)
    for p, s in zip(obj.data.polygons, slot):
        p.material_index = s
        p.use_smooth = True


# ------------------------------------------------------------ pictures

def holdout_all_but(keep):
    names = {o.name for o in keep}
    for o in bpy.data.objects:
        if o.type in ("MESH", "CURVE", "FONT") and o.name not in names:
            o.visible_camera = False


def portrait_file(name):
    return os.path.join(OUT, "people", f"{name}.png")


def scene_gain():
    crate()
def scene_steal_ingredient():
    group(raccoon, (0, 0.25, 1.55), (math.radians(4), 0, 0), 1.0)
    group(lambda: crate(), (0, -0.55, -0.62), scale=1.02)
    group(ingredients.mushroom, (0.62, -1.15, 0.42), (0, math.radians(14), 0), 0.46)
    group(ingredients.sauce, (-0.62, -0.60, 0.22), scale=0.42)
def scene_swap_number_rival():
    face = (math.radians(58), 0, 0)
    group(lambda: number_token(4), (-0.72, 0, 0.62), (math.radians(58), math.radians(-6), 0), 0.72)
    group(lambda: number_token(8), (0.72, 0, 0.62), (math.radians(58), math.radians(6), 0), 0.72)
    group(lambda: swap_arrows(1.42, 0.115), (0, 0.42, 0.62), face, 1.0)
def scene_swap_customer_rival():
    a, b = portrait_file("grandma-calm"), portrait_file("surfer-calm")
    group(lambda: playing_card(picture=a), (-0.72, 0, 0.9), (math.radians(60), math.radians(-7), 0), 0.80)
    group(lambda: playing_card(picture=b), (0.72, -0.02, 0.9), (math.radians(60), math.radians(7), 0), 0.80)
    group(lambda: swap_arrows(1.62, 0.12, "#e0702a"), (0, 0.55, 0.9), (math.radians(60), 0, 0), 1.0)
def scene_swap_number_bank():
    bag()
    for n, x, z, t, s in ((5, -0.66, 1.95, -20, 0.50), (9, 0.66, 1.98, 18, 0.50), (6, 0.0, 2.38, 0, 0.56)):
        group(lambda n=n: number_token(n), (x, -0.12, z), (math.radians(66), math.radians(t), 0), s)
def scene_swap_customer_bank():
    for i, (x, t) in enumerate(((-0.62, -16), (0.0, 0), (0.62, 16))):
        who = ("tourist-calm", "professor-calm", "musician-calm")[i]
        group(lambda who=who: playing_card(picture=portrait_file(who)), (x, 0.10 - 0.10 * (i == 1), 0.95 + 0.10 * (i == 1)), (math.radians(60), math.radians(t), 0), 0.82)
def scene_expired():
    bad = material("bad", "#a9632e", rough=0.45, coat=0.2, vary=0.9, vary_scale=2.6, vary_colour="#7f8f3a")
    o = ball((0, 0, 0.62), (0.98, 0.94, 0.70), bad, 64)
    for v in o.data.vertices:
        v.co.z -= 0.12 * math.exp(-((v.co.x - 0.35) ** 2 + (v.co.y + 0.55) ** 2) / 0.12)
    wobble(o, 0.16, 1.6, 3)
    stem = material("stem", "#7c6a34", rough=0.7)
    for k in range(5):
        a = TAU * k / 5 + 0.3
        tube([(0, 0, 1.26), (math.cos(a) * 0.30, math.sin(a) * 0.30, 1.30), (math.cos(a) * 0.62, math.sin(a) * 0.62, 1.02)], 0.05, stem, radii=[1.2, 1, 0.2])
    tube([(0, 0, 1.24), (0.05, 0, 1.42), (0.18, 0, 1.50)], 0.06, stem)
    mould = material("mould", "#b9c9a0", rough=0.95, sheen=0.6)
    for x, y, z, s in ((-0.52, -0.66, 0.80, 0.18), (0.42, -0.76, 0.46, 0.14), (-0.30, -0.84, 0.44, 0.10)):
        m = ball((x, y, z), (s, s * 0.45, s), mould, 32)
        wobble(m, 0.2, 5, x)
    for x, z in ((-0.62, 1.42), (0.55, 1.50), (0.0, 1.75)):
        stink(x, z)
    black, wing = material("fly", "#2a2630", rough=0.3, coat=0.8), material("wing", "#dfe9f2", rough=0.2, coat=0.5)
    ball((0.98, -0.5, 1.72), (0.13, 0.10, 0.09), black, 24)
    for s in (-1, 1):
        ball((0.95, -0.5 + s * 0.05, 1.86), (0.06, 0.03, 0.12), wing, 20, (0, s * 0.6 - 0.2, 0))
def scene_shutdown():
    stall(shut=True)
def scene_happy():
    group(lambda: star(face=True), (0, 0, 1.0), (math.radians(64), 0, 0), 1.18)
    small = gold()
    for x, z, s, t in ((-1.12, 1.72, 0.24, 14), (1.14, 1.60, 0.28, -12), (1.02, 0.42, 0.18, 20), (-1.04, 0.36, 0.20, -18)):
        group(lambda: star(), (x, 0.1, z), (math.radians(64), math.radians(t), 0), s)
def scene_steal_supplier():
    group(lambda: truck(), (0, 0, 0), (0, 0, math.radians(-14)), 1.0)
    group(lambda: raccoon(paws=False, look=0.05), (-0.62, -0.05, 1.70), (0, 0, math.radians(10)), 0.66)
def scene_steal_card():
    group(raccoon, (0, 0.35, 1.45), (math.radians(4), 0, 0), 1.0)
    group(lambda: playing_card(back_face), (0.0, -0.74, 0.36), (math.radians(62), math.radians(-9), 0), 0.74)
    dark = material("paw", "#3a3440", rough=0.8, sheen=0.4)
    for s in (-1, 1):
        for k in range(3):
            ball((s * 0.60, -0.98 - k * 0.01, 0.16 + k * 0.15), (0.16, 0.10, 0.075), dark, 20)


CARDS = {
    "gain-ingredient": (scene_gain, 2.95, 0.70), "steal-ingredient": (scene_steal_ingredient, 3.25, 0.98), "swap-number-rival": (scene_swap_number_rival, 3.6, 0.62),
    "swap-customer-rival": (scene_swap_customer_rival, 4.1, 0.95), "swap-number-bank": (scene_swap_number_bank, 3.35, 1.35), "swap-customer-bank": (scene_swap_customer_bank, 3.35, 0.95),
    "expired": (scene_expired, 3.1, 1.12), "shutdown": (scene_shutdown, 3.55, 1.40), "happy-customer": (scene_happy, 3.3, 1.02), "steal-supplier": (scene_steal_supplier, 3.95, 1.15), "steal-card": (scene_steal_card, 3.1, 1.12),
}

# name: (builder, camera elevation, zoom, centre height, azimuth, lies on something)
PROPS = {
    "coin": (lambda: group(coin, (0, 0, 0), (math.radians(62), 0, math.radians(16)), 1), 20, 2.12, 0.0, 0, False),
    "star": (lambda: group(star, (0, 0, 0), (math.radians(72), 0, 0), 1), 18, 2.72, -0.02, 0, False),
    "slice": (lambda: group(pizza_slice, (0, 0, 0), (math.radians(38), 0, math.radians(24)), 1), 30, 2.25, 0.05, 0, False),
    "stall": (stall, 18, 3.25, 1.38, -16, True),
    "trophy": (lambda: group(trophy, (0, 0, 0.47)), 14, 2.75, 1.06, 0, False),
    "oil": (oil_bottle, 20, 2.6, 1.10, 0, True),
    "basil": (basil_plant, 24, 2.6, 1.02, 0, True),
    "tomatoes": (tomatoes, 26, 2.75, 0.62, 0, True),
    "flour": (flour, 28, 2.5, 0.48, 0, True),
    "parmesan": (cheese_wedge, 28, 2.9, 0.34, 18, True),
    "bag": (bag, 20, 2.6, 0.86, 0, True),
    "cloth": (cloth_corner, 40, 3.1, 0, 32, False),
    "raccoon": (raccoon, 6, 2.7, 0.05, 0, False),
}


def show(builder, size, samples, elevation, zoom, centre, azimuth=0, ground=False, shiny=False):
    reset(size, samples)
    result = builder()
    studio(1.25)
    if not ground or shiny:
        gradient_world()
    if ground:
        shadow_catcher()
    camera(elevation, zoom, (0, 0, centre), azimuth)
    return result


def main():
    a = args()
    quick = "--quick" in a
    size, samples = (256, 20) if quick else (640, 96)
    wanted = [n for n in a if not n.startswith("--")]
    everything = not wanted
    for name, (builder, elevation, zoom, centre, azimuth, ground) in PROPS.items():
        if everything or name in wanted or "props" in wanted:
            show(builder, size, samples, elevation, zoom, centre, azimuth, ground)
            render(f"props/{name}.png")
    for name, (builder, zoom, centre) in CARDS.items():
        if everything or name in wanted or "cards" in wanted:
            show(builder, size, samples, 24, zoom, centre)
            render(f"cards/{name}.png")
    # The front wall of the crate and of the truck is a picture of its own, so the client can put any ingredient inside.
    if everything or "crate" in wanted:
        for part in ("crate", "crate-front"):
            front = show(crate, size, samples, 24, 2.95, 0.70)
            if part.endswith("front"):
                holdout_all_but(front)
            render(f"cards/{part}.png")
    if everything or "truck" in wanted:
        for part in ("truck", "truck-front"):
            front = show(truck, size, samples, 24, 3.9, 0.98, -14)
            if part.endswith("front"):
                holdout_all_but(front)
            render(f"props/{part}.png")
    if everything or "card-back" in wanted:
        reset(512 if not quick else 256, samples, size_y=int((512 if not quick else 256) * 1.4))
        playing_card(back_face, w=1.5, h=2.1)
        studio()
        camera(90, 2.1, (0, 0, 0))
        render("cards/back.png")
    if everything or "dice" in wanted:
        px = 128 if quick else 256
        for yaw, side in ((24, "a"), (-20, "b")):
            for value in range(1, 7):
                reset(px, samples)
                g = die()
                turn = Euler((0, 0, math.radians(yaw))).to_matrix() @ Euler(TOP[value]).to_matrix()
                g.rotation_euler = turn.to_euler()
                g.location.z = 1
                studio(1.6)
                shadow_catcher()
                camera(52, 3.7, (0.0, 0, 0.92))
                render(f"dice/{side}{value}.png")
        for i in range(12):
            reset(px, samples // 2)
            g = die()
            turn = Matrix.Rotation(TAU * i / 12, 3, Vector((0.72, 0.36, 0.59)).normalized()) @ Euler((0.5, 0.3, 0.2)).to_matrix()
            g.rotation_euler = turn.to_euler()
            g.location.z = 1
            studio(1.6)
            camera(52, 3.7, (0.0, 0, 0.92))
            render(f"dice/roll{i:02d}.png")


if __name__ == "__main__":
    main()
