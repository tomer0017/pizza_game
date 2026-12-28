"""The twelve ingredient icons. Every ingredient has one picture that is used everywhere in the game."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

SIZE = 512


def leaf(mat, length=0.5, width=0.16, bend=0.25, location=(0, 0, 0), rotation=(0, 0, 0), thickness=0.012, name="leaf"):
    """A pointed leaf that curls down at the tip."""
    n, m = 14, 7
    verts, faces = [], []
    for i in range(n + 1):
        t = i / n
        w = width * math.sin(math.pi * min(1, t * 1.02) ** 0.72) * (1 - 0.25 * t)
        for j in range(m):
            s = j / (m - 1) * 2 - 1
            verts.append((s * w, t * length, bend * (t - t * t * 1.9) - abs(s) ** 2 * w * -0.35))
    for i in range(n):
        for j in range(m - 1):
            a = i * m + j
            faces.append((a, a + 1, a + m + 1, a + m))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    smooth(obj, 1)
    obj.location, obj.rotation_euler = location, rotation
    give(obj, mat)
    return obj


def dough():
    """A ball of dough with a rolling pin, so that it cannot be mistaken for a potato."""
    m = material("dough", "#f7d6a2", rough=0.6, sss=0.35, sss_colour="#ffb070", sss_radius=0.12, vary=0.5, vary_scale=2.2,
                 vary_colour="#ffeac4", bump=0.10, bump_scale=9)
    body = ball((0, 0.22, 0.46), (0.84, 0.76, 0.60), m, 96)
    wobble(body, 0.05, 1.5, 2)
    wood = material("wood", "#c98242", rough=0.42, coat=0.35, vary=0.6, vary_scale=5, vary_colour="#e0a262")
    dark = material("handle", "#9c4a22", rough=0.35, coat=0.5)
    pin = parent([], "pin", (0.02, -0.66, 0.20), (0, math.radians(90), math.radians(16)), 1.0)
    roller = lathe([(0, -0.66), (0.15, -0.66), (0.195, -0.62), (0.205, 0), (0.195, 0.62), (0.15, 0.66), (0, 0.66)], wood, 48)
    for o in (roller, lathe([(0, 0.62), (0.055, 0.66), (0.06, 0.74), (0.105, 0.82), (0.11, 0.94), (0.07, 1.04), (0, 1.06)], dark, 32),
              lathe([(0, -0.62), (0.055, -0.66), (0.06, -0.74), (0.105, -0.82), (0.11, -0.94), (0.07, -1.04), (0, -1.06)], dark, 32)):
        o.parent = pin


def sauce():
    red = material("tomato", "#e4281a", rough=0.2, sss=0.22, sss_colour="#ff3a18", sss_radius=0.14, coat=0.65, vary=0.45, vary_scale=1.5, vary_colour="#f4502c")
    green = material("calyx", "#3f8a2c", rough=0.5, sss=0.1, sss_colour="#7fd04a", vary=0.4, vary_colour="#69b23e")
    mesh_obj = ball((0, 0, 0.66), 1, red, 96)
    for v in mesh_obj.data.vertices:
        x, y, z = v.co
        a = math.atan2(y, x)
        r = math.hypot(x, y)
        lobes = 1 + 0.045 * math.cos(a * 6 + 0.4) * r
        dent = 0.28 * math.exp(-(r / 0.30) ** 2) if z > 0 else 0.10 * math.exp(-(r / 0.35) ** 2)
        v.co = (x * 0.80 * lobes, y * 0.80 * lobes, z * 0.66 - (dent if z > 0 else -dent))
    for k in range(6):
        a = TAU * k / 6 + 0.35
        leaf(green, 0.46, 0.085, 0.13, (0, 0, 1.115), (0.10, 0, a), 0.016)
    tube([(0, 0, 1.06), (0.01, -0.01, 1.2), (0.05, -0.02, 1.33), (0.13, -0.03, 1.42)], 0.052, green, radii=[1.3, 1, 0.9, 1.15])


def cheese():
    """A wedge of yellow cheese with holes."""
    body = material("cheese", "#ffc531", rough=0.36, sss=0.3, sss_colour="#ff9a1f", sss_radius=0.12, coat=0.25, vary=0.3, vary_colour="#ffd75e")
    rind = material("rind", "#e08a1a", rough=0.45, sss=0.15, coat=0.2)
    pts = [(-0.98, -0.52)]
    for i in range(15):
        a = -0.62 + 1.24 * i / 14
        pts.append((-0.98 + 1.93 * math.cos(a), 0.02 + 1.10 * math.sin(a) * 0.92))
    pts.append((-0.98, -0.40))
    outline = [(-1.0, 0.02)] + pts[1:-1]
    wedge = to_mesh(extrude_outline(outline, 0.78, body, 0.05, location=(0, 0, 0.39)))
    cutters = []
    rng = random.Random(11)
    for x, y, z, r in ((0.18, -0.46, 0.52, 0.17), (-0.32, -0.22, 0.30, 0.115), (0.55, -0.62, 0.22, 0.10), (0.05, 0.05, 0.80, 0.15), (0.52, 0.18, 0.80, 0.19),
                       (0.42, -0.30, 0.80, 0.10), (-0.42, 0.02, 0.80, 0.085), (0.62, -0.68, 0.60, 0.09), (-0.05, -0.36, 0.16, 0.075), (0.18, 0.40, 0.80, 0.08)):
        cutters.append(ball((x, y, z), r, body, 32))
    bpy.ops.object.select_all(action="DESELECT")
    for c in cutters:
        c.select_set(True)
    bpy.context.view_layer.objects.active = cutters[0]
    bpy.ops.object.join()
    cutter = bpy.context.object
    mod = wedge.modifiers.new("holes", "BOOLEAN")
    mod.object, mod.operation, mod.solver = cutter, "DIFFERENCE", "EXACT"
    wedge = to_mesh(wedge)
    bpy.data.objects.remove(cutter, do_unlink=True)
    outer = [(-0.98 + 1.955 * math.cos(-0.60 + 1.2 * i / 14), 0.02 + 1.03 * math.sin(-0.60 + 1.2 * i / 14)) for i in range(15)]
    inner = [(-0.98 + 1.90 * math.cos(-0.60 + 1.2 * i / 14), 0.02 + 1.00 * math.sin(-0.60 + 1.2 * i / 14)) for i in reversed(range(15))]
    extrude_outline(outer + inner, 0.80, rind, 0.018, location=(0.02, 0, 0.39))
    return 0.42


def onion():
    """Half a red onion with its rings, and one loose ring in front."""
    skin = material("skin", "#7d1748", rough=0.26, sss=0.12, coat=0.6, vary=0.55, vary_scale=2.5, vary_colour="#a72a63")
    flesh = material("flesh", "#fbe9f0", rough=0.3, sss=0.35, sss_colour="#ff9cc0", coat=0.3)
    ring = material("ring", "#b0407c", rough=0.3, sss=0.25, sss_colour="#ff6aa8", coat=0.3)
    bulb = [(0.0, -0.80), (0.10, -0.80), (0.34, -0.74), (0.66, -0.50), (0.84, -0.12), (0.82, 0.22), (0.60, 0.54), (0.30, 0.74), (0.13, 0.92), (0.075, 1.12), (0.0, 1.14)]
    tilt = parent([], "onion", (-0.16, 0.24, 0.80), (math.radians(8), math.radians(-14), math.radians(0)), 0.86)
    body = lathe(bulb, skin, 72)
    body.parent = tilt
    for k in range(7):
        a = TAU * k / 7
        pts = [(math.cos(a) * r * 1.005, math.sin(a) * r * 1.005, z) for r, z in bulb[1:-1]]
        t = tube(pts, 0.008, material("line", "#5c0f33", rough=0.4), radii=[0.3, 0.6, 1, 1, 1, 1, 1, 0.6, 0.3])
        t.parent = tilt
    rootm = material("root", "#e6cfa4", rough=0.9)
    # The cut half, facing the viewer.
    cut = parent([], "cut", (0.40, -0.42, 0.44), (math.radians(62), math.radians(6), math.radians(20)), 0.70)
    disc = ball((0, 0, 0), (0.72, 0.72, 0.50), skin, 72)
    for v in disc.data.vertices:
        if v.co.z > 0:
            v.co.z = 0
    disc.parent = cut
    face = lathe([(0, 0.022), (0.69, 0.022), (0.715, 0.0)], flesh, 72, levels=0)
    face.parent = cut
    for r in (0.62, 0.48, 0.35, 0.22, 0.10):
        c = tube([(math.cos(TAU * i / 40) * r, math.sin(TAU * i / 40) * r * (1 + 0.02 * math.sin(i)), 0.028) for i in range(40)], 0.017, ring, cyclic=True)
        c.parent = cut


def mushroom():
    cap = material("cap", "#ead2b0", rough=0.42, sss=0.35, sss_colour="#ffb27a", sss_radius=0.14, coat=0.12, vary=0.55, vary_scale=2.2, vary_colour="#cfa777")
    stem = material("stem", "#fff3e0", rough=0.5, sss=0.35, sss_colour="#ffcf9c", sss_radius=0.12)
    gill = material("gill", "#8e6242", rough=0.7)

    def one(location, rotation, scale):
        g = parent([], "m", location, rotation, scale)
        top = lathe([(0, 0.62), (0.30, 0.59), (0.58, 0.46), (0.78, 0.22), (0.83, -0.02), (0.76, -0.14), (0.62, -0.13), (0.50, -0.06)], cap, 72)
        under = lathe([(0.72, -0.10), (0.45, 0.02), (0.2, 0.05), (0, 0.05)], gill, 72)
        leg = lathe([(0, 0.10), (0.25, 0.08), (0.235, -0.18), (0.27, -0.46), (0.30, -0.60), (0.22, -0.68), (0, -0.70)], stem, 48)
        for o in (top, under, leg):
            wobble(o, 0.018, 2.0, 3)
            o.parent = g
        return g
    one((-0.20, 0.20, 0.78), (math.radians(-8), math.radians(-11), 0), 1.0)
    one((0.62, -0.46, 0.38), (math.radians(16), math.radians(26), math.radians(12)), 0.56)


def olive_body(mat, hole, location, rotation, scale):
    g = parent([], "olive", location, rotation, scale)
    outer = lathe([(0.10, 0.52), (0.15, 0.545), (0.24, 0.52), (0.40, 0.36), (0.485, 0.10), (0.485, -0.12), (0.40, -0.36), (0.22, -0.52), (0, -0.56)], mat, 64)
    inner = lathe([(0.105, 0.53), (0.09, 0.40), (0.085, 0.2), (0, 0.18)], hole, 48)
    outer.parent = inner.parent = g
    return g


def olive():
    black = material("olive", "#1d1a26", rough=0.14, coat=1.0, sss=0.06, sss_colour="#5b3a6b", vary=0.4, vary_colour="#383049")
    hole = material("hole", "#4a3a34", rough=0.6)
    leafm = material("leaf", "#5c8f3a", rough=0.45, sss=0.1, sss_colour="#9ddc5a", vary=0.4, vary_colour="#86b553")
    olive_body(black, hole, (-0.42, 0.10, 0.52), (math.radians(38), math.radians(-28), 0), 0.98)
    olive_body(black, hole, (0.46, 0.22, 0.50), (math.radians(50), math.radians(34), 0), 0.96)
    olive_body(black, hole, (0.10, -0.52, 0.47), (math.radians(58), math.radians(6), 0), 0.94)
    leaf(leafm, 0.95, 0.17, 0.12, (0.05, 0.38, 0.72), (math.radians(20), 0, math.radians(-38)), 0.02)
    leaf(leafm, 0.85, 0.16, 0.12, (-0.02, 0.40, 0.72), (math.radians(22), 0, math.radians(34)), 0.02)


def feta():
    white = material("feta", "#ffffff", rough=0.55, sss=0.4, sss_colour="#fff0d0", sss_radius=0.10, bump=0.25, bump_scale=7, vary=0.2, vary_colour="#f7f1e2")
    rng = random.Random(3)

    def cube(loc, rot, s):
        o = rounded_box((s, s * 0.96, s * 0.88), 0.055, white, loc, rot, 4)
        sub = o.modifiers.new("s", "SUBSURF")
        sub.subdivision_type = "SIMPLE"
        sub.levels = sub.render_levels = 2
        o2 = to_mesh(o)
        wobble(o2, 0.045, 3.2, rng.random() * 9)
        return o2
    cube((-0.46, 0.18, 0.37), (0, 0, math.radians(22)), 0.80)
    cube((0.46, 0.10, 0.36), (0, 0, math.radians(-18)), 0.78)
    cube((0.02, -0.52, 0.30), (0, 0, math.radians(40)), 0.66)
    cube((0.0, 0.12, 1.04), (math.radians(3), math.radians(-4), math.radians(48)), 0.72)
    for x, y, r in ((0.72, -0.52, 0.10), (-0.66, -0.50, 0.085), (-0.86, -0.28, 0.06)):
        cube((x, y, r * 0.8), (0.2, 0.3, rng.random() * 3), r * 1.7)


def chili():
    red = material("chili", "#dc1c14", rough=0.13, coat=0.9, sss=0.15, sss_colour="#ff3010", vary=0.35, vary_scale=1.2, vary_colour="#f04a22")
    green = material("stem", "#4c9430", rough=0.4, sss=0.1, sss_colour="#8fe05a", coat=0.2)

    def pod(points, radii, base, stem_pts):
        tube(points, base, red, radii=radii, resolution=10, bevel=14)
        tube(stem_pts, base * 0.42, green, radii=[2.0, 1.5, 0.9, 0.9, 1.1], resolution=8)
    pod([(-0.86, 0.34, 0.26), (-0.62, 0.38, 0.29), (-0.20, 0.30, 0.31), (0.28, 0.08, 0.28), (0.66, -0.26, 0.22), (0.92, -0.66, 0.14), (1.00, -0.92, 0.08)],
        [0.78, 1.06, 1.06, 0.92, 0.68, 0.34, 0.04], 0.245,
        [(-0.84, 0.34, 0.26), (-0.96, 0.34, 0.27), (-1.10, 0.38, 0.33), (-1.20, 0.46, 0.44), (-1.25, 0.56, 0.52)])
    pod([(-0.70, -0.46, 0.24), (-0.50, -0.38, 0.26), (-0.12, -0.30, 0.46), (0.30, -0.10, 0.70), (0.62, 0.28, 0.72), (0.78, 0.66, 0.66), (0.80, 0.90, 0.62)],
        [0.74, 1.0, 1.02, 0.88, 0.62, 0.30, 0.04], 0.215,
        [(-0.68, -0.45, 0.24), (-0.80, -0.49, 0.23), (-0.94, -0.56, 0.24), (-1.04, -0.68, 0.30), (-1.08, -0.80, 0.36)])


def pineapple():
    skin = material("skin", "#f0a51e", rough=0.42, sss=0.2, sss_colour="#ff9a10", coat=0.25, vary=0.5, vary_scale=3, vary_colour="#ffc845")
    eye = material("eye", "#b06a12", rough=0.55)
    green = material("crown", "#3f9140", rough=0.4, sss=0.12, sss_colour="#9be05a", coat=0.15, vary=0.5, vary_colour="#7cc24a")
    g = parent([], "pine", (0.02, 0.10, 0.62), (math.radians(-6), math.radians(14), 0), 0.98)
    core = lathe([(0, -0.62), (0.30, -0.60), (0.50, -0.44), (0.60, -0.10), (0.585, 0.22), (0.46, 0.50), (0.24, 0.62), (0, 0.64)], skin, 64)
    core.parent = g
    rows = 9
    for r in range(rows):
        t = (r + 0.5) / rows
        z = -0.56 + 1.14 * t
        rad = 0.60 * math.sqrt(max(0.05, 1 - ((z + 0.06) / 0.76) ** 2))
        n = max(6, int(rad * 22))
        for i in range(n):
            a = TAU * (i + (r % 2) * 0.5) / n
            s = 0.115 * (0.75 + 0.35 * rad / 0.6)
            scale_piece = ball((math.cos(a) * rad, math.sin(a) * rad, z), (s, s, 0.055), skin, 14)
            normal = Vector((math.cos(a), math.sin(a), (z + 0.06) * 0.9)).normalized()
            scale_piece.rotation_euler = normal.to_track_quat("Z", "Y").to_euler()
            scale_piece.parent = g
            tip = ball((math.cos(a) * (rad + 0.045), math.sin(a) * (rad + 0.045), z + 0.012), 0.020, eye, 8)
            tip.parent = g
    rng = random.Random(5)
    for ring, (n, tilt, length) in enumerate(((9, 62, 0.62), (8, 40, 0.80), (6, 20, 0.95), (3, 6, 1.0))):
        for i in range(n):
            a = TAU * (i + ring * 0.37) / n
            l = leaf(green, length * (0.9 + rng.random() * 0.2), 0.10, 0.20, (0, 0, 0.58), (math.radians(90 - tilt), 0, a), 0.018)
            l.parent = g


def tuna():
    """A friendly blue tuna."""
    blue = bpy.data.materials.new("tuna")
    blue.use_nodes = True
    nodes, links = blue.node_tree.nodes, blue.node_tree.links
    bsdf = nodes["Principled BSDF"]
    coords = nodes.new("ShaderNodeTexCoord")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coords.outputs["Object"], sep.inputs[0])
    ramp = nodes.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.34, srgb("#eef6fb")
    e[1].position, e[1].color = 0.70, srgb("#1c5a9e")
    mid = ramp.color_ramp.elements.new(0.50)
    mid.color = srgb("#6fb1de")
    add = nodes.new("ShaderNodeMath")
    # The body lies on its back in its own axes: minus, for a dark back and a light belly.
    add.operation, add.inputs[1].default_value = "MULTIPLY_ADD", -0.5
    add.inputs[2].default_value = 0.5
    links.new(sep.outputs["Z"], add.inputs[0])
    links.new(add.outputs[0], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.2
    bsdf.inputs["Coat Weight"].default_value = 0.8
    fin = material("fin", "#1a4a86", rough=0.3, coat=0.4)
    yellow = material("finlet", "#ffc42e", rough=0.35, coat=0.3)
    white, black = material("w", "#ffffff", rough=0.1, coat=1), material("b", "#10151f", rough=0.05, coat=1)
    g = parent([], "fish", (0.02, 0.05, 0.62), (math.radians(52), math.radians(0), math.radians(-10)), 1.0)
    body = ball((0, 0, 0), 1, blue, 96)
    for v in body.data.vertices:
        x, y, z = v.co
        t = (x + 1) / 2
        fat = (math.sin(math.pi * min(1, t ** 0.72)) ** 0.62) if 0 < t < 1 else 0
        r = math.sqrt(max(0, 1 - x * x)) or 1e-6
        v.co = (x * 1.02, y / r * fat * 0.24, z / r * fat * 0.44 + 0.02)
    # Local axes: X tail to nose is reversed so the fish looks left, Z is up on the body.
    body.rotation_euler = (math.radians(-90), 0, math.pi)
    body.parent = g

    def fin_shape(pts, mat, loc, rot=(0, 0, 0), depth=0.05):
        o = extrude_outline(pts, depth, mat, 0.018, location=loc, rotation=rot)
        o.parent = g
        return o
    fin_shape([(0, 0.02), (0.16, 0.12), (0.42, 0.50), (0.34, 0.12), (0.30, 0.0), (0.34, -0.12), (0.42, -0.50), (0.16, -0.12), (0, -0.02)], fin, (0.90, 0, 0))
    fin_shape([(-0.02, 0), (0.12, 0.30), (0.24, 0.36), (0.20, 0.18), (0.30, 0.0)], fin, (-0.16, 0.38, 0))
    fin_shape([(0, 0), (0.14, -0.26), (0.24, -0.30), (0.22, -0.12), (0.26, 0.0)], yellow, (0.10, -0.36, 0))
    fin_shape([(0, 0.06), (0.36, -0.10), (0.44, -0.20), (0.18, -0.14), (0.0, -0.06)], fin, (-0.36, -0.05, 0.22))
    for k in range(4):
        x = 0.36 + k * 0.12
        fin_shape([(0, 0), (0.05, 0.09), (0.09, 0.0)], yellow, (x, 0.285 - k * 0.055, 0), depth=0.045)
        fin_shape([(0, 0), (0.05, -0.09), (0.09, 0.0)], yellow, (x, -0.255 + k * 0.05, 0), depth=0.045)
    for o in (ball((-0.68, 0.075, 0.150), (0.088, 0.088, 0.05), white, 32), ball((-0.692, 0.075, 0.185), (0.055, 0.055, 0.03), black, 32), ball((-0.712, 0.098, 0.208), 0.016, white, 16)):
        o.parent = g
    mouth = tube([(-0.985, -0.045, 0.05), (-0.93, -0.085, 0.10), (-0.85, -0.10, 0.135), (-0.78, -0.085, 0.155)], 0.012, material("mouth", "#173a63", rough=0.5))
    mouth.parent = g
    return 0.55


def artichoke():
    green = material("bract", "#6fa23c", rough=0.42, sss=0.2, sss_colour="#b9e060", coat=0.15, vary=0.55, vary_scale=2.0, vary_colour="#93bf55")
    tip = material("tip", "#8a5a78", rough=0.5)
    stemm = material("stem", "#86a857", rough=0.5, sss=0.15, vary=0.4, vary_colour="#a7c574")
    g = parent([], "art", (0.02, 0.10, 0.74), (math.radians(-4), math.radians(9), 0), 1.0)
    core = ball((0, 0, 0.02), (0.52, 0.52, 0.60), green, 48)
    core.parent = g

    def bract(size):
        """One thick, cupped scale with a pointed end."""
        n, m = 12, 9
        verts, faces = [], []
        for i in range(n + 1):
            t = i / n
            w = 0.30 * (math.sin(math.pi * min(1, 0.18 + t * 0.82)) ** 0.75)
            for j in range(m):
                s = j / (m - 1) * 2 - 1
                verts.append((s * w * size, (0.17 * (1 - (2 * t - 0.75) ** 2) - 0.12 * s * s) * size, (t * 0.74 - 0.12) * size))
        for i in range(n):
            for j in range(m - 1):
                a = i * m + j
                faces.append((a, a + 1, a + m + 1, a + m))
        mesh = bpy.data.meshes.new("bract")
        mesh.from_pydata(verts, [], faces)
        o = bpy.data.objects.new("bract", mesh)
        bpy.context.collection.objects.link(o)
        mod = o.modifiers.new("Solidify", "SOLIDIFY")
        mod.thickness = 0.05
        smooth(o, 1)
        give(o, green)
        return o
    layers = [(-0.40, 0.40, 9, 1.0, 24), (-0.22, 0.46, 9, 1.05, 15), (-0.02, 0.42, 8, 1.02, 7), (0.17, 0.32, 7, 0.95, -3), (0.33, 0.20, 5, 0.82, -11), (0.46, 0.08, 3, 0.66, -14)]
    for k, (z, r, n, s, lean) in enumerate(layers):
        for i in range(n):
            a = TAU * (i + 0.5 * (k % 2)) / n
            b = bract(s * 0.80)
            b.rotation_euler = Euler((math.radians(-lean), 0, a - math.pi / 2), "XYZ")
            b.location = (math.cos(a) * r, math.sin(a) * r, z)
            b.parent = g
    stem = tube([(0, 0, -0.46), (0.0, 0.0, -0.60), (0.03, -0.02, -0.74), (0.08, -0.05, -0.84)], 0.135, stemm, radii=[1.2, 1, 0.98, 1.0])
    stem.parent = g


def sweetpotato():
    skin = material("skin", "#c4552c", rough=0.52, sss=0.12, coat=0.12, vary=0.55, vary_scale=3, vary_colour="#dd7440", bump=0.2, bump_scale=9)
    flesh = material("flesh", "#ff8f22", rough=0.38, sss=0.35, sss_colour="#ff7a10", coat=0.2, vary=0.3, vary_scale=5, vary_colour="#ffab45")
    line = material("line", "#f07a12", rough=0.4)
    g = parent([], "sp", (-0.10, 0.34, 0.50), (0, math.radians(-6), math.radians(24)), 1.0)
    body = ball((0, 0, 0), 1, skin, 96)
    for v in body.data.vertices:
        x, y, z = v.co
        r = 0.50 * (1 - 0.18 * x) * (1 - 0.12 * abs(x) ** 3)
        v.co = (x * 1.10, y * r, z * r * 0.96 + 0.05 * math.sin(x * 2.2))
    wobble(body, 0.05, 2.2, 6)
    body.parent = g
    rng = random.Random(9)
    for _ in range(11):
        x, a = rng.uniform(-0.75, 0.75), rng.uniform(0.2, 2.4)
        r = 0.50 * (1 - 0.18 * x) * math.sqrt(1 - x * x) * 1.0
        t = tube([(x * 1.1 - 0.05, -math.cos(a) * r, math.sin(a) * r * 0.96), (x * 1.1, -math.cos(a) * r * 1.02, math.sin(a) * r), (x * 1.1 + 0.05, -math.cos(a) * r, math.sin(a) * r * 0.96)], 0.012, material("eye", "#8e3a1b", rough=0.7))
        t.parent = g

    def slice_(loc, rot, s):
        q = parent([], "slice", loc, rot, s)
        for o in (lathe([(0, -0.10), (0.40, -0.10), (0.435, -0.07), (0.435, 0.07), (0.41, 0.095)], skin, 64, levels=0),
                  lathe([(0, 0.100), (0.39, 0.100), (0.415, 0.088)], flesh, 64, levels=0),
                  tube([(math.cos(TAU * i / 32) * 0.27, math.sin(TAU * i / 32) * 0.27, 0.10) for i in range(32)], 0.009, line, cyclic=True)):
            o.parent = q
    slice_((0.34, -0.50, 0.36), (math.radians(58), math.radians(-8), math.radians(10)), 1.0)
    slice_((0.88, -0.34, 0.26), (math.radians(38), math.radians(30), math.radians(34)), 0.84)


ITEMS = {
    # name: (builder, zoom, vertical centre, horizontal centre)
    "dough": (dough, 2.55, 0.30), "sauce": (sauce, 2.15, 0.70), "cheese": (cheese, 2.55, 0.42), "onion": (onion, 2.45, 0.72),
    "mushroom": (mushroom, 2.35, 0.66), "olive": (olive, 2.30, 0.60), "feta": (feta, 2.45, 0.62), "chili": (chili, 2.70, 0.38, -0.13),
    "pineapple": (pineapple, 2.95, 0.98), "tuna": (tuna, 2.70, 0.55, 0.19), "artichoke": (artichoke, 2.35, 0.80), "sweetpotato": (sweetpotato, 2.65, 0.46),
}


def main():
    names = [a for a in args() if a in ITEMS] or list(ITEMS)
    quick = "--quick" in args()
    for name in names:
        reset(256 if quick else SIZE, 24 if quick else 96)
        builder, zoom, centre, *side = ITEMS[name]
        builder()
        studio()
        camera(30, zoom, (side[0] if side else 0, 0, centre))
        render(f"ingredients/{name}.png")


if __name__ == "__main__":
    main()
