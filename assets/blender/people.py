"""A small kit for building friendly people: one skull, one light, and many kinds of hair, hats and clothes.
characters.py lists who they are; this file knows how to make them."""
from lib import *

FRONT = Vector((0, -1, 0))


def ease(t, a=0.0, b=1.0):
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Person:
    def __init__(self, spec, mood="calm"):
        self.s = spec
        self.mood = mood
        self.jaw = spec.get("jaw", 0.16)
        self.fat = spec.get("fat", 1.0)
        self.tall = spec.get("tall", 1.03)
        self.skin_colour = spec.get("skin", "#f2b98f")
        self.skin = self.skin_material()
        self.hair = material("hair", spec.get("hair", "#4a2a18"), rough=0.34, coat=0.25, spec=0.6, vary=0.35, vary_scale=3, vary_colour=spec.get("hair_light"))
        self.dark = material("line", spec.get("line", "#2c1710"), rough=0.4)
        self.head = self.make_head()
        bpy.context.view_layer.update()
        self.face()
        self.body()
        for part in spec.get("parts", []):
            name, options = (part, {}) if isinstance(part, str) else part
            getattr(self, name)(**options)

    # ------------------------------------------------------------ skull

    def skull(self, d):
        """The point of the head in direction d."""
        x, y, z = d.normalized()
        low = ease(-z, 0.0, 1.0)
        width = 0.93 * (1 + (self.fat - 1) * math.exp(-((z + 0.30) / 0.42) ** 2)) * (1 - self.jaw * low)
        depth = 0.90 * (1 - 0.35 * self.jaw * low)
        chin = 0.05 * math.exp(-((x / 0.35) ** 2)) * ease(-z, 0.55, 0.95) if y < 0 else 0
        return Vector((x * width, y * depth - chin, z * (self.tall if z > 0 else self.tall * 0.98)))

    def make_head(self):
        obj = ball(mat=self.skin, segments=128, name="head")
        for v in obj.data.vertices:
            v.co = self.skull(v.co.copy())
        obj.data.update()
        return obj

    def skin_material(self):
        mat = material("skin", self.skin_colour, rough=0.46, sss=0.32, sss_colour="#ff6a3c", sss_radius=0.11, spec=0.4)
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = nodes["Principled BSDF"]
        coords = nodes.new("ShaderNodeTexCoord")
        sep = nodes.new("ShaderNodeSeparateXYZ")
        links.new(coords.outputs["Object"], sep.inputs[0])
        side = nodes.new("ShaderNodeMath")
        side.operation = "ABSOLUTE"
        links.new(sep.outputs["X"], side.inputs[0])
        both = nodes.new("ShaderNodeCombineXYZ")
        for i, out in enumerate((side.outputs[0], sep.outputs["Y"], sep.outputs["Z"])):
            links.new(out, both.inputs[i])
        dist = nodes.new("ShaderNodeVectorMath")
        dist.operation = "DISTANCE"
        dist.inputs[1].default_value = (0.52 * self.fat, -0.72, -0.24)
        links.new(both.outputs[0], dist.inputs[0])
        near = nodes.new("ShaderNodeMapRange")
        near.interpolation_type = "SMOOTHSTEP"
        near.inputs["From Min"].default_value, near.inputs["From Max"].default_value = 0.34, 0.05
        near.inputs["To Max"].default_value = self.s.get("blush", 0.45)
        links.new(dist.outputs["Value"], near.inputs["Value"])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        links.new(near.outputs["Result"], mix.inputs["Factor"])
        mix.inputs[6].default_value = srgb(self.skin_colour)
        mix.inputs[7].default_value = srgb(self.s.get("blush_colour", "#f0705a"))
        links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        return mat

    def on_face(self, x, z, lift=0.0):
        """The point of the face straight behind (x, z) as the camera sees it, lifted off the skin."""
        hit, place, normal, _ = self.head.ray_cast(Vector((x, -4, z)), Vector((0, 1, 0)))
        if not hit:
            place, normal = Vector((x, -0.2, z)), FRONT.copy()
        return place + normal * lift, normal

    def line(self, points, radius, mat, lift=0.004, radii=None):
        return tube([self.on_face(x, z, lift)[0] for x, z in points], radius, mat, radii=radii, resolution=8, bevel=6)

    def patch(self, outline, mat, lift=0.006, rings=9, thickness=0.0):
        """A coloured shape that lies on the skin."""
        n = len(outline)
        cx, cz = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
        verts, faces = [self.on_face(cx, cz, lift)[0]], []
        for r in range(1, rings + 1):
            t = r / rings
            for x, z in outline:
                edge = lift * (1 - ease(t, 0.8, 1.0) * 1.3)
                verts.append(self.on_face(cx + (x - cx) * t, cz + (z - cz) * t, edge)[0])
        for i in range(n):
            faces.append((0, 1 + i, 1 + (i + 1) % n))
        for r in range(rings - 1):
            for i in range(n):
                k = (i + 1) % n
                a, b = 1 + r * n, 1 + (r + 1) * n
                faces.append((a + i, b + i, b + k, a + k))
        mesh = bpy.data.meshes.new("patch")
        mesh.from_pydata(verts, [], faces)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new("patch", mesh)
        bpy.context.collection.objects.link(obj)
        smooth(obj)
        give(obj, mat)
        return obj

    # ------------------------------------------------------------ face

    def face(self):
        s = self.s
        ex, ez = 0.335 * (0.5 + 0.5 * self.fat), 0.06
        size = s.get("eye_size", 1.0)
        for side in (-1, 1):
            if self.mood == "happy" and s.get("happy_eyes", True):
                self.closed_eye(side, ex, ez, size)
            else:
                self.open_eye(side, ex, ez, size)
            self.brow(side, ex, ez)
            self.ear(side)
        nose = s.get("nose", (0.125, 0.12, 0.10))
        p, _ = self.on_face(0, -0.17)
        n = ball(p + Vector((0, 0.01, 0)), nose, self.nose_material(), 40)
        n.name = "nose"
        self.mouth()
        if s.get("freckles"):
            spot = material("freckle", s.get("freckle_colour", "#c97a4a"), rough=0.6)
            rng = random.Random(3)
            for side in (-1, 1):
                for _ in range(8):
                    x, z = side * (0.42 + rng.uniform(-0.15, 0.15)), -0.17 + rng.uniform(-0.08, 0.08)
                    p, normal = self.on_face(x, z, 0.0)
                    ball(p, (0.016, 0.005, 0.016), spot, 10)

    def nose_material(self):
        base = srgb(self.skin_colour)
        warm = srgb(self.s.get("blush_colour", "#f0705a"))
        mixed = tuple(b * 0.80 + w * 0.20 for b, w in zip(base[:3], warm[:3])) + (1,)
        return material("nose", mixed, rough=0.42, sss=0.35, sss_colour="#ff6a3c", sss_radius=0.09)

    def open_eye(self, side, ex, ez, size):
        s = self.s
        p, normal = self.on_face(side * ex, ez)
        rx, ry, rz = 0.158 * size, 0.105 * size, 0.196 * size
        centre = p - normal * 0.045
        turn = math.atan2(normal.x, -normal.y) * 0.6
        white = material("white", "#fffdf8", rough=0.12, coat=0.6, sss=0.1, sss_colour="#ffd8c8")
        ball(centre, (rx, ry, rz), white, 48, (0, 0, turn))
        look = Vector((-side * 0.012 + s.get("look", 0.0), 0, -0.004))
        front = centre + Vector((math.sin(turn) * ry * 0.45, -math.cos(turn) * ry * 0.45, 0)) + look
        iris = material("iris", s.get("eyes", "#6b3b1c"), rough=0.12, coat=1.0)
        ball(front, (0.108 * size, ry * 0.66, 0.128 * size), iris, 40, (0, 0, turn))
        ball(front + Vector((0, -ry * 0.20, 0)), (0.066 * size, ry * 0.54, 0.080 * size), material("pupil", "#0c0808", rough=0.05, coat=1.0), 32, (0, 0, turn))
        glint = material("glint", "#ffffff", emit=1.6)
        ball(front + Vector((-0.036 * size, -ry * 0.68, 0.052 * size)), (0.028 * size, 0.012, 0.032 * size), glint, 16)
        ball(front + Vector((0.034 * size, -ry * 0.68, -0.046 * size)), (0.013 * size, 0.008, 0.014 * size), glint, 12)
        # The upper lid: a skin shell around the eye, cut open below.
        cut = s.get("lid", 0.74)
        lid = ball((0, 0, 0), (1, 1, 1), self.lid_material(), 48)
        bm = bmesh.new()
        bm.from_mesh(lid.data)
        for v in bm.verts:
            v.co = Vector((v.co.x * rx * 1.10, v.co.y * ry * 1.16, v.co.z * rz * 1.08))
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, rz * cut), plane_no=Vector((side * s.get("slant", 0.10), -0.12, 1)).normalized(), clear_inner=True)
        bm.to_mesh(lid.data)
        bm.free()
        lid.location, lid.rotation_euler = centre, (0, 0, turn)
        # A dark line under the lid gives the eye its shape.
        weight = s.get("lashes", 0.012)
        pts, radii = [], []
        for i in range(13):
            a = math.radians(-84 + 168 * i / 12)
            h = rz * (cut - 0.02) - side * math.sin(a) * rx * s.get("slant", 0.10)
            k = math.sqrt(max(0, 1 - (h / (rz * 1.08)) ** 2))
            local = Vector((math.sin(a) * rx * 1.10 * k, -math.cos(a) * ry * 1.19 * k - 0.004, h - 0.012 * (1 - math.cos(a))))
            local.rotate(Euler((0, 0, turn)))
            pts.append(centre + local)
            radii.append(0.35 + 0.65 * math.sin(math.pi * i / 12) ** 0.6)
        tube(pts, weight, self.dark, radii=radii, bevel=5)
        if s.get("fem"):
            outer = pts[-1] if side > 0 else pts[0]
            for k, (dx, dz) in enumerate(((0.075, 0.055), (0.060, 0.090), (0.035, 0.110))):
                start = (pts[-1 - k] if side > 0 else pts[k])
                tube([start, start + Vector((side * dx * 0.5, -0.022, dz * 0.35)), start + Vector((side * dx, -0.018, dz))], 0.0105, self.dark, radii=[1.2, 0.9, 0.1], bevel=4)

    def lid_material(self):
        shade = self.s.get("eyeshadow")
        if shade:
            return material("lid", shade, rough=0.4, sss=0.2)
        base = srgb(self.skin_colour)
        return material("lid", tuple(c * 0.92 for c in base[:3]) + (1,), rough=0.45, sss=0.3, sss_colour="#ff6a3c", sss_radius=0.08)

    def closed_eye(self, side, ex, ez, size):
        """The happy arch of somebody who enjoys a pizza."""
        w, h = 0.150 * size, 0.105 * size
        pts = [(side * ex + math.sin(math.radians(a)) * w, ez - 0.055 + math.cos(math.radians(a)) * h) for a in range(-88, 89, 22)]
        self.line(pts, 0.024, self.dark, 0.006, radii=[0.45, 0.8, 1, 1, 1, 1, 1, 0.8, 0.45])
        if self.s.get("fem"):
            for a, l in ((78, 0.07), (56, 0.08)):
                x0, z0 = side * (ex + math.sin(math.radians(a)) * w), ez - 0.055 + math.cos(math.radians(a)) * h
                self.line([(x0, z0), (x0 + side * l * 0.5, z0 + l * 0.30), (x0 + side * l, z0 + l * 0.75)], 0.013, self.dark, 0.008, radii=[1.1, 0.9, 0.2])

    def brow(self, side, ex, ez):
        s = self.s
        weight = s.get("brow", 0.034)
        lift = s.get("brow_lift", 0.0) + (0.05 if self.mood == "happy" else 0)
        tilt = s.get("brow_tilt", 0.0)
        mat = material("brow", s.get("brow_colour", s.get("hair", "#4a2a18")), rough=0.5)
        pts = [(side * (ex + dx), ez + 0.30 + lift + dz + tilt * dx) for dx, dz in ((-0.165, -0.025), (-0.09, 0.028), (0.02, 0.048), (0.12, 0.020), (0.20, -0.045))]
        self.line(pts, weight, mat, 0.012, radii=[0.75, 1.05, 1.0, 0.75, 0.25])

    def ear(self, side):
        z = -0.06
        x = self.skull(Vector((side, 0.02, z))).x
        ball((x + side * 0.035, 0.05, z), (0.095, 0.10, 0.185), self.skin, 32, (0, 0, side * 0.35))
        ball((x + side * 0.075, -0.015, z + 0.005), (0.050, 0.050, 0.105), self.nose_material(), 24, (0, 0, side * 0.35))

    def mouth(self):
        s = self.s
        kind = s.get("mouth", "smile")
        if self.mood == "happy":
            kind = "laugh"
        z = -0.46 + s.get("mouth_z", 0.0)
        lip = material("lip", s.get("lips", "#a8453a"), rough=0.3, coat=0.4, sss=0.2)
        inside = material("inside", "#6e1420", rough=0.5)
        teeth = material("teeth", "#fffdf6", rough=0.18, coat=0.5)
        tongue = material("tongue", "#f0707a", rough=0.35, coat=0.3)
        if kind == "smile":
            w = 0.27
            self.line([(-w, z + 0.075), (-w * 0.55, z + 0.005), (0, z - 0.022), (w * 0.55, z + 0.005), (w, z + 0.075)], 0.023 if not s.get("fem") else 0.034, lip, 0.004, radii=[0.45, 0.95, 1.1, 0.95, 0.45])
        else:
            w, d = (0.275, 0.235) if kind == "laugh" else (0.24, 0.155)
            top = [(-w + 2 * w * i / 16, z + 0.085 - 0.05 * (1 - ((i - 8) / 8) ** 2)) for i in range(17)]
            low = [(math.cos(math.radians(a)) * w * 0.98, z + 0.080 - math.sin(math.radians(a)) * d) for a in range(12, 169, 12)]
            self.patch(top + low, inside, 0.006)
            bite = 0.36
            band = [(x * 0.90, zt - 0.010) for x, zt in top]
            self.patch(band + [(math.cos(math.radians(a)) * w * 0.86, z + 0.070 - math.sin(math.radians(a)) * d * bite) for a in range(8, 173, 12)], teeth, 0.012)
            self.patch([(math.cos(math.radians(a)) * w * 0.50, z + 0.080 - d * 0.76 + math.sin(math.radians(a)) * d * 0.17) for a in range(0, 360, 20)], tongue, 0.011)
            edge = [(x, zz) for x, zz in top[::2]]
            self.line(edge, 0.014 if not s.get("fem") else 0.022, lip, 0.008, radii=[0.4] + [1] * (len(edge) - 2) + [0.4])
            if s.get("fem"):
                self.line([(math.cos(math.radians(a)) * w * 0.98, z + 0.080 - math.sin(math.radians(a)) * d) for a in range(4, 177, 14)], 0.020, lip, 0.008)

    # ------------------------------------------------------------ hair

    def scalp(self, az, polar, lift):
        """A point over the skull: az 0 is the face, 90 the left ear as the camera sees it on the right; polar 0 is the top."""
        a, t = math.radians(az), math.radians(polar)
        d = Vector((math.sin(t) * math.sin(a), -math.sin(t) * math.cos(a), math.cos(t)))
        p = self.skull(d)
        return p + p.normalized() * lift

    @staticmethod
    def hairline(az, front, side, back):
        """The polar angle at which the hair ends, all the way round."""
        a = abs((az + 180) % 360 - 180)
        if a < 62:
            return front + (side - front) * ease(a / 62, 0.35, 1.0)
        if a < 100:
            return side
        return side + (back - side) * ease((a - 100) / 45)

    def cap(self, front=48, side=84, back=124, thick=0.10, grooves=26, depth=0.016, swirl=0.6, part=None, mat=None, top=0.0):
        """Short, combed hair: one smooth shell with strands drawn into it."""
        steps, rows = 240, 40
        verts, faces = [], []
        for j in range(rows + 1):
            t = j / rows
            for i in range(steps):
                az = 360 * i / steps
                end = self.hairline(az, front, side, back)
                polar = end * (1 - t)
                body = 1 - (1 - min(1, t / 0.30)) ** 2.4
                flow = az + swirl * 60 * t
                groove = math.sin(math.radians(flow * grooves)) * 0.6 + math.sin(math.radians(flow * grooves * 0.43 + 40)) * 0.4
                lift = -0.02 + (thick + 0.02) * body + groove * depth * body * (1 - 0.7 * t) + top * math.exp(-((polar) / 34) ** 2)
                if part is not None:
                    a = math.radians(az)
                    x = math.sin(math.radians(polar)) * math.sin(a)
                    lift -= 0.055 * math.exp(-((x - part) / 0.035) ** 2) * (1 if math.cos(a) > -0.3 else 0) * body
                verts.append(self.scalp(az, polar, lift))
        for j in range(rows):
            for i in range(steps):
                k = (i + 1) % steps
                faces.append((j * steps + i, j * steps + k, (j + 1) * steps + k, (j + 1) * steps + i))
        mesh = bpy.data.meshes.new("cap")
        mesh.from_pydata(verts, [], faces)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new("cap", mesh)
        bpy.context.collection.objects.link(obj)
        smooth(obj)
        give(obj, mat or self.hair)
        return obj

    def melt(self, balls, mat, voxel=0.030, soften=5):
        """Joins many balls into one soft, lumpy mass."""
        if not balls:
            return None
        bpy.ops.object.select_all(action="DESELECT")
        for o in balls:
            o.select_set(True)
        bpy.context.view_layer.objects.active = balls[0]
        bpy.ops.object.join()
        obj = balls[0]
        for m in list(obj.modifiers):
            obj.modifiers.remove(m)
        re = obj.modifiers.new("melt", "REMESH")
        re.mode, re.voxel_size, re.use_smooth_shade = "VOXEL", voxel, True
        so = obj.modifiers.new("soften", "SMOOTH")
        so.factor, so.iterations = 0.5, soften
        give(obj, mat)
        return obj

    def curls(self, front=46, side=88, back=118, size=0.17, count=150, lift=0.05, jitter=0.35, seed=1, skip_top=0, squash=1.0):
        """Curly hair from many round locks."""
        rng = random.Random(seed)
        golden = math.pi * (3 - math.sqrt(5))
        soft = material("curls", self.s.get("hair", "#4a2a18"), rough=0.55, coat=0.05, spec=0.4, vary=0.5, vary_scale=4, vary_colour=self.s.get("hair_light"))
        made = []
        for i in range(count):
            z = 1 - 2 * (i + 0.5) / count
            polar, az = math.degrees(math.acos(z)), math.degrees(i * golden) % 360
            if polar > self.hairline(az, front, side, back) + 3 or polar < skip_top:
                continue
            r = size * (1 + rng.uniform(-jitter, jitter))
            p = self.scalp(az + rng.uniform(-4, 4), polar + rng.uniform(-3, 3), lift + rng.uniform(0, 0.05))
            made.append(ball(p, (r, r, r * squash), soft, 20, (rng.random() * 3, rng.random() * 3, 0)))
        self.melt(made, soft, 0.032, 4)

    def locks(self, length=1.0, front_gap=40, count=26, thick=0.15, wave=0.09, waves=2.2, flare=0.10, start=10, lift=0.07, part=0.0, seed=2, end_curl=0.0):
        """Long hair: thick shining locks from the parting, over the skull and down past the ears."""
        rng = random.Random(seed)
        for i in range(count):
            az = front_gap + (360 - 2 * front_gap) * i / (count - 1)
            signed = (az + 180) % 360 - 180
            pts, radii = [], []
            reach = length * (1 + rng.uniform(-0.08, 0.08))
            phase = rng.random() * 6.28
            for k in range(6):
                t = k / 5
                polar = start + (96 - start) * t
                q = self.scalp(signed * (0.55 + 0.45 * ease(t, 0, 0.6)), polar, lift + 0.05 * math.sin(t * math.pi))
                q.x += part * (1 - t)
                pts.append(q)
                radii.append(0.62 + 0.38 * ease(t, 0, 0.5))
            last = pts[-1]
            outward = Vector((last.x, last.y, 0)).normalized()
            across = Vector((-outward.y, outward.x, 0))
            for k in range(1, 8):
                t = k / 7
                swing = math.sin(t * waves * math.pi + phase) * wave * min(1, t * 2)
                pts.append(last + outward * (flare * math.sin(t * math.pi * 0.7) - end_curl * t ** 3) + across * swing + Vector((0, 0, -reach * t)))
                radii.append((1.0 - 0.75 * t ** 3) if k < 7 else 0.12)
            tube(pts, thick * (1 + rng.uniform(-0.15, 0.15)), self.hair, radii=radii, resolution=5, bevel=5)

    def fringe(self, polar=56, width=44, count=7, thick=0.12, lean=0.0, lift=0.07, curl=0.0, start=14):
        """Hair over the forehead."""
        for i in range(count):
            az = -width + 2 * width * i / (count - 1)
            pts, radii = [], []
            for k in range(6):
                t = k / 5
                pts.append(self.scalp(az * (0.25 + 0.75 * t) + lean * t * t, start + (polar - start) * t, lift + 0.035 * math.sin(t * math.pi) - 0.03 * t ** 3 + curl * t ** 2))
                radii.append(0.7 + 0.5 * math.sin(t * math.pi) if k < 5 else 0.20)
            tube(pts, thick, self.hair, radii=radii, resolution=5, bevel=5)

    def bun(self, at=(0, 0.25, 1.22), size=0.36, twist=True):
        c = Vector(at)
        o = ball(c, (size, size, size * 0.86), self.hair, 48)
        if twist:
            for k in range(5):
                a = k * 1.25
                pts = [c + Vector((math.cos(a + t * 2.6) * size * math.sin(0.35 + t * 2.4) * 1.02, math.sin(a + t * 2.6) * size * math.sin(0.35 + t * 2.4) * 1.02, size * 0.87 * math.cos(0.35 + t * 2.4))) for t in [i / 7 for i in range(8)]]
                tube(pts, size * 0.17, self.hair, radii=[0.4, 0.8, 1, 1, 1, 1, 0.8, 0.4], resolution=5, bevel=5)
        return o

    def pigtails(self, size=0.24, z=0.18, drop=0.75, tie="#e5453a"):
        for side in (-1, 1):
            x = self.skull(Vector((side, 0, 0.1))).x
            base = Vector((x + side * 0.10, 0.10, z))
            tube([base, base + Vector((side * 0.24, 0, 0.06)), base + Vector((side * 0.36, -0.04, -0.22)), base + Vector((side * 0.32, -0.06, -0.5)), base + Vector((side * 0.24, -0.06, -drop))], size, self.hair, radii=[0.45, 0.95, 1.05, 0.8, 0.10], bevel=7)
            ball(base + Vector((side * 0.05, 0, 0.01)), (0.09, 0.14, 0.14), material("tie", tie, rough=0.35, coat=0.4), 24)

    def tail(self, at=(0.0, 0.85, 0.62), size=0.25, drop=1.15, tie="#2f7d4f", sway=0.35):
        base = Vector(at)
        tube([base, base + Vector((sway * 0.5, 0.22, 0.12)), base + Vector((sway * 1.6, 0.15, -0.15)), base + Vector((sway * 2.4, 0.0, -0.55)), base + Vector((sway * 2.6, -0.1, -drop))], size, self.hair, radii=[0.45, 1, 1.05, 0.8, 0.1], bevel=7)
        ball(base, (0.14, 0.12, 0.14), material("tie", tie, rough=0.35, coat=0.4), 24)

    def moustache(self, size=1.0, curl=0.10, colour=None, droop=0.0):
        mat = material("moustache", colour or self.s.get("hair", "#4a2a18"), rough=0.4, coat=0.15)
        for side in (-1, 1):
            shape = [(0.015, -0.315, 0.10), (0.12, -0.335, 0.115), (0.25, -0.345 - droop, 0.10), (0.36, -0.315 - droop * 1.6, 0.07), (0.44, -0.315 + curl - droop * 2, 0.05)]
            pts = [self.on_face(side * x * size, z, lift * size)[0] for x, z, lift in shape]
            tube(pts, 0.088 * size, mat, radii=[0.75, 1.1, 0.95, 0.55, 0.10], resolution=8, bevel=8)
            for k in range(3):
                tube([p + Vector((0, -0.070 * size, 0.030 * (k - 1))) for p in pts[:4]], 0.020 * size, mat, radii=[0.5, 1, 0.8, 0.2], bevel=4)

    def beard(self, colour=None, size=0.105, full=True, low=0.0):
        mat = material("beard", colour or self.s.get("hair", "#4a2a18"), rough=0.6, spec=0.35, vary=0.35, vary_scale=6, vary_colour=self.s.get("hair_light"))
        rng = random.Random(8)
        made = []
        rows = ((-0.62, 0.40), (-0.74, 0.36), (-0.86, 0.26)) if not full else ((-0.30, 0.0), (-0.44, 0.0), (-0.57, 0.0), (-0.69, 0.0), (-0.81, 0.0), (-0.93, 0.0))
        for z, _ in rows:
            for i in range(26):
                a = -1.62 + 3.24 * i / 25
                x = math.sin(a)
                d = Vector((x * math.sqrt(max(0, 1 - z * z)), -math.cos(a) * math.sqrt(max(0, 1 - z * z)), z))
                p = self.skull(d)
                # The cheeks and the space around the mouth stay free.
                if z > -0.52 and abs(x) < 0.80 - (z + 0.30) * 0.5:
                    continue
                if z > -0.62 and abs(p.x) < 0.30 and p.y < 0:
                    continue
                r = size * rng.uniform(0.85, 1.2)
                made.append(ball(p + p.normalized() * 0.010 + Vector((0, 0, -low * max(0, -z - 0.5))), (r * 1.15, r * 0.8, r * 1.3), mat, 14))
        self.melt(made, mat, 0.026, 7)

    # ------------------------------------------------------------ hats and things on the head

    def toque(self, colour="#ffffff", band="#ffffff", lean=0.05, size=1.0):
        """The tall hat of a chef."""
        cloth = material("toque", colour, rough=0.75, sss=0.15, sss_colour="#fff0e0", sheen=0.3)
        strip = material("band", band, rough=0.7, sss=0.1)
        g = parent([], "toque", (0, 0.06, 0.52), (math.radians(-9), math.radians(lean * 60), 0), size)
        ring = lathe([(0.90, 0.0), (0.945, 0.02), (0.955, 0.20), (0.945, 0.37), (0.90, 0.40)], strip, 96)
        ring.scale = (1, 0.98, 1)
        ring.parent = g
        steps, rows = 160, 26
        verts, faces = [], []
        for j in range(rows + 1):
            t = j / rows
            polar = math.pi * (0.90 - 0.90 * t)
            for i in range(steps):
                a = TAU * i / steps
                fold = 1 + 0.075 * math.cos(a * 9) * math.sin(polar) ** 0.6 + 0.03 * math.cos(a * 5 + 1.0)
                r = 1.10 * math.sin(polar) ** 0.72 * fold if t < 1 else 0
                r = max(r, 0.88) if polar > 2.3 else r
                z = 0.82 - 0.50 * math.cos(polar) * (1.0 if polar < 1.57 else 1.0)
                verts.append((r * math.cos(a), r * math.sin(a) * 0.98, z))
        for j in range(rows):
            for i in range(steps):
                k = (i + 1) % steps
                faces.append((j * steps + i, j * steps + k, (j + 1) * steps + k, (j + 1) * steps + i))
        mesh = bpy.data.meshes.new("puff")
        mesh.from_pydata(verts, [], faces)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        puff = bpy.data.objects.new("puff", mesh)
        bpy.context.collection.objects.link(puff)
        smooth(puff, 1)
        give(puff, cloth)
        puff.parent = g

    def bandana(self, colour="#d8322a", dots="#ffffff", front=50, side=78, back=112):
        cloth = material("bandana", colour, rough=0.6, sheen=0.2)
        self.cap(front, side, back, 0.115, grooves=5, depth=0.006, swirl=0.0, mat=cloth)
        if dots:
            white = material("dot", dots, rough=0.6)
            golden = math.pi * (3 - math.sqrt(5))
            for i in range(170):
                z = 1 - 2 * (i + 0.5) / 170
                polar, az = math.degrees(math.acos(z)), math.degrees(i * golden) % 360
                if polar < self.hairline(az, front, side, back) - 9:
                    p = self.scalp(az, polar, 0.112)
                    o = ball(p, (0.042, 0.042, 0.010), white, 16)
                    o.rotation_euler = p.normalized().to_track_quat("Z", "Y").to_euler()
        knot = Vector((0.10, -0.42, 1.10))
        ball(knot, (0.13, 0.12, 0.12), cloth, 32)
        for side_x, turn in ((-1, 0.5), (1, -0.4)):
            o = ball(knot + Vector((side_x * 0.24, 0.0, 0.09)), (0.23, 0.075, 0.125), cloth, 32, (0, turn, 0))
            wobble(o, 0.12, 1.5, side_x)

    def straw_hat(self, ribbon="#c8472e", colour="#e8c27a", tilt=0.0, brim=1.62, crown=0.62):
        straw = material("straw", colour, rough=0.75, vary=0.6, vary_scale=16, vary_colour="#f6dca0", bump=0.55, bump_scale=34)
        band = material("ribbon", ribbon, rough=0.5, coat=0.1)
        g = parent([], "hat", (0, 0.10, 0.66), (math.radians(-13), math.radians(tilt), 0), 1.0)
        hat = lathe([(0.95, -0.02), (1.25, -0.05), (brim, -0.13), (brim + 0.03, -0.10), (1.25, 0.0), (1.0, 0.05), (0.97, 0.16), (0.93, crown * 0.75), (0.78, crown), (0.4, crown + 0.05), (0, crown + 0.06)], straw, 96)
        hat.parent = g
        for k in range(7):
            r = 1.05 + k * 0.085
            t = tube([(math.cos(TAU * i / 48) * r, math.sin(TAU * i / 48) * r, 0.03 - (r - 1.0) * 0.20) for i in range(48)], 0.017, straw, cyclic=True)
            t.parent = g
        r = lathe([(0.985, 0.06), (1.012, 0.09), (1.004, 0.24), (0.975, 0.27)], band, 96)
        r.parent = g

    def beret(self, colour="#c22b2b", tilt=16):
        felt = material("beret", colour, rough=0.8, sheen=0.5, bump=0.1, bump_scale=30)
        g = parent([], "beret", (0.08, 0.10, 0.80), (math.radians(-10), math.radians(tilt), 0), 1.0)
        top = ball((0.06, 0, 0.16), (1.13, 1.08, 0.36), felt, 72)
        wobble(top, 0.05, 1.3, 3)
        rim = lathe([(0.86, -0.12), (0.93, -0.08), (0.93, 0.04), (0.86, 0.08)], felt, 72)
        stem = tube([(0.06, 0, 0.50), (0.08, 0, 0.60), (0.12, 0, 0.66)], 0.035, felt)
        for o in (top, rim, stem):
            o.parent = g

    def ball_cap(self, colour="#2f7d4f", visor=None, badge=None, backwards=False, up=0.62):
        cloth = material("ball_cap", colour, rough=0.6)
        brim = material("visor", visor or colour, rough=0.55)
        self.cap(58, 78, 104, 0.12, grooves=3, depth=0.010, swirl=0, mat=cloth)
        if not backwards:
            pts = [(math.sin(a) * 0.86, -math.cos(a) * 0.95 if abs(a) > 1.2 else -0.52 - 1.02 * math.cos(a) ** 0.8) for a in [math.radians(-86 + 172 * i / 28) for i in range(29)]]
            o = extrude_outline(pts, 0.055, brim, 0.022, location=(0, 0, up), rotation=(math.radians(6), 0, 0))
        ball((0, 0, self.tall + 0.125), (0.07, 0.07, 0.035), brim, 20)
        if badge:
            p = self.scalp(0, 38, 0.13)
            o = ball(p, (0.16, 0.16, 0.03), material("badge", badge, rough=0.4, coat=0.4), 32)
            o.rotation_euler = p.normalized().to_track_quat("Z", "Y").to_euler()

    def officer_cap(self, top="#ffffff", band="#1d3557", badge="#ffc53d", visor="#151922"):
        a, b = material("top", top, rough=0.6), material("band", band, rough=0.55)
        g = parent([], "cap", (0, 0.04, 0.64), (math.radians(-9), 0, 0), 1.0)
        for o in (lathe([(0.90, -0.02), (0.955, 0.0), (0.955, 0.22), (0.92, 0.25)], b, 96),
                  lathe([(0.93, 0.22), (1.14, 0.38), (1.16, 0.46), (1.02, 0.54), (0.5, 0.60), (0, 0.61)], a, 96)):
            o.parent = g
        gold = material("gold", badge, rough=0.22, metal=0.8)
        star = ball((0, -0.965, 0.13), (0.11, 0.035, 0.11), gold, 32)
        star.parent = g
        pts = [(math.sin(t) * 0.80, -0.50 - 0.80 * max(0, math.cos(t)) ** 0.8) for t in [math.radians(-88 + 176 * i / 28) for i in range(29)]]
        v = extrude_outline(pts, 0.05, material("v", visor, rough=0.12, coat=1), 0.02, location=(0, 0, -0.03), rotation=(math.radians(15), 0, 0))
        v.parent = g
        rope = tube([(math.sin(t) * 0.965, -math.cos(t) * 0.965, 0.03) for t in [math.radians(-70 + 140 * i / 14) for i in range(15)]], 0.024, gold)
        rope.parent = g

    def fedora(self, colour="#7a5a3c", ribbon="#2b2019", height=0.72):
        felt, band = material("felt", colour, rough=0.75, sheen=0.4), material("ribbon", ribbon, rough=0.5)
        g = parent([], "fedora", (0, 0.06, 0.62), (math.radians(-10), math.radians(5), 0), 1.0)
        brim = lathe([(0.92, -0.02), (1.30, -0.06), (1.42, 0.0), (1.43, 0.03), (1.28, 0.0), (0.98, 0.05), (0.95, 0.22), (0.86, height * 0.85), (0.66, height), (0.3, height - 0.07), (0, height - 0.10)], felt, 96)
        ring = lathe([(0.962, 0.07), (0.985, 0.09), (0.965, 0.25), (0.935, 0.27)], band, 96)
        brim.scale = ring.scale = (1, 1.04, 1)
        brim.parent = ring.parent = g

    def top_hat(self, colour="#1c1a24", ribbon="#b02a4a"):
        silk, band = material("silk", colour, rough=0.25, coat=0.6), material("ribbon", ribbon, rough=0.4, coat=0.3)
        g = parent([], "tophat", (0.05, 0.06, 0.66), (math.radians(-9), math.radians(8), 0), 1.0)
        for o in (lathe([(0.86, -0.02), (1.22, -0.04), (1.33, 0.05), (1.34, 0.09), (1.20, 0.02), (0.90, 0.05), (0.84, 0.30), (0.86, 0.80), (0.93, 1.02), (0.86, 1.05), (0, 1.05)], silk, 96), lathe([(0.868, 0.07), (0.892, 0.09), (0.872, 0.26), (0.845, 0.28)], band, 96)):
            o.parent = g

    def headphones(self, colour="#2b2f3a", accent="#46c06f"):
        shell, soft = material("shell", colour, rough=0.3, coat=0.6), material("soft", accent, rough=0.6)
        r = 1.13
        tube([(math.sin(a) * r, 0.05, math.cos(a) * (r + 0.05)) for a in [math.radians(-88 + 176 * i / 16) for i in range(17)]], 0.066, shell)
        for side in (-1, 1):
            ball((side * 1.03, 0.04, -0.03), (0.13, 0.25, 0.29), soft, 40)
            ball((side * 1.12, 0.04, -0.03), (0.12, 0.215, 0.25), shell, 40)

    def flowers(self, colours=("#ff7aa8", "#ffd34a", "#ffffff", "#c58bff"), count=11):
        centre = material("centre", "#ffb52e", rough=0.6)
        leafm = material("leaf", "#4c9a3a", rough=0.5)
        for i in range(count):
            az = -92 + 184 * i / (count - 1)
            p = self.scalp(az, 58 - 8 * math.cos(math.radians(az)), 0.16)
            n = p.normalized()
            quat = n.to_track_quat("Z", "Y")
            petal = material("petal", colours[i % len(colours)], rough=0.45, sss=0.3)
            size = 0.14 if i % 2 else 0.17
            for k in range(6):
                a = TAU * k / 6
                offset = Vector((math.cos(a) * size * 0.72, math.sin(a) * size * 0.72, 0))
                offset.rotate(quat)
                o = ball(p + offset, (size * 0.52, size * 0.52, size * 0.22), petal, 16)
                o.rotation_euler = quat.to_euler()
            ball(p + n * 0.03, size * 0.34, centre, 16)
            side_v = Vector((0.16, 0.05, -0.03))
            side_v.rotate(quat)
            o = ball(p + side_v - n * 0.05, (0.12, 0.05, 0.03), leafm, 14)
            o.rotation_euler = quat.to_euler()

    def headband(self, colour="#ff6a3d"):
        cloth = material("headband", colour, rough=0.6)
        pts = [self.scalp(az, 58, 0.085) for az in range(0, 360, 12)]
        tube(pts, 0.085, cloth, cyclic=True, bevel=6)

    def glasses(self, colour="#c22b2b", size=0.245, square=False, thick=0.026, lens=None, z=0.05, tilt=0.0):
        frame = material("frame", colour, rough=0.22, coat=0.7)
        ex = 0.335 * (0.5 + 0.5 * self.fat)
        y = min(self.on_face(ex, z)[0].y, self.on_face(ex * 0.6, z)[0].y) - 0.145
        for side in (-1, 1):
            pts = []
            for i in range(28):
                a = TAU * i / 28
                c, s = math.cos(a), math.sin(a)
                k = (abs(c) ** 4 + abs(s) ** 4) ** -0.25 * 0.90 if square else 1
                pts.append((side * ex + c * size * k * 1.05, y + abs(c * side * 0.5 + 0.5) * 0.05, z + s * size * k * (0.86 if square else 0.98) + side * tilt))
            tube(pts, thick, frame, cyclic=True)
            if lens:
                glass = material("lens", lens, rough=0.06, coat=1.0, spec=0.8)
                o = ball((side * ex, y + 0.012, z + side * tilt), (size * (1.03 if not square else 1.02), 0.035, size * (0.95 if not square else 0.86)), glass, 40)
            tube([(side * (ex + size * 1.04), y + 0.05, z + 0.05), (side * 0.80 * self.fat, -0.42, z + 0.06), (side * 0.99 * self.fat, 0.05, z + 0.05)], thick * 0.9, frame)
        tube([(-ex + size * 1.0, y, z + 0.05), (0, y - 0.035, z + 0.085), (ex - size * 1.0, y, z + 0.05)], thick, frame)

    def monocle(self, colour="#e0a52c"):
        gold = material("gold", colour, rough=0.2, metal=0.9)
        ex, z = 0.335, 0.05
        y = self.on_face(ex, z)[0].y - 0.13
        tube([(ex + math.cos(TAU * i / 28) * 0.235, y, z + math.sin(TAU * i / 28) * 0.235) for i in range(28)], 0.022, gold, cyclic=True)
        tube([(ex + 0.20, y, z - 0.13), (ex + 0.34, y + 0.1, z - 0.45), (ex + 0.36, y + 0.25, z - 0.9), (ex + 0.20, y + 0.05, z - 1.35)], 0.010, gold)

    def earrings(self, colour="#ffc53d", size=0.12, drop=False):
        gold = material("gold", colour, rough=0.18, metal=0.85, coat=0.4)
        for side in (-1, 1):
            x = self.skull(Vector((side, 0, -0.1))).x + side * 0.07
            if drop:
                ball((x, -0.03, -0.36), (0.055, 0.055, 0.075), gold, 24)
            else:
                tube([(x + side * 0.01, -0.04 + math.cos(TAU * i / 20) * size * 0.35, -0.37 + math.sin(TAU * i / 20) * size) for i in range(20)], 0.021, gold, cyclic=True)

    # ------------------------------------------------------------ body and clothes

    def body(self):
        s = self.s
        cloth = s.get("shirt", "#ffffff")
        wide = s.get("shoulders", 1.0)
        mat = material("shirt", cloth, rough=0.72, sheen=0.25)
        if s.get("stripes"):
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            geo = nodes.new("ShaderNodeNewGeometry")
            sep = nodes.new("ShaderNodeSeparateXYZ")
            wave = nodes.new("ShaderNodeMath")
            wave.operation, wave.inputs[1].default_value = "MULTIPLY", 24
            sine = nodes.new("ShaderNodeMath")
            sine.operation = "SINE"
            cut = nodes.new("ShaderNodeMath")
            cut.operation, cut.inputs[1].default_value = "GREATER_THAN", 0.1
            mix = nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.inputs[6].default_value, mix.inputs[7].default_value = srgb(cloth), srgb(s["stripes"])
            links.new(geo.outputs["Position"], sep.inputs[0])
            links.new(sep.outputs["Z"], wave.inputs[0])
            links.new(wave.outputs[0], sine.inputs[0])
            links.new(sine.outputs[0], cut.inputs[0])
            links.new(cut.outputs[0], mix.inputs["Factor"])
            links.new(mix.outputs[2], nodes["Principled BSDF"].inputs["Base Color"])
        neck = lathe([(0.31, -0.70), (0.30, -1.05), (0.36, -1.22), (0.55, -1.34)], self.skin, 48)
        neck.location.y = 0.08
        self.torso = lathe([(0.0, -1.14), (0.37, -1.145), (0.47, -1.18), (0.74, -1.28), (1.02, -1.42), (1.20, -1.64), (1.27, -1.95), (1.29, -2.4), (1.28, -3.0)], mat, 96, levels=1)
        self.torso.scale = (wide, 0.62, 1)
        self.torso.location.y = 0.10
        bpy.context.view_layer.update()

    def on_chest(self, x, z, lift=0.0):
        inv = self.torso.matrix_world.inverted()
        start, way = inv @ Vector((x, -4, z)), (inv.to_3x3() @ Vector((0, 1, 0))).normalized()
        hit, place, normal, _ = self.torso.ray_cast(start, way)
        if not hit:
            return Vector((x, -0.35, z))
        world = self.torso.matrix_world @ place
        return world + (self.torso.matrix_world.to_3x3().inverted().transposed() @ normal).normalized() * lift

    def chest_patch(self, outline, mat, lift=0.02, rings=8):
        keep = self.on_face
        self.on_face = lambda x, z, l=0.0: (self.on_chest(x, z, l), FRONT)
        try:
            return self.patch(outline, mat, lift, rings)
        finally:
            self.on_face = keep

    def chef_jacket(self, piping="#c8322a", buttons="#c8322a"):
        cloth = material("lapel", "#ffffff", rough=0.7, sheen=0.2)
        edge = material("piping", piping, rough=0.5)
        button = material("button", buttons, rough=0.3, coat=0.6)
        self.chest_patch([(-0.42, -1.30), (0.10, -1.36), (0.52, -1.30), (0.56, -1.7), (0.52, -2.3), (-0.46, -2.3), (-0.50, -1.8)], cloth, 0.035)
        for x in (-0.30, 0.34):
            for z in (-1.60, -1.90, -2.2):
                ball(self.on_chest(x, z, 0.05), (0.062, 0.04, 0.062), button, 24)
        tube([self.on_chest(x, z, 0.04) for x, z in ((-0.42, -1.30), (-0.50, -1.6), (-0.49, -1.9), (-0.46, -2.3))], 0.014, edge)
        self.collar("#ffffff", edge)

    def collar(self, colour="#ffffff", edge=None, open_=0.12):
        cloth = material("collar", colour, rough=0.65)
        for side in (-1, 1):
            pts = [(0.0, 0.0), (0.38, 0.10), (0.46, -0.06), (0.22, -0.30)]
            verts = [Vector((side * (open_ * 0.3 + x), -0.50 - 0.05 * (1 - x) + x * 0.42, -1.10 + z)) for x, z in pts]
            mesh = bpy.data.meshes.new("collar")
            mesh.from_pydata([tuple(v) for v in verts], [], [(0, 1, 2, 3) if side > 0 else (3, 2, 1, 0)])
            o = bpy.data.objects.new("collar", mesh)
            bpy.context.collection.objects.link(o)
            solid = o.modifiers.new("s", "SOLIDIFY")
            solid.thickness = 0.05
            bevel = o.modifiers.new("b", "BEVEL")
            bevel.width, bevel.segments = 0.02, 3
            smooth(o)
            give(o, cloth)
            if edge:
                tube([verts[0] + Vector((0, -0.03, 0)), verts[3] + Vector((0, -0.03, 0)), verts[2] + Vector((0, -0.03, 0))], 0.013, edge)

    def scarf(self, colour="#d8322a"):
        cloth = material("scarf", colour, rough=0.55, sheen=0.3, coat=0.1)
        for r, z in ((0.40, -1.03), (0.44, -1.13)):
            tube([(math.cos(TAU * i / 24) * r, 0.07 + math.sin(TAU * i / 24) * r * 0.95, z + 0.05 * math.sin(TAU * i / 24)) for i in range(24)], 0.085, cloth, cyclic=True)
        knot = Vector((0.0, -0.46, -1.20))
        ball(knot, (0.12, 0.10, 0.11), cloth, 32)
        for side in (-1, 1):
            o = ball(knot + Vector((side * 0.13, -0.03, -0.17)), (0.095, 0.05, 0.20), cloth, 32, (0, side * -0.55, 0))
            wobble(o, 0.10, 1.4, side)

    def apron(self, colour="#2f7d4f", straps=True):
        cloth = material("apron", colour, rough=0.7, sheen=0.2)
        self.chest_patch([(-0.48, -1.62), (0, -1.66), (0.48, -1.62), (0.66, -2.0), (0.72, -2.5), (-0.72, -2.5), (-0.66, -2.0)], cloth, 0.04)
        if straps:
            for side in (-1, 1):
                tube([self.on_chest(side * x, z, 0.03) for x, z in ((0.44, -1.64), (0.42, -1.48), (0.38, -1.34), (0.32, -1.24))], 0.050, cloth)

    def suit(self, colour="#2c3a55", shirt="#ffffff", tie="#c8322a", bow=False):
        cloth, white = material("suit", colour, rough=0.65, sheen=0.3), material("inner", shirt, rough=0.6)
        self.chest_patch([(-0.24, -1.22), (0.24, -1.22), (0.17, -1.6), (0.0, -2.15), (-0.17, -1.6)], white, 0.022)
        for side in (-1, 1):
            self.chest_patch([(side * 0.27, -1.21), (side * 0.52, -1.40), (side * 0.42, -1.56), (side * 0.47, -1.64), (side * 0.04, -2.25), (side * 0.12, -1.7)], cloth, 0.05)
        self.collar(shirt)
        t = material("tie", tie, rough=0.4, coat=0.2)
        if bow:
            ball((0, -0.55, -1.20), (0.065, 0.06, 0.065), t, 24)
            for side in (-1, 1):
                ball((side * 0.15, -0.54, -1.20), (0.13, 0.05, 0.095), t, 24, (0, side * 0.15, 0))
        else:
            ball(self.on_chest(0, -1.27, 0.05), (0.075, 0.05, 0.065), t, 24)
            self.chest_patch([(-0.055, -1.31), (0.055, -1.31), (0.115, -1.95), (0, -2.12), (-0.115, -1.95)], t, 0.055)

    def neckline(self, depth=0.30, width=0.34):
        """Bare skin above a round neckline."""
        self.chest_patch([(math.cos(math.radians(a)) * width, -1.20 - max(0, -math.sin(math.radians(a))) * depth + max(0, math.sin(math.radians(a))) * 0.02) for a in range(0, 360, 15)], self.skin, 0.014)

    def necklace(self, colour="#ff7a59", size=0.055, count=13):
        bead = material("bead", colour, rough=0.2, coat=0.8)
        for i in range(count):
            a = math.radians(-70 + 140 * i / (count - 1))
            ball(self.on_chest(math.sin(a) * 0.42, -1.18 - math.cos(a) * 0.24, 0.045), size, bead, 20)

    def overalls(self, colour="#3b6ea8"):
        cloth = material("denim", colour, rough=0.8, bump=0.1, bump_scale=60)
        brass = material("brass", "#e0a52c", rough=0.25, metal=0.8)
        self.chest_patch([(-0.46, -1.60), (0.46, -1.60), (0.62, -2.1), (0.7, -2.5), (-0.7, -2.5), (-0.62, -2.1)], cloth, 0.045)
        for side in (-1, 1):
            tube([self.on_chest(side * x, z, 0.035) for x, z in ((0.38, -1.68), (0.44, -1.46), (0.46, -1.32), (0.44, -1.24))], 0.070, cloth)
            ball(self.on_chest(side * 0.37, -1.70, 0.075), (0.055, 0.03, 0.055), brass, 20)

    def hood(self, colour):
        cloth = material("hood", colour, rough=0.8, sheen=0.3)
        tube([(math.cos(a) * 0.62, 0.16 + math.sin(a) * 0.50, -1.12 + 0.12 * math.sin(a)) for a in [TAU * i / 22 for i in range(22)]], 0.17, cloth, cyclic=True)
        cord = material("cord", "#fff6e6", rough=0.6)
        for side in (-1, 1):
            tube([self.on_chest(side * 0.16, -1.36, 0.10), self.on_chest(side * 0.18, -1.6, 0.05), self.on_chest(side * 0.17, -1.82, 0.05)], 0.022, cord)


def light_people():
    set_world("#fff2e2", 0.62)
    area("key", (-3.4, -4.6, 3.6), (0, 0, -0.2), 2.6, 430, "#fff1df")
    area("fill", (4.4, -3.6, 0.6), (0, 0, -0.3), 3.4, 170, "#ffe2c8")
    area("rim", (2.8, 3.6, 3.0), (0, 0, 0.1), 2.2, 520, "#fff6ea")
    area("rim2", (-3.6, 3.0, 1.6), (0, 0, 0), 2.0, 260, "#ffe9d0")


def portrait(spec, mood, size, samples):
    reset(size, samples)
    Person(spec, mood)
    light_people()
    tall = any((p if isinstance(p, str) else p[0]) in ("toque", "top_hat") for p in spec.get("parts", []))
    camera(5, target=(0, 0, 0.10 if tall else -0.10), distance=13.5, lens=100 if tall else 114)
