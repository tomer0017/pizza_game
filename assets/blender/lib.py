"""Shared building blocks for every Dough District render: scene, camera, light, materials and mesh helpers.

All artwork in the game is original and is made by the scripts in this folder:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets/blender/<script>.py -- [names]
"""
import bpy, bmesh, math, os, random, sys, time
from mathutils import Vector, Matrix, Euler, noise

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
TAU = math.tau

# Elevation of the camera above the table for everything that lies on it. sin(40 deg) = 0.643 is the
# height/width ratio of a circle on the table, and the client uses the same number to scatter toppings.
ELEVATION = 40.0


def args():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def srgb(hex_colour, alpha=1.0):
    """'#rrggbb' to the linear values Blender works in."""
    h = hex_colour.lstrip("#")
    channels = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels) + (alpha,)


def reset(size=512, samples=64, transparent=True, exposure=0.0, size_y=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    try:
        bpy.ops.preferences.addon_enable(module="cycles")
    except Exception:
        pass
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.render.film_transparent = transparent
    scene.render.resolution_x = size
    scene.render.resolution_y = size_y or size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    # Keeps the bright, saturated colours of the materials instead of a filmic, greyer look.
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.view_settings.exposure = exposure
    scene.render.use_persistent_data = True
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    return scene


def set_world(colour="#fff1dc", strength=0.55):
    bg = bpy.context.scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = srgb(colour)
    bg.inputs[1].default_value = strength


def gradient_world(top="#ffffff", bottom="#6b3d1c", strength=0.75):
    """Light sky above, warm dark table below: gives gold and glass something to reflect."""
    tree = bpy.context.scene.world.node_tree
    coords = tree.nodes.new("ShaderNodeTexCoord")
    sep = tree.nodes.new("ShaderNodeSeparateXYZ")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.38, 0.68
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = srgb(bottom), srgb(top)
    half = tree.nodes.new("ShaderNodeMath")
    half.operation, half.inputs[1].default_value, half.inputs[2].default_value = "MULTIPLY_ADD", 0.5, 0.5
    tree.links.new(coords.outputs["Generated"], sep.inputs[0])
    tree.links.new(sep.outputs["Z"], half.inputs[0])
    tree.links.new(half.outputs[0], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], tree.nodes["Background"].inputs[0])
    tree.nodes["Background"].inputs[1].default_value = strength


def area(name, location, target, size, energy, colour="#ffffff"):
    data = bpy.data.lights.new(name, "AREA")
    data.shape = "DISK"
    data.size = size
    data.energy = energy
    data.color = srgb(colour)[:3]
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    aim(obj, target)
    return obj


def aim(obj, target):
    direction = Vector(target) - Vector(obj.location)
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def studio(scale=1.0, warm=True):
    """One light set for all food and props, so that pieces from different renders sit together."""
    set_world("#fff0dd" if warm else "#eef3ff", 0.62)
    area("key", (-2.6 * scale, -2.2 * scale, 4.4 * scale), (0, 0, 0), 2.4 * scale, 210 * scale ** 2, "#fff3e2")
    area("fill", (3.6 * scale, -2.6 * scale, 2.2 * scale), (0, 0, 0), 3.2 * scale, 60 * scale ** 2, "#ffe3c4")
    area("rim", (1.2 * scale, 3.8 * scale, 2.6 * scale), (0, 0, 0.2), 1.8 * scale, 150 * scale ** 2, "#fff8ee")


def camera(elevation=ELEVATION, ortho=2.4, target=(0, 0, 0), azimuth=0.0, distance=10.0, lens=None, shift=(0, 0)):
    data = bpy.data.cameras.new("Camera")
    if lens:
        data.type = "PERSP"
        data.lens = lens
    else:
        data.type = "ORTHO"
        data.ortho_scale = ortho
    data.shift_x, data.shift_y = shift
    data.clip_end = 200
    obj = bpy.data.objects.new("Camera", data)
    bpy.context.collection.objects.link(obj)
    e, a = math.radians(elevation), math.radians(azimuth)
    offset = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * distance
    obj.location = Vector(target) + offset
    aim(obj, target)
    bpy.context.scene.camera = obj
    return obj


def shadow_catcher(z=0.0, size=12):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z))
    plane = bpy.context.object
    plane.is_shadow_catcher = True
    return plane


# ---------------------------------------------------------------- materials

