"""The places of the game: the trattoria with the round table, the street in front of it, and the prep board."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props import *


# ------------------------------------------------------------ materials of a building

def textured(name, build, rough=0.8, bump=0.3, distance=0.03, coat=0.0):
    """A material whose colour and height come from `build(nodes, links, coords) -> (colour socket, height socket)`."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    coords = nodes.new("ShaderNodeTexCoord")
    colour, height = build(nodes, links, coords)
    links.new(colour, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Coat Weight"].default_value = coat
    if height is not None and bump:
        b = nodes.new("ShaderNodeBump")
        b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = bump, distance
        links.new(height, b.inputs["Height"])
        links.new(b.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def mapped(nodes, links, coords, scale=(1, 1, 1), rotation=(0, 0, 0), space="Object"):
    m = nodes.new("ShaderNodeMapping")
    m.inputs["Scale"].default_value, m.inputs["Rotation"].default_value = scale, rotation
    links.new(coords.outputs[space], m.inputs["Vector"])
    return m.outputs["Vector"]


def bricks(name, a="#b5623c", b="#8f452a", mortar="#d8b48c", scale=1.0, size=(0.5, 0.22), turn=(math.pi / 2, 0, 0), rough=0.85):
    def build(nodes, links, coords):
        v = mapped(nodes, links, coords, (scale,) * 3, turn)
        t = nodes.new("ShaderNodeTexBrick")
        t.inputs["Color1"].default_value, t.inputs["Color2"].default_value, t.inputs["Mortar"].default_value = srgb(a), srgb(b), srgb(mortar)
        t.inputs["Scale"].default_value = 1
        t.inputs["Brick Width"].default_value, t.inputs["Row Height"].default_value = size
        t.inputs["Mortar Size"].default_value, t.inputs["Mortar Smooth"].default_value = 0.014, 0.25
        links.new(v, t.inputs["Vector"])
        n = nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = 2.4
        links.new(v, n.inputs["Vector"])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "SOFT_LIGHT"
        mix.inputs["Factor"].default_value = 0.65
        links.new(t.outputs["Color"], mix.inputs[6])
        links.new(n.outputs["Fac"], mix.inputs[7])
        inv = nodes.new("ShaderNodeMath")
        inv.operation, inv.inputs[0].default_value = "SUBTRACT", 1
        links.new(t.outputs["Fac"], inv.inputs[1])
        return mix.outputs[2], inv.outputs[0]
    return textured(name, build, rough, 0.7, 0.03)


def cobbles(name, a="#b9a48c", b="#8d7a66"):
    def build(nodes, links, coords):
        v = mapped(nodes, links, coords, (2.3, 2.3, 2.3))
        t = nodes.new("ShaderNodeTexVoronoi")
        t.feature = "DISTANCE_TO_EDGE"
        c = nodes.new("ShaderNodeTexVoronoi")
        for x in (t, c):
            x.inputs["Randomness"].default_value = 0.72
            links.new(v, x.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.02, 0.10
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0, 0, 0, 1), (1, 1, 1, 1)
        links.new(t.outputs["Distance"], ramp.inputs[0])
        tone = nodes.new("ShaderNodeMix")
        tone.data_type = "RGBA"
        tone.inputs[6].default_value, tone.inputs[7].default_value = srgb(a), srgb(b)
        links.new(c.outputs["Color"], tone.inputs["Factor"])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs[6].default_value = srgb("#5f4f40")
        links.new(ramp.outputs[0], mix.inputs["Factor"])
        links.new(tone.outputs[2], mix.inputs[7])
        return mix.outputs[2], ramp.outputs[0]
    return textured(name, build, 0.75, 0.6, 0.04)


def plaster(name, colour, dark):
    def build(nodes, links, coords):
        n = nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 1.3, 8
        links.new(coords.outputs["Object"], n.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.38, 0.62
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = srgb(dark), srgb(colour)
        links.new(n.outputs["Fac"], ramp.inputs[0])
        return ramp.outputs[0], n.outputs["Fac"]
    return textured(name, build, 0.9, 0.25, 0.03)


def planks(name, a="#a5652f", b="#7b4520", width=0.55, along="x", rough=0.42, coat=0.35, gap=0.985):
    """Wide boards with grain that runs along them."""
    def build(nodes, links, coords):
        sep = nodes.new("ShaderNodeSeparateXYZ")
        links.new(coords.outputs["Object"], sep.inputs[0])
        across = sep.outputs["Y" if along == "x" else "X"]
        div = nodes.new("ShaderNodeMath")
        div.operation, div.inputs[1].default_value = "DIVIDE", width
        links.new(across, div.inputs[0])
        floor, frac = nodes.new("ShaderNodeMath"), nodes.new("ShaderNodeMath")
        floor.operation, frac.operation = "FLOOR", "FRACT"
        links.new(div.outputs[0], floor.inputs[0])
        links.new(div.outputs[0], frac.inputs[0])
        shift = nodes.new("ShaderNodeCombineXYZ")
        mul = nodes.new("ShaderNodeMath")
        mul.operation, mul.inputs[1].default_value = "MULTIPLY", 7.31
        links.new(floor.outputs[0], mul.inputs[0])
        links.new(mul.outputs[0], shift.inputs[0])
        links.new(mul.outputs[0], shift.inputs[2])
        add = nodes.new("ShaderNodeVectorMath")
        links.new(coords.outputs["Object"], add.inputs[0])
        links.new(shift.outputs[0], add.inputs[1])
        m = nodes.new("ShaderNodeMapping")
        m.inputs["Scale"].default_value = (0.55, 7.0, 7.0) if along == "x" else (7.0, 0.55, 7.0)
        links.new(add.outputs[0], m.inputs[0])
        n = nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Distortion"].default_value = 1.6, 7, 0.9
        links.new(m.outputs[0], n.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.30, 0.70
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = srgb(b), srgb(a)
        links.new(n.outputs["Fac"], ramp.inputs[0])
        white = nodes.new("ShaderNodeTexWhiteNoise")
        white.noise_dimensions = "1D"
        links.new(floor.outputs[0], white.inputs["W"])
        tone = nodes.new("ShaderNodeHueSaturation")
        scale = nodes.new("ShaderNodeMapRange")
        scale.inputs["To Min"].default_value, scale.inputs["To Max"].default_value = 0.80, 1.18
        links.new(white.outputs["Value"], scale.inputs["Value"])
        links.new(scale.outputs["Result"], tone.inputs["Value"])
        links.new(ramp.outputs[0], tone.inputs["Color"])
        edge = nodes.new("ShaderNodeMath")
        edge.operation, edge.inputs[1].default_value = "LESS_THAN", gap
        links.new(frac.outputs[0], edge.inputs[0])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs[6].default_value = srgb("#3a1f0d")
        links.new(edge.outputs[0], mix.inputs["Factor"])
        links.new(tone.outputs[0], mix.inputs[7])
        return mix.outputs[2], edge.outputs[0]
    return textured(name, build, rough, 0.35, 0.02, coat)


def felt(colour="#1f5a3a", dark="#1a4f33"):
    mat = material("felt", colour, rough=0.95, sheen=0.25, vary=0.5, vary_scale=0.5, vary_colour=dark, bump=0.25, bump_scale=130)
    return mat


# ------------------------------------------------------------ things in a room or a street

def tapered(points_xy, z0, z1, mat, grow=1.0):
    n = len(points_xy)
    verts = [(x, y, z0) for x, y in points_xy] + [(x * grow, y * grow, z1) for x, y in points_xy]
    faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    mesh = bpy.data.meshes.new("t")
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("t", mesh)
    bpy.context.collection.objects.link(obj)
    give(obj, mat)
    return obj


def bush(at, size, n=70, seed=1, colours=("#4c8f3c", "#3b7a33", "#69a945"), leaf=0.34, blooms=None, squash=1.0):
    """A ball of leaves, optionally with flowers."""
    rng = random.Random(seed)
    mats = [material(f"bush{k}", c, rough=0.55, coat=0.1, sss=0.1, sss_colour="#9ddc5a") for k, c in enumerate(colours)]
    ball(at, (size * 0.80, size * 0.80, size * 0.80 * squash), mats[1], 24)
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n
        a = i * 2.39996
        r = math.sqrt(1 - z * z)
        d = Vector((r * math.cos(a), r * math.sin(a), z * squash))
        p = Vector(at) + d * size * rng.uniform(0.75, 0.98)
        o = ingredients.leaf(mats[i % 3], leaf * size * 2 * rng.uniform(0.8, 1.2), leaf * size * 0.62, 0.15, p, (0, 0, 0), 0.01)
        o.rotation_euler = (d + Vector((rng.uniform(-.5, .5), rng.uniform(-.5, .5), rng.uniform(-.2, .7)))).to_track_quat("Y", "Z").to_euler()
    if blooms:
        m = material("bloom", blooms, rough=0.5, sss=0.2)
        for i in range(n // 5):
            z = rng.uniform(-0.2, 0.95)
            a = rng.random() * TAU
            r = math.sqrt(1 - z * z)
            p = Vector(at) + Vector((r * math.cos(a), r * math.sin(a), z * squash)) * size * 1.02
            for k in range(4):
                b = TAU * k / 4
                ball(p + Vector((math.cos(b), 0, math.sin(b))) * size * 0.08, size * 0.085, m, 10)


def vine(points, seed=1, width=0.22, density=16, colours=("#4c8f3c", "#3b7a33", "#7db54c"), size=0.34):
    rng = random.Random(seed)
    mats = [material(f"vine{k}", c, rough=0.55, sss=0.1, sss_colour="#9ddc5a") for k, c in enumerate(colours)]
    tube(points, 0.035, material("stalk", "#5c4326", rough=0.8))
    for (a, b) in zip(points, points[1:]):
        a, b = Vector(a), Vector(b)
        count = max(2, int((b - a).length * density))
        for i in range(count):
            p = a.lerp(b, i / count) + Vector((rng.uniform(-width, width), rng.uniform(-width, 0.05), rng.uniform(-width, width)))
            s = size * rng.uniform(0.7, 1.25)
            ingredients.leaf(mats[rng.randrange(3)], s, s * 0.32, 0.15, p, (rng.uniform(-1.4, -0.2), 0, rng.uniform(-0.9, 0.9) + math.pi), 0.01)


def glow(name, colour, strength):
    """Pure light of one colour, untouched by the lamps around it."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    light = nodes.new("ShaderNodeEmission")
    light.inputs[0].default_value, light.inputs[1].default_value = srgb(colour), strength
    links.new(light.outputs[0], nodes["Material Output"].inputs["Surface"])
    return mat


def flame(at, size, seed=0):
    layers = (("#ff5a0a", 1.0, 0.95), ("#ff9a14", 0.70, 1.0), ("#ffdf5a", 0.38, 1.05))
    rng = random.Random(seed)
    for k in range(5):
        x = (k - 2) * 0.30 * size
        h = size * (1.0 - abs(k - 2) * 0.22) * rng.uniform(0.85, 1.15)
        for i, (c, s, e) in enumerate(layers):
            m = glow(f"flame{i}", c, e)
            o = lathe([(0, 0), (0.22 * s, 0.08), (0.27 * s, 0.30), (0.17 * s, 0.68), (0.05 * s, 1.0), (0, 1.08)], m, 24, location=(at[0] + x, at[1] - 0.05 * i, at[2]), scale=1)
            o.scale = (size, size * 0.5, h * (0.55 + 0.45 * s) * 1.3)
            wobble(o, 0.06, 3, seed + k)


def oven(at, scale=1.0, turn=0.0):
    """A round brick oven with a fire inside."""
    def build():
        brick = bricks("oven", "#c0714a", "#9a4e30", "#e0bd94", 1.0, (0.46, 0.20))
        stone = material("stone", "#d9c3a2", rough=0.85, vary=0.6, vary_scale=2, vary_colour="#b89d7a", bump=0.3, bump_scale=6)
        soot = material("soot", "#2a1710", rough=0.95)
        dome = ball((0, 1.0, 1.9), (2.0, 1.5, 1.75), brick, 64)
        rounded_box((4.4, 2.9, 1.7), 0.10, brick, (0, 1.0, 0.78))
        rounded_box((4.7, 0.95, 0.24), 0.08, stone, (0, -0.55, 1.68))
        ball((0, 0.42, 2.30), (1.12, 0.62, 0.96), soot, 48)
        rounded_box((2.24, 0.62, 0.62), 0.05, soot, (0, 0.42, 2.02))
        # The arch: separate stones around the mouth.
        for i in range(13):
            a = math.radians(0 + 180 * i / 12)
            o = rounded_box((0.40, 0.60, 0.33), 0.06, material(f"arch{i % 3}", ("#c97a50", "#b5623c", "#d6905f")[i % 3], rough=0.85, bump=0.3, bump_scale=8), (math.cos(a) * 1.28, -0.42, 2.12 + math.sin(a) * 1.10), (0, -a, 0), 3)
        for s in (-1, 1):
            rounded_box((0.40, 0.60, 0.36), 0.06, material("foot", "#c97a50", rough=0.85), (s * 1.28, -0.42, 1.93), segments=3)
        logs = material("log", "#5a3216", rough=0.9)
        for x, t in ((-0.35, 0.5), (0.25, -0.4), (0.0, 0.1)):
            lathe([(0, 0.5), (0.11, 0.5), (0.11, -0.5), (0, -0.5)], logs, 16, location=(x, -0.38, 1.94), rotation=(0, math.pi / 2, t))
        flame((0, -0.34, 1.98), 0.92, 3)
        light = bpy.data.lights.new("fire", "POINT")
        light.energy, light.color, light.shadow_soft_size = 70 * scale ** 2, srgb("#ff8a2a")[:3], 0.5
        o = bpy.data.objects.new("fire", light)
        bpy.context.collection.objects.link(o)
        o.location = (0, -0.95, 2.35)
        lathe([(0, 6), (0.55, 6), (0.62, 3.2), (0.8, 2.9), (0, 2.9)], brick, 32, location=(0, 1.1, 0))
    return group(build, at, (0, 0, turn), scale)


def window(at, w=1.5, h=2.3, shutters="#3f7a57", light="#ffd79a", glow=1.2, turn=0.0, box=True, seed=1):
    def build():
        frame = material("frame", "#f1e2c6", rough=0.6)
        pane = material("pane", light, rough=0.2, emit=glow)
        shutter = material("shutter", shutters, rough=0.6)
        rounded_box((w + 0.34, 0.16, h + 0.34), 0.05, frame, (0, 0, 0))
        rounded_box((w, 0.10, h), 0.02, pane, (0, -0.06, 0))
        rounded_box((0.09, 0.10, h), 0.02, frame, (0, -0.12, 0))
        for z in (-h / 6, h / 6):
            rounded_box((w, 0.10, 0.07), 0.02, frame, (0, -0.12, z))
        for s in (-1, 1):
            x = s * (w / 2 + w * 0.27 + 0.10)
            rounded_box((w * 0.50, 0.12, h + 0.14), 0.04, shutter, (x, -0.10, 0))
            for k in range(int(h / 0.17)):
                rounded_box((w * 0.38, 0.05, 0.10), 0.02, shutter, (x, -0.18, -h / 2 + 0.13 + k * 0.17), (0.5, 0, 0), 2)
        if box:
            rounded_box((w + 0.3, 0.42, 0.32), 0.06, material("box", "#b0572f", rough=0.7), (0, -0.30, -h / 2 - 0.18))
            for k in range(3):
                bush((-w / 2 + 0.2 + k * (w - 0.4) / 2, -0.34, -h / 2 + 0.16), 0.36, 34, seed + k, blooms="#e2323a", squash=0.8)
    return group(build, at, (0, 0, turn))


def chair(at, turn=0.0, scale=1.0):
    def build():
        wood = material("chair", "#7d4726", rough=0.5, coat=0.3)
        rounded_box((0.90, 0.86, 0.10), 0.05, material("seat", "#d6a45c", rough=0.8, bump=0.3, bump_scale=30), (0, 0, 0.98))
        for x in (-0.38, 0.38):
            tube([(x, -0.36, 0.0), (x, -0.36, 0.95)], 0.045, wood)
            tube([(x, 0.40, 0.0), (x, 0.38, 0.95), (x * 0.98, 0.44, 1.5), (x * 0.9, 0.52, 2.02)], 0.045, wood)
        tube([(-0.36, 0.52, 2.00), (0, 0.56, 2.10), (0.36, 0.52, 2.00)], 0.065, wood)
        for x in (-0.17, 0, 0.17):
            tube([(x, 0.40, 1.0), (x, 0.47, 1.5), (x, 0.54, 2.02)], 0.030, wood)
    return group(build, at, (0, 0, turn), scale)


def dining_table(at, scale=1.0, turn=0.0, candle=True):
    def build():
        red, white, pink = material("red", "#c92c26", rough=0.85), material("white", "#fff4e6", rough=0.85), material("pink", "#e58e84", rough=0.85)
        n, half = 24, 1.05
        verts, faces, slot = [], [], []
        # Top and the four hanging sides, as one checkered grid.
        for j in range(n * 2 + 1):
            for i in range(n * 2 + 1):
                x, y = (i / (n * 2) * 2 - 1) * half * 2, (j / (n * 2) * 2 - 1) * half * 2
                cx, cy = max(-half, min(half, x)), max(-half, min(half, y))
                drop = max(abs(x) - half, abs(y) - half, 0)
                flare = 0.10 * drop
                verts.append((cx + math.copysign(flare, x) * (abs(x) > half) + 0.03 * math.sin(y * 7) * (abs(x) > half), cy + math.copysign(flare, y) * (abs(y) > half) + 0.03 * math.sin(x * 7) * (abs(y) > half), 1.55 - drop * 0.95))
        w = n * 2 + 1
        for j in range(n * 2):
            for i in range(n * 2):
                faces.append((j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i))
                a, b = (i // 3) % 2, (j // 3) % 2
                slot.append(0 if a and b else 1 if not a and not b else 2)
        mesh = bpy.data.meshes.new("cloth")
        mesh.from_pydata(verts, [], faces)
        obj = bpy.data.objects.new("cloth", mesh)
        bpy.context.collection.objects.link(obj)
        for m in (red, white, pink):
            obj.data.materials.append(m)
        for p, s in zip(obj.data.polygons, slot):
            p.material_index, p.use_smooth = s, True
        lathe([(0, 0), (0.5, 0.0), (0.45, 0.08), (0.09, 0.14), (0.09, 1.5)], material("leg", "#4a2a18", rough=0.5), 32)
        if candle:
            lathe([(0, 0), (0.15, 0), (0.17, 0.05), (0.17, 0.30), (0.15, 0.30), (0.14, 0.06), (0, 0.06)], material("jar", "#ffcf7a", rough=0.1, emit=2.5), 24, location=(0.1, 0, 1.56))
            wine = material("wine", "#2f4a2c", rough=0.1, coat=1)
            lathe([(0, 0), (0.13, 0), (0.14, 0.05), (0.14, 0.45), (0.05, 0.62), (0.05, 0.82), (0, 0.82)], wine, 24, location=(-0.35, 0.25, 1.56))
            plate = material("plate", "#fffaf0", rough=0.2, coat=0.6)
            for x, y in ((0.55, -0.45), (-0.5, -0.5)):
                lathe([(0, 0.02), (0.22, 0.02), (0.34, 0.06), (0.35, 0.05), (0.24, 0)], plate, 32, location=(x, y, 1.56))
    return group(build, at, (0, 0, turn), scale)


def lamp(at, r=0.42, energy=60, colour="#ffd08a"):
    shade = material("shade", "#26352d", rough=0.4, coat=0.4)
    x, y, z = at
    lathe([(0.08, 0.42), (0.14, 0.36), (r, 0.02), (r + 0.03, 0.0), (r * 0.9, 0.03), (0.1, 0.32)], shade, 40, location=at)
    ball((x, y, z + 0.02), 0.16, material("bulb", "#ffe3a6", emit=14), 20)
    tube([(x, y, z + 0.4), (x, y, z + 6)], 0.018, shade)
    light = bpy.data.lights.new("lamp", "POINT")
    light.energy, light.color, light.shadow_soft_size = energy, srgb(colour)[:3], 0.25
    o = bpy.data.objects.new("lamp", light)
    bpy.context.collection.objects.link(o)
    o.location = (x, y, z - 0.15)


def light_string(a, b, n=9, sag=0.6):
    a, b = Vector(a), Vector(b)
    pts = [a.lerp(b, i / 16) - Vector((0, 0, sag * 4 * (i / 16) * (1 - i / 16))) for i in range(17)]
    tube(pts, 0.018, material("cable", "#2c241d", rough=0.7))
    bulb = material("bulb", "#ffdf9a", emit=9)
    for i in range(1, n):
        t = i / n
        p = a.lerp(b, t) - Vector((0, 0, sag * 4 * t * (1 - t) + 0.10))
        ball(p, 0.075, bulb, 16)


def focus(cam, distance, fstop):
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = distance
    cam.data.dof.aperture_fstop = fstop


def sun(rotation, energy, colour="#fff0d6", angle=3):
    data = bpy.data.lights.new("sun", "SUN")
    data.energy, data.color, data.angle = energy, srgb(colour)[:3], math.radians(angle)
    obj = bpy.data.objects.new("sun", data)
    bpy.context.collection.objects.link(obj)
    obj.rotation_euler = rotation
    return obj


# ------------------------------------------------------------ the table

def superellipse(a, b, n=2.6, steps=160):
    pts = []
    for i in range(steps):
        t = TAU * i / steps
        c, s = math.cos(t), math.sin(t)
        pts.append((math.copysign(abs(c) ** (2 / n), c) * a, math.copysign(abs(s) ** (2 / n), s) * b))
    return pts


def rim(a, b, n, profile, mat, z=0.0, steps=220):
    """Sweeps (outward, height) points around an oval."""
    verts, faces = [], []
    base = superellipse(a, b, n, steps)
    for i, (x, y) in enumerate(base):
        x0, y0 = base[i - 1]
        x1, y1 = base[(i + 1) % steps]
        normal = Vector((y1 - y0, -(x1 - x0), 0)).normalized()
        for out, h in profile:
            verts.append((x + normal.x * out, y + normal.y * out, z + h))
    m = len(profile)
    for i in range(steps):
        k = (i + 1) % steps
        for j in range(m - 1):
            faces.append((i * m + j, k * m + j, k * m + j + 1, i * m + j + 1))
    mesh = bpy.data.meshes.new("rim")
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("rim", mesh)
    bpy.context.collection.objects.link(obj)
    smooth(obj, 1)
    give(obj, mat)
    return obj


def ring_wood(name, light="#9a5a2c", dark="#6b3a1a"):
    """Wood whose grain follows the oval of the table."""
    def build(nodes, links, coords):
        sep = nodes.new("ShaderNodeSeparateXYZ")
        links.new(coords.outputs["Object"], sep.inputs[0])
        angle = nodes.new("ShaderNodeMath")
        angle.operation = "ARCTAN2"
        links.new(sep.outputs["Y"], angle.inputs[0])
        links.new(sep.outputs["X"], angle.inputs[1])
        length = nodes.new("ShaderNodeVectorMath")
        length.operation = "LENGTH"
        links.new(coords.outputs["Object"], length.inputs[0])
        comb = nodes.new("ShaderNodeCombineXYZ")
        a, r = nodes.new("ShaderNodeMath"), nodes.new("ShaderNodeMath")
        a.operation = r.operation = "MULTIPLY"
        a.inputs[1].default_value, r.inputs[1].default_value = 2.2, 5.0
        links.new(angle.outputs[0], a.inputs[0])
        links.new(length.outputs["Value"], r.inputs[0])
        links.new(a.outputs[0], comb.inputs[0])
        links.new(r.outputs[0], comb.inputs[1])
        links.new(sep.outputs["Z"], comb.inputs[2])
        n = nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Distortion"].default_value = 1.7, 8, 0.8
        links.new(comb.outputs[0], n.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.32, 0.66
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = srgb(dark), srgb(light)
        links.new(n.outputs["Fac"], ramp.inputs[0])
        return ramp.outputs[0], n.outputs["Fac"]
    return textured(name, build, 0.34, 0.10, 0.02, 0.55)


FLOOR = -1.5


def table_scene(width, height, samples, a, b, back, horizon):
    """The big oval table fills the picture; behind it, out of focus, the restaurant."""
    reset(width, samples, transparent=False, size_y=height)
    set_world("#ffdcae", 0.42)
    wood = ring_wood("rim wood")
    top = extrude_outline(superellipse(a, b), 0.20, felt(), 0.02, location=(0, 0, -0.10))
    profile = [(-0.10, -0.12), (-0.05, 0.02), (0.02, 0.10), (0.12, 0.145), (0.34, 0.16), (0.56, 0.145), (0.68, 0.09), (0.74, 0.0), (0.74, -0.16), (0.66, -0.30), (0.40, -0.40)]
    rim(a, b, 2.6, profile, wood)
    inlay = material("inlay", "#e0a94a", rough=0.3, metal=0.5, coat=0.5)
    rim(a, b, 2.6, [(0.30, 0.160), (0.315, 0.172), (0.345, 0.172), (0.36, 0.160)], inlay)
    stitch = material("stitch", "#7fb08a", rough=0.8)
    pts = superellipse(a - 0.24, b - 0.24, 2.6, 240)
    for i in range(0, 240, 2):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % 240]
        tube([(x0, y0, 0.008), (x1, y1, 0.008)], 0.010, stitch, bevel=2)

    # The room
    floor = planks("floor", "#8a5a34", "#66401f", 0.7, "y", 0.55, 0.2)
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 10, FLOOR))
    give(bpy.context.object, floor)
    y = back
    wall = plaster("wall", "#f0cf9c", "#e0b67c")
    rounded_box((60, 0.4, 14), 0.02, wall, (0, y + 3.2, 3.5))
    dado = planks("dado", "#7a4524", "#5a3018", 0.8, "z", 0.5, 0.2)
    rounded_box((60, 0.2, 2.6), 0.03, material("dado", "#6d3f22", rough=0.5, coat=0.2, vary=0.5, vary_scale=1.5), (0, y + 2.9, FLOOR + 1.3))
    for i, x in enumerate((-9.6, -5.0, 0.0, 5.0)):
        group(lambda i=i: window((0, 0, 0), 2.1, 3.6, "#4a6d52", "#ffcf8e", 1.7, box=i % 2 == 0, seed=i * 5), (x, y + 2.9, 3.4))
    oven((a * 0.86, y + 2.0, FLOOR), 0.98, math.radians(-14))
    for i, (x, dy, t) in enumerate(((-a * 1.04, 0.6, 0.2), (-a * 0.56, 2.2, -0.1), (-a * 0.02, 1.7, 0.3), (a * 0.44, 2.4, 0.1))):
        dining_table((x, y + dy - 0.9, FLOOR), 1.0, t)
        chair((x - 1.55, y + dy - 0.7, FLOOR), math.radians(80), 1.0)
        chair((x + 1.50, y + dy - 1.0, FLOOR), math.radians(-100), 1.0)
        chair((x + 0.1, y + dy + 0.7, FLOOR), math.radians(4), 1.0)
    for i, (x, dy) in enumerate(((-a * 1.40, 1.0), (-a * 0.80, 2.4), (a * 0.21, 2.5), (a * 0.62, 1.4), (a * 1.32, 1.6))):
        lathe([(0, 0), (0.6, 0), (0.8, 1.1), (0.86, 1.2), (0, 1.1)], material("pot", "#c46a3e", rough=0.7), 32, location=(x, y + dy, FLOOR), scale=0.62)
        bush((x, y + dy, FLOOR + 1.45), 0.80, 80, i + 3, leaf=0.42, squash=1.2)
    for x in (-8.5, -4.2, 0.2, 4.6, 9.0):
        lamp((x, y + 1.0, 4.3), 0.55, 130)
    light_string((-14, y + 1.6, 5.6), (0, y + 1.6, 5.8), 14, 0.7)
    light_string((0, y + 1.6, 5.8), (14, y + 1.6, 5.6), 14, 0.7)

    area("over", (0, -1.5, 9), (0, 0, 0), 9.0, 950, "#fff0d8")
    area("side", (-9, -5, 6), (0, 0, 0), 5.0, 420, "#ffe2bc")
    area("room", (0, y - 1, 7.5), (0, y + 3, 0), 6.0, 520, "#ffd6a0")
    return horizon


def shot(width, height, samples, a, b, back, elevation, distance, target_y, lens, name):
    table_scene(width, height, samples, a, b, back, 0)
    cam = camera(elevation, target=(0, target_y, 0), distance=distance, lens=lens)
    focus(cam, distance + 1.0, 0.20)
    render(name)


# The table for each shape of screen: (width, height, half length, half depth, wall, camera elevation, distance, target, lens)
TABLES = {
    "wide": (2400, 1110, 6.9, 4.3, 6.4, 35, 15.0, 0.75, 37),
    "standard": (2200, 1375, 6.3, 5.0, 7.2, 36, 14.2, 0.55, 37),
    "tall": (1800, 1350, 5.7, 5.6, 7.8, 37, 14.0, 0.45, 37),
}


# ------------------------------------------------------------ the prep board

def board():
    """Parchment with flour on a round board; the pizza is laid on it by the client at the same angle and scale."""
    wood = planks("board", "#d39a5c", "#a96c34", 0.42, "x", 0.5, 0.2)
    disc = lathe([(0, 0.0), (1.60, 0.0), (1.66, -0.03), (1.66, -0.12), (1.60, -0.15), (0, -0.15)], wood, 128, location=(0, 0, 0))
    # The handle ends round, with a hole to hang it up, inside the picture.
    rounded_box((0.34, 0.40, 0.14), 0.05, wood, (1.66, 0, -0.075))
    lathe([(0, 0.0), (0.16, 0.0), (0.20, -0.04), (0.20, -0.10), (0.16, -0.14), (0, -0.14)], wood, 64, location=(1.79, 0, -0.005))
    lathe([(0, 0.0), (0.062, 0.0), (0.066, -0.01), (0, -0.01)], material("hole", "#4a2a12", rough=0.9), 32, location=(1.84, 0, -0.002))
    paper = material("paper", "#f7ead0", rough=0.9, vary=0.5, vary_scale=3, vary_colour="#efdcb6", bump=0.35, bump_scale=7)
    n = 40
    verts, faces = [], []
    for j in range(n + 1):
        for i in range(n + 1):
            u, v = i / n * 2 - 1, j / n * 2 - 1
            x, y = u * 1.26, v * 1.26
            edge = max(abs(u), abs(v))
            z = 0.012 + 0.05 * max(0, edge - 0.86) / 0.14 * (0.6 + noise.noise(Vector((x * 2, y * 2, 1)))) + 0.008 * noise.noise(Vector((x * 4, y * 4, 0)))
            verts.append((x + 0.02 * noise.noise(Vector((y * 3, 0, 1))), y + 0.02 * noise.noise(Vector((x * 3, 1, 0))), z))
    for j in range(n):
        for i in range(n):
            faces.append((j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i))
    mesh = bpy.data.meshes.new("paper")
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new("paper", mesh)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = (0, 0, math.radians(13))
    o.modifiers.new("s", "SOLIDIFY").thickness = 0.012
    smooth(o, 1)
    give(o, paper)
    dust = material("flour", "#fffdf6", rough=1.0)
    rng = random.Random(12)
    for i in range(1500):
        a, r = rng.random() * TAU, 0.95 + abs(rng.gauss(0, 0.26))
        if r > 1.62:
            continue
        s = abs(rng.gauss(0, 0.0062)) + 0.002
        ball((math.cos(a) * r, math.sin(a) * r, 0.022 if r < 1.18 else 0.004), (s * rng.uniform(1, 2.4), s * rng.uniform(1, 2.0), s * 0.3), dust, 8)


# ------------------------------------------------------------ the street

def house(at, w, h, d, colour, dark, roof="#c8683f", turn=0.0, rows=2, cols=2, shutters="#3f7a57", seed=1, detail=True, awn=False):
    def build():
        rounded_box((w, d, h), 0.03, plaster("plaster", colour, dark), (0, 0, h / 2))
        tile = material("roof", roof, rough=0.8, vary=0.6, vary_scale=5, vary_colour="#a84f2c")
        for s in (-1, 1):
            rounded_box((w + 0.5, d / 2 / math.cos(0.42) + 0.4, 0.14), 0.05, tile, (0, s * d / 4 + s * 0.05, h + d / 4 * math.tan(0.42) + 0.02), (-s * 0.42, 0, 0))
        n = int(w / 0.34)
        for i in range(n):
            x = -w / 2 - 0.1 + (w + 0.2) * (i + 0.5) / n
            tube([(x, -d / 2 - 0.30, h - 0.12), (x, 0, h + d / 2 * math.tan(0.42) + 0.08)], 0.075, tile, bevel=3)
        if detail:
            for r in range(rows):
                for c in range(cols):
                    x = (c - (cols - 1) / 2) * w / cols
                    z = h * (0.42 + 0.40 * r / max(1, rows - 1)) if rows > 1 else h * 0.62
                    window((x, -d / 2 - 0.05, z), 0.80, 1.15, shutters, "#8fb7c4" if (r + c + seed) % 3 else "#ffd58c", 0.25 if (r + c + seed) % 3 else 1.2, box=(r + c + seed) % 2 == 0, seed=seed + r * 3 + c)
        else:
            dark_pane = material("pane", "#7c8f8a", rough=0.4)
            for r in range(rows):
                for c in range(cols):
                    x = (c - (cols - 1) / 2) * w / cols
                    rounded_box((w * 0.13, 0.05, h * 0.13), 0.01, dark_pane, (x, -d / 2 - 0.01, h * (0.40 + 0.40 * r / max(1, rows - 1))))
        if awn:
            group(lambda: awning(w * 0.92, 1.5, 0, 0, 9, drop=0.7), (0, -d / 2, h * 0.40))
    return group(build, at, (0, 0, turn))


def cypress(at, h=3.0, r=0.42, seed=1):
    o = lathe([(0, 0), (r * 0.5, 0.05 * h), (r, 0.25 * h), (r * 0.85, 0.55 * h), (r * 0.4, 0.85 * h), (0, h)], material("cypress", "#3d6b3c", rough=0.9, vary=0.6, vary_scale=3, vary_colour="#558a48", bump=0.6, bump_scale=9), 28, location=at)
    wobble(o, 0.10, 2.2, seed)


def street(width, height, samples):
    reset(width, samples, transparent=False, size_y=height)
    tree = bpy.context.scene.world.node_tree
    coords, sep, ramp = tree.nodes.new("ShaderNodeTexCoord"), tree.nodes.new("ShaderNodeSeparateXYZ"), tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.04, 0.26
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = srgb("#d8f0fa"), srgb("#4aa8e6")
    tree.links.new(coords.outputs["Generated"], sep.inputs[0])
    tree.links.new(sep.outputs["Z"], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], tree.nodes["Background"].inputs[0])
    tree.nodes["Background"].inputs[1].default_value = 1.0
    sun((math.radians(46), math.radians(-14), math.radians(34)), 4.4, "#ffeac6", 4)

    # Ground, hills and the old town on the hill.
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 14, 0))
    give(bpy.context.object, cobbles("cobbles"))
    for x, y, r, c in ((-14, 62, 22, "#8fae62"), (16, 70, 28, "#7f9f5a"), (2, 58, 15, "#9bb86a")):
        ball((x, y, -7), (r, r * 0.6, r * 0.62 + 4), material("hill", c, rough=1, vary=0.6, vary_scale=6, vary_colour="#6d9150"), 48)
    rng = random.Random(7)
    tones = (("#f3cf94", "#e2b672"), ("#efb98a", "#dc9c66"), ("#f7e0b4", "#e9c88e"), ("#e8a878", "#d48c58"))
    for i in range(15):
        a = -0.65 + 1.3 * i / 14
        x, z = 3 + math.sin(a) * 13, 5.2 + math.cos(a * 1.5) * 2.6 + rng.uniform(-0.9, 0.9)
        t = tones[i % 4]
        house((x, 50 + rng.uniform(-3, 3), z - 2), rng.uniform(1.8, 2.8), rng.uniform(2.8, 4.4), 2.2, t[0], t[1], turn=rng.uniform(-0.3, 0.3), rows=2, cols=3, detail=False)
    group(lambda: (rounded_box((1.7, 1.7, 7.0), 0.03, plaster("tower", "#f0cc92", "#dcae6c"), (0, 0, 3.5)), tapered([(-1.1, -1.1), (1.1, -1.1), (1.1, 1.1), (-1.1, 1.1)], 7.0, 8.3, material("roof", "#c8683f", rough=0.8), 0.02), rounded_box((0.6, 0.1, 1.0), 0.02, material("bell", "#5c4a3a"), (0, -0.86, 6.0))), (4.6, 50, 5.6))
    for x, y, z, h in ((-7, 46, 1.0, 5.2), (-5.2, 47, 1.6, 4.4), (11.5, 47, 1.2, 5.6), (13.2, 48, 1.0, 4.6), (0, 45, 1.4, 4.4), (8, 45, 1.2, 4.0)):
        cypress((x, y, z), h, 0.75, x)

    # Houses along both sides.
    house((-9.6, 15, 0), 6.5, 9.0, 8, "#f2c98e", "#e3b06a", turn=math.radians(64), rows=2, cols=2, seed=3, shutters="#4b8a68")
    house((-9.4, 25, 0), 6.5, 8.2, 7, "#ee9f6e", "#dc8450", turn=math.radians(68), rows=2, cols=2, seed=2, shutters="#3d6f86")
    house((10.6, 13.0, 0), 7.0, 9.4, 8, "#f6dca6", "#e8c281", turn=math.radians(-60), rows=2, cols=2, seed=4, shutters="#3f7a57", awn=True)
    house((10.4, 23.5, 0), 6.5, 8.0, 7, "#e98f6c", "#d6764e", turn=math.radians(-66), rows=2, cols=2, seed=6, shutters="#4b7f8a", awn=True)
    house((7.4, 34, 0), 6.0, 6.8, 6, "#f4d49a", "#e4b974", turn=math.radians(-30), rows=2, cols=2, seed=9, shutters="#6b8a4b")
    house((-7.2, 35, 0), 6.0, 7.2, 6, "#f7e2b8", "#eacb92", turn=math.radians(30), rows=2, cols=2, seed=8, shutters="#a8553a")

    # Our own corner: brick wall with the oven on the left.
    wall = bricks("wall", "#c77a52", "#a85a38", "#e6c69e", 1.0, (0.62, 0.26))
    group(lambda: rounded_box((7.5, 0.6, 10), 0.03, wall, (0, 0, 5)), (-7.7, 7.6, 0), (0, 0, math.radians(38)))
    oven((-5.3, 6.6, 0), 1.0, math.radians(24))
    vine([(-9.0, 5.6, 6.4), (-7.6, 6.3, 6.1), (-6.2, 7.2, 6.3), (-4.9, 8.2, 6.0), (-4.7, 8.3, 4.8)], 4, 0.42, 22, size=0.46)
    group(lambda: awning(4.6, 1.7, 0, 0, 9, drop=0.8), (-3.9, 10.2, 5.4), (0, 0, math.radians(40)))
    lamp((-3.0, 6.6, 5.6), 0.42, 40)
    vine([(9.0, 4.6, 7.4), (7.8, 5.6, 6.6), (7.2, 6.8, 5.6), (7.4, 7.0, 4.2)], 9, 0.5, 26, size=0.46)
    light_string((-6.0, 9.0, 6.6), (7.2, 10.0, 6.9), 15, 1.0)
    light_string((-5.6, 16.0, 7.2), (6.8, 17.0, 7.2), 14, 1.0)

    for x, y, t in ((3.9, 10.2, 0.25), (6.2, 13.6, -0.15), (-1.9, 14.5, 0.1), (3.0, 18.5, 0.3)):
        dining_table((x, y, 0), 0.95, t)
        chair((x - 1.55, y - 0.2, 0), math.radians(80), 0.95)
        chair((x + 1.50, y - 0.1, 0), math.radians(-95), 0.95)
        chair((x + 0.1, y + 1.5, 0), math.radians(5), 0.95)
    for x, y, s, bl in ((-2.6, 9.4, 0.62, "#e2323a"), (6.9, 8.6, 0.72, None), (5.9, 8.2, 0.5, "#f28fb0"), (-3.4, 11.4, 0.7, None), (8.0, 10.6, 0.8, "#e2323a")):
        lathe([(0, 0), (0.62 * s, 0), (0.80 * s, 1.0 * s), (0.88 * s, 1.1 * s), (0, 1.0 * s)], material("pot", "#c8643a", rough=0.7), 32, location=(x, y, 0))
        bush((x, y, 1.75 * s), 0.95 * s, 70, int(x * 7) % 11, blooms=bl)
    # The blackboard
    def easel():
        wood = material("easel", "#8a5a30", rough=0.6)
        rounded_box((1.5, 0.10, 2.2), 0.04, wood, (0, 0, 1.45), (math.radians(-10), 0, 0))
        rounded_box((1.26, 0.06, 1.92), 0.02, material("slate", "#2f3a36", rough=0.9), (0, -0.06, 1.47), (math.radians(-10), 0, 0))
        chalk = material("chalk", "#f6f1e4", rough=1, emit=0.2)
        o = lambda x, z: (x, -0.10 - (z - 1.47) * math.tan(math.radians(-10)) * 1.0 + 0.0, z)
        tri = [o(-0.42, 1.85), o(0.42, 1.85), o(0.0, 1.0), o(-0.42, 1.85)]
        for p, q in zip(tri, tri[1:]):
            tube([p, q], 0.022, chalk)
        tube([o(-0.46, 1.90), o(-0.22, 1.99), o(0.22, 1.99), o(0.46, 1.90)], 0.035, chalk)
        for x, z in ((-0.14, 1.66), (0.15, 1.60), (0.0, 1.34)):
            tube([(o(x, z)[0] + math.cos(TAU * i / 12) * 0.075, o(x, z)[1], z + math.sin(TAU * i / 12) * 0.075) for i in range(12)], 0.016, chalk, cyclic=True)
        for x in (-0.5, 0.5):
            tube([(x, 0.1, 2.4), (x, 0.75, 0)], 0.04, wood)
            tube([(x * 1.25, -0.05, 0.4), (x * 1.25, -0.18, 0)], 0.045, wood)
    group(easel, (5.55, 6.0, 0), (0, 0, math.radians(-22)), 1.15)

    # The counter in front of everything, with a real pizza.
    marble = material("marble", "#f1e6d6", rough=0.28, coat=0.6, vary=0.6, vary_scale=1.1, vary_colour="#d9c6ae")
    rounded_box((26, 3.6, 0.5), 0.10, marble, (0, -0.6, 2.05))

    def the_pizza():
        golden = pizza.crust(True)
        for slot in golden.material_slots:
            for node in slot.material.node_tree.nodes:
                if node.type == "VALTORGB":
                    for stop in node.color_ramp.elements:
                        stop.color = [min(1, c * k) for c, k in zip(stop.color[:3], (1.65, 1.75, 1.7))] + [1]
        pizza.sauce_disc()
        pizza.melted()
        slab = planks("peel", "#b87a42", "#8f5628", 0.5, "x", 0.5, 0.25)
        lathe([(0, 0.0), (1.42, 0.0), (1.48, -0.03), (1.48, -0.12), (1.42, -0.15), (0, -0.15)], slab, 96, location=(0, 0, -0.02))
        rounded_box((1.3, 0.40, 0.13), 0.06, slab, (1.95, -0.25, -0.09), (0, 0, math.radians(-8)))
        green = material("basil", "#3f9440", rough=0.4, coat=0.35, sss=0.1, sss_colour="#9ddc5a")
        for k, a in enumerate((0.4, 1.7, 2.9, 4.3, 5.4)):
            ingredients.leaf(green, 0.52, 0.20, 0.12, (math.cos(a) * 0.03, math.sin(a) * 0.03, 0.17), (0.34, 0, a), 0.014)
        red = material("tomato", "#e2331f", rough=0.18, coat=0.9)
        for a, r in ((0.9, 0.62), (2.3, 0.66), (3.7, 0.60), (5.1, 0.64), (0.0, 0.40), (3.1, 0.36)):
            ball((math.cos(a) * r, math.sin(a) * r, 0.14), (0.13, 0.13, 0.05), red, 28)
    group(the_pizza, (-2.72, -0.95, 2.47), (0, 0, math.radians(-14)), 1.22)
    group(oil_bottle, (-4.92, 0.15, 2.30), scale=0.92)
    group(flour, (-5.0, -1.45, 2.30), scale=0.66)
    group(cheese_wedge, (-1.05, -1.75, 2.30), (0, 0, math.radians(30)), 0.42)
    group(tomatoes, (4.55, -1.1, 2.30), scale=0.66)
    group(lambda: basil_plant(), (5.3, 0.1, 2.30), scale=0.86)
    group(lambda: basil_plant(seed=8), (-6.3, 0.2, 2.30), scale=0.9)
    area("front", (-2, -7, 7), (0, 0, 2), 5.0, 520, "#fff0d8")
    cam = camera(9, target=(0, 3.0, 3.30), distance=11.4, lens=30)
    focus(cam, 8.6, 0.9)
    render("scenes/street.png")


def main():
    a = args()
    quick = "--quick" in a
    wanted = [n for n in a if not n.startswith("--")]
    for name, (w, h, *rest) in TABLES.items():
        if not wanted or name in wanted or "tables" in wanted:
            shot(w // 4 if quick else w, h // 4 if quick else h, 40 if quick else 130, *rest, f"scenes/table-{name}.png")
    if not wanted or "street" in wanted:
        street(600 if quick else 2400, 300 if quick else 1200, 40 if quick else 160)
    if not wanted or "board" in wanted:
        reset(400 if quick else 1280, 24 if quick else 110, size_y=294 if quick else 940)
        board()
        studio(1.25)
        shadow_catcher(-0.151)
        camera(ELEVATION, 4.1, (0.08, 0, -0.05))
        render("scenes/board.png")


if __name__ == "__main__":
    main()
