"""The wooden tray in front of every player, seen from straight above. The client stretches its middle and keeps the
corners (a 9-slice), so one picture fits trays of every size."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scenes import *

# Half the size of the floor, the radius of its corners and the width of the picture, in Blender units.
A, B, R, VIEW = 3.7, 1.7, 0.95, 8.4


def rounded(a, b, r, steps=24):
    points = []
    for cx, cy, start in ((a - r, b - r, 0), (r - a, b - r, 90), (r - a, r - b, 180), (a - r, r - b, 270)):
        for i in range(steps + 1):
            t = math.radians(start + 90 * i / steps)
            points.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return points


def sweep(path, profile, mat):
    verts, faces, n, m = [], [], len(path), len(profile)
    for i, (x, y) in enumerate(path):
        x0, y0 = path[i - 1]
        x1, y1 = path[(i + 1) % n]
        normal = Vector((y1 - y0, -(x1 - x0), 0)).normalized()
        for out, h in profile:
            verts.append((x + normal.x * out, y + normal.y * out, h))
    for i in range(n):
        k = (i + 1) % n
        for j in range(m - 1):
            faces.append((i * m + j, k * m + j, k * m + j + 1, i * m + j + 1))
    mesh = bpy.data.meshes.new("lip")
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("lip", mesh)
    bpy.context.collection.objects.link(obj)
    smooth(obj, 1)
    return give(obj, mat)


def grain(name, light, dark, coat, rough, stretch=(0.42, 5.2, 5.2)):
    def build(nodes, links, coords):
        n = nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Distortion"].default_value = 1.5, 8, 0.7
        links.new(mapped(nodes, links, coords, stretch), n.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.28, 0.72
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = srgb(dark), srgb(light)
        links.new(n.outputs["Fac"], ramp.inputs[0])
        return ramp.outputs[0], n.outputs["Fac"]
    return textured(name, build, rough, 0.12, 0.015, coat)


def tray(samples, width):
    reset(width, samples, True, 0.0, width // 2)
    set_world("#ffe9cf", 0.55)
    area("key", (-1.5, 5.5, 5.0), (0, 0, 0), 3.0, 620, "#fff0da")
    area("fill", (2.5, -5.5, 4.0), (0, 0, 0), 5.0, 90, "#ffd9b0")
    camera(90, VIEW, (0, 0, 0))
    floor = grain("floor", "#7d4a29", "#5e351b", 0.15, 0.55)
    lip = grain("lip", "#a86a3a", "#7d4825", 0.6, 0.30, (0.9, 2.6, 2.6))
    outline = rounded(A, B, R)
    extrude_outline(outline, 0.06, floor, 0.0, "floor", (0, 0, -0.06))
    sweep(outline, [(-0.02, 0.0), (0.02, 0.06), (0.05, 0.20), (0.11, 0.27), (0.19, 0.28), (0.26, 0.23), (0.30, 0.12), (0.31, -0.05)], lip)
    render("ui/tray.png")


if __name__ == "__main__":
    quick = "--quick" in args()
    tray(24 if quick else 160, 800 if quick else 1600)
