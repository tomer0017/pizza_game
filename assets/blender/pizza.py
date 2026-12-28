"""The pizza, in layers. Every layer and every piece of topping shares one camera and one light, so the client can
stack them in any combination. `-- layers`, `-- pieces` or names choose what to render."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

# 1280 px for 2.4 units: 533 px per unit. The pizza has radius 1.
WIDTH, HEIGHT, SPAN = 1280, 940, 2.4
PIECE_PX, PIECE_SPAN = 256, 0.48


def crust_radius(a):
    return 1 + 0.014 * math.sin(a * 3 + 0.8) + 0.006 * math.sin(a * 5 + 2.0)


def crust(baked):
    """A disc with a puffy rim. Baked crusts are golden with dark blisters."""
    steps, rings = 220, []
    top = [(0.0, 0.055), (0.30, 0.055), (0.55, 0.056), (0.74, 0.060), (0.80, 0.070), (0.845, 0.115), (0.90, 0.155), (0.95, 0.150), (0.985, 0.110), (1.0, 0.060), (0.985, 0.018), (0.93, 0.0), (0.0, 0.0)]
    height = 1.18 if baked else 0.86
    verts, faces = [], []
    for r, z in top:
        for i in range(steps):
            a = TAU * i / steps
            k = crust_radius(a) if r > 0.5 else 1
            x, y = math.cos(a) * r * k, math.sin(a) * r * k
            puff = 0
            if r > 0.82 and z > 0.05:
                n = noise.noise(Vector((math.cos(a) * 3.1, math.sin(a) * 3.1, 2.0)))
                n2 = noise.noise(Vector((math.cos(a) * 8.0, math.sin(a) * 8.0, r * 6)))
                puff = (0.050 * n + 0.014 * n2) * (1 if baked else 0.45)
            verts.append((x, y, z * height + puff))
    m = len(top)
    for j in range(m - 1):
        for i in range(steps):
            k = (i + 1) % steps
            faces.append((j * steps + i, (j + 1) * steps + i, (j + 1) * steps + k, j * steps + k))
    mesh = bpy.data.meshes.new("crust")
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("crust", mesh)
    bpy.context.collection.objects.link(obj)
    smooth(obj, 1)

    mat = bpy.data.materials.new("crust")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.6
    bsdf.inputs["Subsurface Weight"].default_value = 0.25
    bsdf.inputs["Subsurface Scale"].default_value = 0.05
    bsdf.inputs["Subsurface Radius"].default_value = (1, 0.5, 0.25)
    geo = nodes.new("ShaderNodeNewGeometry")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geo.outputs["Position"], sep.inputs[0])
    ramp = nodes.new("ShaderNodeValToRGB")
    span = nodes.new("ShaderNodeMapRange")
    span.inputs["From Min"].default_value, span.inputs["From Max"].default_value = 0.0, 0.21
    links.new(sep.outputs["Z"], span.inputs["Value"])
    noise_tex = nodes.new("ShaderNodeTexNoise")
    noise_tex.inputs["Scale"].default_value = 5
    noise_tex.inputs["Detail"].default_value = 5
    links.new(geo.outputs["Position"], noise_tex.inputs["Vector"])
    warp = nodes.new("ShaderNodeMath")
    warp.operation = "MULTIPLY_ADD"
    warp.inputs[1].default_value, warp.inputs[2].default_value = 0.55, -0.27
    links.new(noise_tex.outputs["Fac"], warp.inputs[0])
    total = nodes.new("ShaderNodeMath")
    links.new(span.outputs["Result"], total.inputs[0])
    links.new(warp.outputs[0], total.inputs[1])
    links.new(total.outputs[0], ramp.inputs["Fac"])
    e = ramp.color_ramp.elements
    if baked:
        e[0].position, e[0].color = 0.05, srgb("#f3c983")
        e[1].position, e[1].color = 1.0, srgb("#a85418")
        for pos, col in ((0.40, "#eeb260"), (0.66, "#dd8f38"), (0.85, "#c46f22")):
            el = e.new(pos)
            el.color = srgb(col)
    else:
        e[0].position, e[0].color = 0.05, srgb("#f3dcb2")
        e[1].position, e[1].color = 1.0, srgb("#fff2d8")
    colour = ramp.outputs["Color"]
    if baked:
        # Blisters from the hot oven, only on the rim.
        spots = nodes.new("ShaderNodeTexNoise")
        spots.inputs["Scale"].default_value = 11
        spots.inputs["Detail"].default_value = 3
        links.new(geo.outputs["Position"], spots.inputs["Vector"])
        cut = nodes.new("ShaderNodeMapRange")
        cut.inputs["From Min"].default_value, cut.inputs["From Max"].default_value = 0.60, 0.70
        links.new(spots.outputs["Fac"], cut.inputs["Value"])
        high = nodes.new("ShaderNodeMapRange")
        high.inputs["From Min"].default_value, high.inputs["From Max"].default_value = 0.10, 0.17
        links.new(sep.outputs["Z"], high.inputs["Value"])
        both = nodes.new("ShaderNodeMath")
        both.operation = "MULTIPLY"
        links.new(cut.outputs["Result"], both.inputs[0])
        links.new(high.outputs["Result"], both.inputs[1])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        links.new(both.outputs[0], mix.inputs["Factor"])
        links.new(colour, mix.inputs[6])
        mix.inputs[7].default_value = srgb("#5d2a10")
        colour = mix.outputs[2]
    links.new(colour, bsdf.inputs["Base Color"])
    bump_tex = nodes.new("ShaderNodeTexNoise")
    bump_tex.inputs["Scale"].default_value = 26
    links.new(geo.outputs["Position"], bump_tex.inputs["Vector"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.35, 0.012
    links.new(bump_tex.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    give(obj, mat)
    return obj


def sauce_disc():
    """Tomato sauce spread with a ladle: a ragged edge and a soft spiral."""
    rings, steps = 60, 240
    verts, faces = [(0, 0, 0.074)], []
    for j in range(1, rings + 1):
        t = j / rings
        for i in range(steps):
            a = TAU * i / steps
            edge = 0.815 + 0.020 * math.sin(a * 5 + 1) + 0.014 * math.sin(a * 11 + 3) + 0.009 * math.sin(a * 23)
            r = t * edge
            swirl = 0.008 * math.sin(r * 30 - a * 1.0 + 0.6 * math.sin(a * 2))
            lumps = 0.012 * noise.noise(Vector((math.cos(a) * r * 9, math.sin(a) * r * 9, 1)))
            z = 0.074 + (swirl + lumps) * min(1, (1 - t) * 8 + 0.15)
            if t > 0.965:
                z -= 0.018 * ((t - 0.965) / 0.035) ** 2
            verts.append((math.cos(a) * r, math.sin(a) * r, z))
    for i in range(steps):
        faces.append((0, 1 + i, 1 + (i + 1) % steps))
    for j in range(rings - 1):
        for i in range(steps):
            k = (i + 1) % steps
            a, b = 1 + j * steps, 1 + (j + 1) * steps
            faces.append((a + i, b + i, b + k, a + k))
    mesh = bpy.data.meshes.new("sauce")
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("sauce", mesh)
    bpy.context.collection.objects.link(obj)
    smooth(obj)
    give(obj, material("sauce", "#d5230f", rough=0.22, sss=0.18, sss_colour="#ff3a10", sss_radius=0.05, coat=0.55, vary=0.6, vary_scale=7, vary_colour="#ef4a1e", bump=0.3, bump_scale=30))
    return obj


def strands(count, seed, radius=0.80):
    """Freshly grated yellow cheese."""
    mats = [material(f"strand{i}", c, rough=0.42, sss=0.3, sss_colour="#ffb040", sss_radius=0.03, coat=0.1) for i, c in enumerate(("#ffcf55", "#ffdc7a", "#ffc038"))]
    rng = random.Random(seed)
    objs = []
    for i in range(count):
        r, a = radius * math.sqrt(rng.random()), rng.random() * TAU
        x, y = math.cos(a) * r, math.sin(a) * r
        length, turn, bend = rng.uniform(0.05, 0.12), rng.random() * TAU, rng.uniform(-0.03, 0.03)
        lift = 0.085 + rng.random() ** 2 * 0.055
        dx, dy = math.cos(turn) * length / 2, math.sin(turn) * length / 2
        nx, ny = -math.sin(turn) * bend, math.cos(turn) * bend
        pts = [(x - dx, y - dy, lift), (x - dx * 0.3 + nx, y - dy * 0.3 + ny, lift + 0.010), (x + dx * 0.3 + nx, y + dy * 0.3 + ny, lift + 0.010), (x + dx, y + dy, lift + rng.uniform(-0.012, 0.02))]
        objs.append(tube(pts, rng.uniform(0.0085, 0.0125), mats[i % 3], resolution=4, bevel=3))
    return objs


def melted():
    """Baked cheese: one soft sheet with holes that show the sauce, and golden spots."""
    rings, steps = 110, 360
    verts, faces = [], []
    keep = {}
    def height(x, y):
        r = math.hypot(x, y)
        n = noise.noise(Vector((x * 3.4 + 5, y * 3.4 - 2, 0.3)))
        n2 = noise.noise(Vector((x * 7.5 - 1, y * 7.5 + 4, 1.7)))
        edge = 0.765 + 0.035 * noise.noise(Vector((x * 5, y * 5, 8)))
        d = min(1, max(-1, (edge - r) / 0.10))
        hole = n * 0.75 + n2 * 0.45 + 0.30
        return min(d, hole * 3.4)
    for j in range(rings + 1):
        for i in range(steps):
            r, a = 0.82 * j / rings, TAU * i / steps
            x, y = math.cos(a) * r, math.sin(a) * r
            h = height(x, y)
            z = 0.066 + 0.042 * max(0, min(1, h)) ** 0.5 + 0.010 * noise.noise(Vector((x * 14, y * 14, 3))) * max(0, min(1, h))
            keep[(j, i)] = h > -0.02
            verts.append((x, y, z))
    for j in range(rings):
        for i in range(steps):
            k = (i + 1) % steps
            if keep[(j, i)] or keep[(j + 1, i)] or keep[(j, k)] or keep[(j + 1, k)]:
                faces.append((j * steps + i, (j + 1) * steps + i, (j + 1) * steps + k, j * steps + k))
    mesh = bpy.data.meshes.new("melted")
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("melted", mesh)
    bpy.context.collection.objects.link(obj)
    smooth(obj)
    mat = material("melted", "#ffc23a", rough=0.24, sss=0.35, sss_colour="#ff9a20", sss_radius=0.05, coat=0.4, vary=0.6, vary_scale=4.5, vary_colour="#ffe08a")
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    source = bsdf.inputs["Base Color"].links[0].from_socket
    geo = nodes.new("ShaderNodeNewGeometry")
    tex = nodes.new("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = 7.5
    links.new(geo.outputs["Position"], tex.inputs["Vector"])
    cut = nodes.new("ShaderNodeMapRange")
    cut.inputs["From Min"].default_value, cut.inputs["From Max"].default_value = 0.60, 0.76
    cut.inputs["To Max"].default_value = 0.85
    links.new(tex.outputs["Fac"], cut.inputs["Value"])
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    links.new(cut.outputs["Result"], mix.inputs["Factor"])
    links.new(source, mix.inputs[6])
    mix.inputs[7].default_value = srgb("#d26f1c")
    links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    give(obj, mat)
    return [obj]


def stage(quick, height=None):
    reset(WIDTH // 2 if quick else WIDTH, 24 if quick else 110, size_y=HEIGHT // 2 if quick else HEIGHT)
    camera(ELEVATION, SPAN, (0, 0, 0.03))
    studio()


def layers(quick):
    for baked in (False, True):
        stage(quick)
        crust(baked)
        shadow_catcher()
        render(f"pizza/crust-{'baked' if baked else 'raw'}.png")
        stage(quick)
        base = crust(baked)
        base.is_holdout = True
        sauce_disc()
        render(f"pizza/sauce-{'baked' if baked else 'raw'}.png")
        stage(quick)
        base = crust(baked)
        base.is_holdout = True
        # A dull copy of the sauce catches the shadows; a glossy one would also catch reflections.
        under = give(sauce_disc(), material("dull", "#d5230f", rough=1.0, spec=0.0))
        under.is_shadow_catcher = True
        if baked:
            melted()
        else:
            strands(620, 7)
        render(f"pizza/cheese-{'baked' if baked else 'raw'}.png")


# ---------------------------------------------------------------- pieces of topping

def ring(rx, ry, thick, tall, mat, inner=None, z=0.0, arc=1.0, wob=0.0, seed=0):
    """A flat band bent into a ring or an arc: onion, olive or chili."""
    n = 64
    verts, faces = [], []
    m = max(4, int(n * arc))
    profile = [(-0.5, 0.0), (-0.5, 0.7), (-0.3, 1.0), (0.3, 1.0), (0.5, 0.7), (0.5, 0.0)]
    closed = arc >= 1
    for i in range(m if closed else m + 1):
        a = TAU * arc * i / m
        k = 1 + wob * noise.noise(Vector((math.cos(a) * 1.5 + seed, math.sin(a) * 1.5, seed)))
        for px, pz in profile:
            verts.append((math.cos(a) * (rx * k + px * thick), math.sin(a) * (ry * k + px * thick), z + pz * tall))
    p = len(profile)
    for i in range(m):
        j = (i + 1) % m if closed else i + 1
        for q in range(p):
            r = (q + 1) % p
            faces.append((i * p + q, j * p + q, j * p + r, i * p + r))
    if not closed:
        faces.append(tuple(range(p)))
        faces.append(tuple(m * p + q for q in reversed(range(p))))
    mesh = bpy.data.meshes.new("ring")
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("ring", mesh)
    bpy.context.collection.objects.link(obj)
    smooth(obj, 1)
    if inner:
        obj.data.materials.append(mat)
        obj.data.materials.append(inner)
        for poly in obj.data.polygons:
            c = poly.center
            if math.hypot(c.x / rx, c.y / ry) < 1 - 0.12 * thick / rx or c.z > z + tall * 0.93:
                poly.material_index = 1
    else:
        give(obj, mat)
    return obj


def piece_onion(v):
    skin = material("p", "#a02a6c", rough=0.25, sss=0.2, sss_colour="#ff5aa8", sss_radius=0.03, coat=0.4)
    flesh = material("f", "#fbe3ee", rough=0.3, sss=0.4, sss_colour="#ff9cc8", sss_radius=0.03, coat=0.3)
    if v == 0:
        ring(0.135, 0.115, 0.030, 0.034, skin, flesh, wob=0.25, seed=1)
        ring(0.080, 0.066, 0.024, 0.030, skin, flesh, z=0.004, wob=0.25, seed=2)
    elif v == 1:
        ring(0.150, 0.105, 0.028, 0.034, skin, flesh, arc=0.62, wob=0.3, seed=3)
        ring(0.105, 0.072, 0.024, 0.030, skin, flesh, arc=0.62, wob=0.3, seed=4)
    elif v == 2:
        ring(0.125, 0.135, 0.028, 0.034, skin, flesh, wob=0.3, seed=5)
    else:
        a = ring(0.140, 0.100, 0.028, 0.034, skin, flesh, arc=0.55, wob=0.3, seed=6)
        a.rotation_euler.z = 2.4
        b = ring(0.095, 0.080, 0.024, 0.030, skin, flesh, wob=0.3, seed=7)
        b.location.x = 0.03


MUSHROOM = [(-0.055, -0.150), (-0.060, -0.100), (-0.048, -0.030), (-0.060, 0.000), (-0.110, -0.012), (-0.158, 0.000), (-0.172, 0.040), (-0.150, 0.092), (-0.095, 0.135), (0.0, 0.152),
            (0.095, 0.135), (0.150, 0.092), (0.172, 0.040), (0.158, 0.000), (0.110, -0.012), (0.060, 0.000), (0.048, -0.030), (0.060, -0.100), (0.055, -0.150), (0.0, -0.162)]


def piece_mushroom(v):
    body = material("m", "#f7e3c4", rough=0.42, sss=0.35, sss_colour="#ffc080", sss_radius=0.03, coat=0.15)
    edge = material("e", "#c39a6c", rough=0.5)
    gill = material("g", "#8a5e3c", rough=0.6)
    turn = (0.25, 1.9, 3.6, 5.2)[v]
    g = parent([], "g", (0, 0, 0), (math.radians((4, -5, 6, -3)[v]), math.radians((-5, 4, 3, 6)[v]), turn), (1.0, 0.94, 1.05, 0.9)[v])
    cap = [p for p in MUSHROOM]
    for o in (extrude_outline(cap, 0.040, edge, 0.012, location=(0, 0, 0.026)),
              extrude_outline([(x * 0.92, y * 0.94 + 0.002) for x, y in cap], 0.046, body, 0.010, location=(0, 0, 0.028))):
        o.parent = g
    for side in (-1, 1):
        o = tube([(side * 0.128, 0.018, 0.0515), (side * 0.112, 0.045, 0.0520), (side * 0.080, 0.050, 0.0520), (side * 0.052, 0.028, 0.0515)], 0.0085, gill, radii=[0.5, 1, 1, 0.5])
        o.parent = g


def piece_olive(v):
    black = material("o", "#191622", rough=0.13, coat=1.0)
    inner = material("i", "#4b3d4e", rough=0.3, coat=0.5)
    o = ring((0.082, 0.078, 0.086, 0.080)[v], (0.080, 0.086, 0.076, 0.082)[v], 0.062, 0.062, black, inner, wob=0.08, seed=v)
    o.rotation_euler = (math.radians((6, -10, 14, -4)[v]), math.radians((-8, 12, 4, -14)[v]), v)
    o.location.z = 0.012


def crumble(mat, loc, s, seed, rot):
    o = rounded_box((s, s * 0.86, s * 0.72), s * 0.12, mat, loc, rot, 3)
    sub = o.modifiers.new("s", "SUBSURF")
    sub.subdivision_type = "SIMPLE"
    sub.levels = sub.render_levels = 2
    o = to_mesh(o)
    wobble(o, s * 0.16, 1.9 / s * 0.5, seed)
    return o


def piece_feta(v):
    white = material("w", "#ffffff", rough=0.55, sss=0.4, sss_colour="#fff0d0", sss_radius=0.03, bump=0.2, bump_scale=20)
    sets = (((0, 0, 0.13, 0.3), (0.095, -0.055, 0.075, 1.2)), ((-0.03, 0.02, 0.12, 0.9), (0.085, 0.03, 0.095, 2.0), (0.01, -0.095, 0.06, 0.2)),
            ((0, 0, 0.145, 2.1),), ((-0.055, 0, 0.10, 0.5), (0.06, 0.015, 0.11, 1.4), (0.0, 0.10, 0.055, 0.7)))
    for i, (x, y, s, r) in enumerate(sets[v]):
        crumble(white, (x, y, s * 0.36), s, v * 5 + i, (0.06 * i, 0.05, r))


def piece_chili(v):
    red = material("c", "#dd1a12", rough=0.14, coat=0.9)
    pale = material("p", "#ff8466", rough=0.3, coat=0.4)
    seed_m = material("s", "#ffe6a0", rough=0.4)
    rng = random.Random(v)
    spots = (((0, 0, 1.0),), ((-0.055, 0.02, 0.85), (0.075, -0.03, 0.7)), ((0, 0, 1.1),), ((-0.06, -0.03, 0.78), (0.055, 0.045, 0.86)))[v]
    for i, (x, y, s) in enumerate(spots):
        o = ring(0.078 * s, 0.060 * s, 0.026 * s, 0.040, red, pale, wob=0.12, seed=v + i * 3)
        o.location = (x, y, 0.004)
        o.rotation_euler = (math.radians(rng.uniform(-10, 10)), math.radians(rng.uniform(-10, 10)), rng.random() * 3)
        for k in range(3):
            a = rng.random() * TAU
            ball((x + math.cos(a) * 0.030 * s, y + math.sin(a) * 0.022 * s, 0.018), (0.014, 0.010, 0.006), seed_m, 12, (0, 0, a))


def piece_pineapple(v):
    yellow = material("y", "#ffc21f", rough=0.28, sss=0.35, sss_colour="#ff9a10", sss_radius=0.04, coat=0.4, vary=0.5, vary_scale=14, vary_colour="#ffdc62")
    line = material("l", "#e8950f", rough=0.4)
    g = parent([], "g", (0, 0, 0), (0, 0, (0.3, 2.0, 3.7, 5.1)[v]), (1.0, 0.92, 1.04, 0.88)[v])
    pts = [(0.060 * math.cos(a), 0.060 * math.sin(a)) for a in [math.radians(d) for d in range(50, 131, 16)]]
    out = [(0.205 * math.cos(a), 0.205 * math.sin(a)) for a in [math.radians(d) for d in range(130, 49, -10)]]
    o = extrude_outline([(x, y - 0.13) for x, y in pts + out], 0.082, yellow, 0.016, location=(0, 0, 0.042))
    o.parent = g
    for d in (62, 76, 90, 104, 118):
        a = math.radians(d)
        t = tube([(0.085 * math.cos(a), 0.085 * math.sin(a) - 0.13, 0.083), (0.185 * math.cos(a), 0.185 * math.sin(a) - 0.13, 0.083)], 0.0045, line)
        t.parent = g


def piece_tuna(v):
    pink = material("t", "#eab48e", rough=0.5, sss=0.35, sss_colour="#ff8f60", sss_radius=0.03, vary=0.6, vary_scale=16, vary_colour="#f8d6bc")
    rng = random.Random(40 + v)
    for k in range((4, 3, 5, 4)[v]):
        n = 5
        x, y, turn = rng.uniform(-0.075, 0.075), rng.uniform(-0.055, 0.055), rng.uniform(-0.7, 0.7) + v
        for i in range(n):
            s = 0.060 - 0.006 * abs(i - 2)
            off = (i - 2) * 0.020
            o = ball((x + math.cos(turn) * off, y + math.sin(turn) * off, 0.026 + k * 0.014), (0.0135, s, 0.030), pink, 20, (rng.uniform(-0.15, 0.15), 0.35, turn))
            wobble(o, 0.18, 2, i + k)


def piece_artichoke(v):
    pale = material("a", "#d9d889", rough=0.38, sss=0.3, sss_colour="#e8ff80", sss_radius=0.03, coat=0.2, vary=0.5, vary_scale=12, vary_colour="#b9c766")
    green = material("g", "#93a84a", rough=0.42, sss=0.2, coat=0.2, vary=0.4, vary_colour="#b7c25f")
    g = parent([], "g", (0, 0, 0.03), (math.radians((6, -4, 3, 8)[v]), math.radians((-6, 5, 7, -4)[v]), (0.4, 2.2, 3.9, 5.5)[v]), (1, 0.93, 1.05, 0.9)[v])
    # A quarter of a heart: petals fan out from a solid base.
    base = ball((0, -0.085, 0.005), (0.060, 0.045, 0.040), pale, 24)
    base.parent = g
    for ring_i, (count, length, spread, mat, z) in enumerate(((7, 0.205, 66, green, 0.0), (6, 0.180, 48, pale, 0.014), (4, 0.150, 28, pale, 0.028))):
        for i in range(count):
            a = math.radians(-spread + 2 * spread * i / (count - 1))
            p = ball((math.sin(a) * length * 0.42, -0.085 + math.cos(a) * length * 0.52, z + 0.006 * (i % 2)), (0.031, length * 0.52, 0.0145), mat, 20, (0.05, 0, -a))
            p.parent = g


def piece_sweetpotato(v):
    orange = material("s", "#ff8a1c", rough=0.34, sss=0.35, sss_colour="#ff7010", sss_radius=0.04, coat=0.3, vary=0.4, vary_scale=12, vary_colour="#ffab48")
    skin = material("k", "#b04a24", rough=0.5)
    g = parent([], "g", (0, 0, 0.004), (math.radians((5, -6, 4, -5)[v]), math.radians((-6, 5, 6, -4)[v]), v * 1.7), (1, 0.9, 1.04, 0.95)[v])
    n = 40
    pts = [(math.cos(TAU * i / n) * (0.148 + 0.008 * math.sin(3 * TAU * i / n + v)), math.sin(TAU * i / n) * (0.126 + 0.007 * math.sin(2 * TAU * i / n + v))) for i in range(n)]
    for o in (extrude_outline(pts, 0.036, skin, 0.010, location=(0, 0, 0.020)), extrude_outline([(x * 0.93, y * 0.93) for x, y in pts], 0.041, orange, 0.008, location=(0, 0, 0.022)),
              tube([(x * 0.60, y * 0.60, 0.0425) for x, y in pts], 0.0035, material("l", "#e86f10", rough=0.4), cyclic=True)):
        o.parent = g


def piece_basil(v):
    green = material("b", "#3f9a2e", rough=0.32, sss=0.12, sss_colour="#a8f060", coat=0.35, vary=0.4, vary_scale=9, vary_colour="#62bb42")
    vein = material("v", "#86cf5c", rough=0.4)
    turn = (0.5, 2.2, 3.8, 5.4)[v]
    g = parent([], "g", (0, 0, 0.03), (math.radians(6), math.radians(-6), turn), (1.0, 0.88, 1.06, 0.94)[v])
    n, m = 18, 9
    verts, faces = [], []
    for i in range(n + 1):
        t = i / n
        w = 0.085 * (math.sin(math.pi * min(1, t ** 0.8)) ** 0.8)
        for j in range(m):
            s = j / (m - 1) * 2 - 1
            verts.append((s * w, (t - 0.5) * 0.30, 0.030 * math.sin(t * math.pi) - 0.03 * (1 - abs(s)) * math.sin(t * math.pi) + 0.004 * math.sin(t * 28) * abs(s)))
    for i in range(n):
        for j in range(m - 1):
            a = i * m + j
            faces.append((a, a + 1, a + m + 1, a + m))
    mesh = bpy.data.meshes.new("basil")
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new("basil", mesh)
    bpy.context.collection.objects.link(o)
    mod = o.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = 0.008
    smooth(o, 1)
    give(o, green)
    o.parent = g
    t = tube([(0, -0.17, -0.002), (0, -0.05, 0.002), (0, 0.05, 0.002), (0, 0.13, 0.001)], 0.0035, vein, radii=[1.6, 1.2, 0.8, 0.2])
    t.parent = g


PIECES = {"onion": piece_onion, "mushroom": piece_mushroom, "olive": piece_olive, "feta": piece_feta, "chili": piece_chili, "pineapple": piece_pineapple,
          "tuna": piece_tuna, "artichoke": piece_artichoke, "sweetpotato": piece_sweetpotato, "basil": piece_basil}


def pieces(names, quick):
    for name in names:
        for v in range(4):
            reset(PIECE_PX // 2 if quick else PIECE_PX, 24 if quick else 96)
            camera(ELEVATION, PIECE_SPAN, (0, 0, 0.02))
            studio()
            PIECES[name](v)
            shadow_catcher(0, 3)
            render(f"pizza/pieces/{name}-{v}.png")


def main():
    a = args()
    quick = "--quick" in a
    named = [n for n in a if n in PIECES]
    if "layers" in a or not (named or "pieces" in a):
        layers(quick)
    if "pieces" in a or named or not ("layers" in a):
        pieces(named or list(PIECES), quick)


if __name__ == "__main__":
    main()