def material(name, colour, rough=0.45, sss=0.0, sss_colour=None, sss_radius=0.1, coat=0.0, metal=0.0, spec=0.5,
             bump=0.0, bump_scale=20.0, vary=0.0, vary_scale=4.0, vary_colour=None, emit=0.0, alpha=1.0, sheen=0.0):
    """A soft 'toy food' material: saturated colour, gentle subsurface light and an optional clear coat."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    base = srgb(colour) if isinstance(colour, str) else colour
    bsdf.inputs["Base Color"].default_value = base
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Specular IOR Level"].default_value = spec
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.12
    bsdf.inputs["Sheen Weight"].default_value = sheen
    bsdf.inputs["Alpha"].default_value = alpha
    if sss:
        bsdf.inputs["Subsurface Weight"].default_value = sss
        bsdf.inputs["Subsurface Scale"].default_value = sss_radius
        bsdf.inputs["Subsurface Radius"].default_value = (srgb(sss_colour)[:3] if sss_colour else (1.0, 0.45, 0.25))
    if emit:
        bsdf.inputs["Emission Color"].default_value = base
        bsdf.inputs["Emission Strength"].default_value = emit
    coords = None
    if vary or bump:
        coords = nodes.new("ShaderNodeTexCoord")
    if vary:
        tex = nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = vary_scale
        tex.inputs["Detail"].default_value = 4
        links.new(coords.outputs["Object"], tex.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.35
        ramp.color_ramp.elements[1].position = 0.7
        ramp.color_ramp.elements[0].color = base
        ramp.color_ramp.elements[1].color = srgb(vary_colour) if vary_colour else tuple(min(1, c * 1.35) for c in base[:3]) + (1,)
        links.new(tex.outputs["Fac"], ramp.inputs["Fac"])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs["Factor"].default_value = vary
        mix.inputs[6].default_value = base
        links.new(ramp.outputs["Color"], mix.inputs[7])
        links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    if bump:
        tex = nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = bump_scale
        tex.inputs["Detail"].default_value = 6
        links.new(coords.outputs["Object"], tex.inputs["Vector"])
        b = nodes.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = bump
        b.inputs["Distance"].default_value = 0.05
        links.new(tex.outputs["Fac"], b.inputs["Height"])
        links.new(b.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def give(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


# ---------------------------------------------------------------- meshes

def smooth(obj, levels=0):
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if levels:
        mod = obj.modifiers.new("Subdivision", "SUBSURF")
        mod.levels = levels
        mod.render_levels = levels
    return obj


def ball(location=(0, 0, 0), scale=(1, 1, 1), mat=None, segments=48, rotation=(0, 0, 0), name="ball"):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=segments // 2, radius=1)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location, obj.rotation_euler = location, rotation
    obj.scale = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
    smooth(obj)
    if mat:
        give(obj, mat)
    return obj


def lathe(profile, mat=None, steps=64, name="lathe", location=(0, 0, 0), rotation=(0, 0, 0), scale=1.0, levels=1):
    """Turn a list of (radius, z) points around the Z axis."""
    mesh = bpy.data.meshes.new(name)
    verts, faces = [], []
    for r, z in profile:
        for i in range(steps):
            a = TAU * i / steps
            verts.append((r * math.cos(a), r * math.sin(a), z))
    n = len(profile)
    for j in range(n - 1):
        for i in range(steps):
            k = (i + 1) % steps
            faces.append((j * steps + i, j * steps + k, (j + 1) * steps + k, (j + 1) * steps + i))
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location, obj.rotation_euler, obj.scale = location, rotation, (scale,) * 3
    smooth(obj, levels)
    if mat:
        give(obj, mat)
    return obj


def tube(points, radius=0.05, mat=None, radii=None, cyclic=False, name="tube", resolution=6, bevel=8, caps=True, tilt=None):
    """A round tube through points; radii tapers it point by point."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = resolution
    curve.bevel_depth = radius
    curve.bevel_resolution = bevel
    curve.use_fill_caps = caps
    spline = curve.splines.new("NURBS" if len(points) > 3 else "POLY")
    spline.points.add(len(points) - 1)
    for i, p in enumerate(points):
        spline.points[i].co = (*p, 1)
        spline.points[i].radius = radii[i] if radii else 1.0
    if len(points) > 3:
        spline.order_u = 4
        spline.use_endpoint_u = not cyclic
    spline.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    if mat:
        curve.materials.append(mat)
    return obj


def extrude_outline(points, depth, mat=None, bevel=0.02, name="shape", location=(0, 0, 0), rotation=(0, 0, 0), scale=1.0, segments=4):
    """A flat outline (list of (x, y)) given thickness and rounded edges, lying in the XY plane."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = max(0.0001, depth / 2 - bevel)
    curve.bevel_depth = bevel
    curve.bevel_resolution = segments
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for i, (x, y) in enumerate(points):
        spline.points[i].co = (x, y, 0, 1)
    spline.use_cyclic_u = True
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.location, obj.rotation_euler = location, rotation
    obj.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    if mat:
        curve.materials.append(mat)
    return obj


def rounded_box(size, bevel=0.08, mat=None, location=(0, 0, 0), rotation=(0, 0, 0), segments=5, name="box"):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segments, profile=0.5, affect="EDGES")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location, obj.rotation_euler = location, rotation
    smooth(obj)
    if mat:
        give(obj, mat)
    return obj


def to_mesh(obj):
    """Turn a curve or a modified object into a plain mesh object."""
    deps = bpy.context.evaluated_depsgraph_get()
    evaluated = obj.evaluated_get(deps)
    mesh = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True, depsgraph=deps)
    new = bpy.data.objects.new(obj.name + "_mesh", mesh)
    bpy.context.collection.objects.link(new)
    new.matrix_world = obj.matrix_world.copy()
    bpy.data.objects.remove(obj, do_unlink=True)
    for poly in new.data.polygons:
        poly.use_smooth = True
    return new


def wobble(obj, amount=0.03, scale=2.0, seed=0.0, axis=None):
    """Push the surface in and out with smooth noise, so nothing looks machine-made."""
    mesh = obj.data
    offset = Vector((seed * 13.7, seed * 5.1, seed * 9.3))
    normals = [v.normal.copy() for v in mesh.vertices]
    for v, n in zip(mesh.vertices, normals):
        d = noise.noise(v.co * scale + offset) * amount
        if axis is None:
            v.co += n * d
        else:
            v.co[axis] += d
    mesh.update()
    return obj


def parent(children, name="group", location=(0, 0, 0), rotation=(0, 0, 0), scale=1.0):
    empty = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(empty)
    for child in children:
        if child.parent is None:
            child.parent = empty
    empty.location, empty.rotation_euler = location, rotation
    empty.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    return empty


def render(path):
    full = path if os.path.isabs(path) else os.path.join(OUT, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    bpy.context.scene.render.filepath = full
    started = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED {os.path.relpath(full, OUT)} in {time.time() - started:.1f}s", flush=True)
