"""The skycrane: the descent stage that lowers Percy to the ground in the opening scene.

Run from the repo root:

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate-skycrane.py

Starts from factory-empty data and writes public/models/skycrane.glb. After `--`:
`--preview=DIR` also renders it from a few sides into DIR, over Percy.

Ours, modelled after pictures of the real one: a hexagonal frame round a central body, an arm
to each corner with a pair of engines canted outward, three propellant tanks in the bays between, two
pressurant tanks on top, and the landing radar out in front. The bridles are drawn by
the game (src/scene/skycrane.ts), since they pay out and swing.

One mesh, `skycrane`, with its origin where the bridles leave its underside, and an empty
at each nozzle's mouth, `engine_0` .. `engine_7`, whose -y points down the exhaust. Even ones are
the inner engine of each pair, the ones that burn while it hovers. Materials carry the names of
Percy's own, and the game swaps in Percy's.

Authoring is in the rover's frame (x right, y up, z back), in metres. R() turns that into
Blender's (x, -z, y), which the glTF exporter turns back with +Y up.
"""

import math
import random
import sys
import traceback
from pathlib import Path

import bpy
from mathutils import Matrix, Vector, noise

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "public" / "models" / "skycrane.glb"
ROVER_PATH = ROOT / "public" / "models" / "perseverance.glb"

# The central body, a hexagon narrowing downward.
BODY_BOTTOM, BODY_TOP = 0.03, 0.70
BODY_R_BOTTOM, BODY_R_TOP = 0.60, 0.78
# The ring on top that held it in its shell.
RING_R, RING_Y = 1.02, 1.08
# Where the engine pairs hang.
CORNER_X, CORNER_Z, CORNER_Y = 1.36, 1.02, 0.16
# How far the engines lean out, so the exhaust misses the rover.
CANT = math.radians(17)
TANK_R = 0.335
DOWN = Vector((0, -1, 0))

# Same names as Percy's materials; the values are close to its own for the preview.
MATERIALS = {
    "paint_white_base": ((0.653, 0.653, 0.692), 0.0, 0.5),
    "aluminum": ((0.965, 0.965, 0.965), 1.0, 0.28),
    "grey_brushed": ((0.61, 0.61, 0.61), 1.0, 0.75),
    "gunmetal": ((0.301, 0.283, 0.283), 1.0, 0.35),
    "gunmetal_dark": ((0.083, 0.078, 0.078), 1.0, 0.55),
    "black_krinkle": ((0.02, 0.02, 0.02), 0.0, 0.73),
    "bronze": ((0.523, 0.344, 0.203), 1.0, 0.35),
    "copper": ((0.36, 0.17, 0.11), 1.0, 0.5),
    "foil_orange": ((0.458, 0.182, 0.025), 1.0, 0.24),
}


def R(v):
    return Vector((v[0], -v[2], v[1]))


def material(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    color, metal, rough = MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    return mat


PARTS = []


def add(verts, faces, mat, bevel=0.0, smooth=35, segments=1):
    """A mesh from corners in the rover's frame."""
    mesh = bpy.data.meshes.new("part")
    mesh.from_pydata([R(v) for v in verts], [], faces)
    obj = bpy.data.objects.new("part", mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.materials.append(material(mat))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    if bevel > 0:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth))
    PARTS.append(obj)
    return obj


def frame(axis):
    """Two directions square to `axis`."""
    axis = Vector(axis).normalized()
    other = Vector((0, 1, 0)) if abs(axis.y) < 0.9 else Vector((1, 0, 0))
    u = axis.cross(other).normalized()
    return axis, u, axis.cross(u).normalized()


def lathe(at, axis, profile, mat, sides=16, smooth=35, close=True):
    """`profile`: (distance along the axis, radius) from one end to the other."""
    axis, u, v = frame(axis)
    at = Vector(at)
    verts, faces = [], []
    for along, radius in profile:
        for i in range(sides):
            a = 2 * math.pi * i / sides
            verts.append(at + axis * along + (u * math.cos(a) + v * math.sin(a)) * max(radius, 1e-4))
    for k in range(len(profile) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    if close:
        faces.append(tuple(range(sides)))
        faces.append(tuple(range((len(profile) - 1) * sides, len(profile) * sides)))
    return add(verts, faces, mat, smooth=smooth)


def tube(a, b, radius, mat="paint_white_base", sides=8, ends=0.0):
    """A strut; `ends` adds a metal fitting at each end, that much of its length."""
    a, b = Vector(a), Vector(b)
    length = (b - a).length
    lathe(a, b - a, [(0, radius), (length, radius)], mat, sides)
    if ends:
        fit = min(0.09, length * ends)
        for at, way in ((a, b - a), (b, a - b)):
            lathe(at, way, [(0, radius * 1.15), (fit * 0.7, radius * 1.35), (fit, radius * 1.02)], "gunmetal", sides)


def ball(at, radius, mat, sides=16, squash=1.0):
    rings = max(6, sides // 2)
    profile = [(-math.cos(math.pi * k / rings) * radius * squash, math.sin(math.pi * k / rings) * radius) for k in range(rings + 1)]
    return lathe(at, (0, 1, 0), profile, mat, sides, smooth=60, close=False)


def box(at, size, mat, turn=0.0, bevel=0.006, tilt=None):
    """A box about its middle, turned `turn` about y; `tilt` is a further rotation matrix."""
    m = Matrix.Rotation(turn, 3, "Y")
    if tilt is not None:
        m = m @ tilt
    h = [s / 2 for s in size]
    verts = [Vector(at) + m @ Vector((x * h[0], y * h[1], z * h[2])) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return add(verts, faces, mat, bevel)


def plate(points, thick, mat, bevel=0.004):
    """A flat panel through `points`, `thick` deep about them."""
    points = [Vector(p) for p in points]
    normal = (points[1] - points[0]).cross(points[2] - points[0]).normalized() * (thick / 2)
    n = len(points)
    verts = [p + normal for p in points] + [p - normal for p in points]
    faces = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return add(verts, faces, mat, bevel)


def crinkle(obj, cuts, depth, seed):
    """Foil: cut the faces up and push the corners about, then leave the creases sharp."""
    bpy.context.view_layer.objects.active = obj
    if cuts:
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.subdivide(number_cuts=cuts)
        bpy.ops.object.mode_set(mode="OBJECT")
    shift = Vector((seed * 7.3, seed * 3.1, seed * 5.7))
    normals = [v.normal.copy() for v in obj.data.vertices]
    for v, n in zip(obj.data.vertices, normals):
        v.co += n * depth * (noise.noise(v.co * 9 + shift) + 0.6 * noise.noise(v.co * 23 + shift))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(14))
    return obj


def pipe(points, radius, mat="aluminum", sides=6, steps=5):
    """A line of plumbing, rounded through `points`."""
    points = [Vector(p) for p in points]
    path = []
    ends = [points[0] * 2 - points[1], *points, points[-1] * 2 - points[-2]]
    for k in range(1, len(ends) - 2):
        p0, p1, p2, p3 = ends[k - 1 : k + 3]
        for s in range(steps):
            t = s / steps
            path.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t**2 + (3 * p1 - p0 - 3 * p2 + p3) * t**3))
    path.append(points[-1])
    verts, faces = [], []
    u = None
    for k, p in enumerate(path):
        along = (path[min(k + 1, len(path) - 1)] - path[max(k - 1, 0)]).normalized()
        u = frame(along)[1] if u is None else (u - along * u.dot(along)).normalized()
        v = along.cross(u)
        for i in range(sides):
            a = 2 * math.pi * i / sides
            verts.append(p + (u * math.cos(a) + v * math.sin(a)) * radius)
    for k in range(len(path) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    add(verts, faces, mat, smooth=60)


def hexagon(radius, y):
    """Corners of the frame, a flat side to the front and back."""
    return [Vector((radius * math.cos(math.pi * k / 3), y, radius * math.sin(math.pi * k / 3))) for k in range(6)]


def mix(a, b, t):
    return Vector(a) * (1 - t) + Vector(b) * t


def body():
    low, high = hexagon(BODY_R_BOTTOM, BODY_BOTTOM), hexagon(BODY_R_TOP, BODY_TOP)
    n = 6
    add(low + high, [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], "gunmetal_dark", 0.01)
    for i in range(n):
        j = (i + 1) % n
        out = (low[i] + low[j] + high[i] + high[j]).normalized()
        out.y = 0
        out = out.normalized() * 0.012
        # A panel on each side with a lip left round it, in two halves.
        for y0, y1 in ((0.06, 0.47), (0.53, 0.94)):
            corners = [mix(mix(low[i], low[j], s), mix(high[i], high[j], s), t) + out for s, t in ((0.07, y0), (0.93, y0), (0.93, y1), (0.07, y1))]
            plate(corners, 0.022, "paint_white_base", 0.006)
        tube(low[i], high[i], 0.022, "grey_brushed")
        tube(low[i], low[j], 0.022, "grey_brushed")
        tube(high[i], high[j], 0.026, "grey_brushed")
    plate(hexagon(BODY_R_TOP - 0.03, BODY_TOP + 0.015), 0.03, "paint_white_base", 0.006)
    # The ring on top, on a zigzag of struts.
    ring = hexagon(RING_R, RING_Y)
    for i in range(n):
        j = (i + 1) % n
        tube(ring[i], ring[j], 0.034, "paint_white_base", 12)
        middle = mix(high[i], high[j], 0.5)
        tube(middle, ring[i], 0.017, "paint_white_base", 8, 0.2)
        tube(middle, ring[j], 0.017, "paint_white_base", 8, 0.2)
        tube(high[i], ring[i], 0.02, "paint_white_base", 8, 0.2)
        lathe(ring[i] - Vector((0, 0.05, 0)), (0, 1, 0), [(0, 0.045), (0.09, 0.052), (0.1, 0.04), (0.14, 0.036)], "aluminum", 14)
        box(mix(ring[i], ring[j], 0.5), (0.1, 0.075, 0.075), "gunmetal", -math.pi / 3 * i - math.pi / 6 + math.pi / 2, 0.008)


def engine(at, axis, index):
    """One engine hung from `at`, firing along `axis`."""
    axis = Vector(axis).normalized()
    at = Vector(at)
    lathe(at, axis, [(-0.03, 0.05), (0.0, 0.066), (0.05, 0.066), (0.06, 0.05), (0.07, 0.05)], "aluminum", 16)
    # The chamber, with its bands.
    lathe(at, axis, [(0.06, 0.055), (0.07, 0.078), (0.215, 0.078), (0.235, 0.06), (0.275, 0.036)], "gunmetal_dark", 18)
    for d in (0.09, 0.145, 0.2):
        lathe(at, axis, [(d - 0.008, 0.077), (d - 0.007, 0.085), (d + 0.007, 0.085), (d + 0.008, 0.077)], "bronze", 18, close=False)
    # The bell: out along the outside and back up the inside.
    bell = [(0.27, 0.036), (0.3, 0.05), (0.35, 0.074), (0.42, 0.097), (0.5, 0.115), (0.585, 0.127)]
    lathe(at, axis, bell + [(0.6, 0.131), (0.6, 0.122)], "gunmetal", 24, 50, close=False)
    lathe(at, axis, [(0.6, 0.123), (0.585, 0.12)] + [(d, r - 0.006) for d, r in reversed(bell[:-1])] + [(0.27, 0.0)], "black_krinkle", 24, 50, close=False)
    lathe(at, axis, [(0.345, 0.075), (0.35, 0.083), (0.362, 0.085), (0.367, 0.08)], "gunmetal_dark", 24, close=False)
    # Throttle valve on its side, and the feed.
    _, u, _ = frame(axis)
    side = u if u.dot(Vector((at.x, 0, at.z))) < 0 else -u
    lathe(at + axis * 0.05 + side * 0.05, side, [(0, 0.032), (0.06, 0.032), (0.065, 0.024), (0.11, 0.024)], "aluminum", 12)
    pipe([at + axis * 0.05 + side * 0.15, at + axis * -0.02 + side * 0.19, at + axis * -0.12 + side * 0.12], 0.011, "copper")
    empty = bpy.data.objects.new(f"engine_{index}", None)
    bpy.context.scene.collection.objects.link(empty)
    # Its own -y is the exhaust's way; that is Blender's -z.
    empty.matrix_world = Matrix.Translation(R(at + axis * 0.6)) @ (-R(axis)).to_track_quat("Z", "Y").to_matrix().to_4x4()
    return empty


def corners():
    empties = []
    low, high = hexagon(BODY_R_BOTTOM, BODY_BOTTOM), hexagon(BODY_R_TOP, BODY_TOP)
    ring = hexagon(RING_R, RING_Y)
    for c, (sx, sz) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        end = Vector((sx * CORNER_X, CORNER_Y, sz * CORNER_Z))
        out = Vector((end.x, 0, end.z)).normalized()
        across = Vector((-out.z, 0, out.x))
        # The hexagon's corner nearest this arm.
        k = min(range(6), key=lambda i: (Vector((high[i].x, 0, high[i].z)).normalized() - out).length)
        turn = -math.atan2(out.z, out.x)
        # A box beam out to the engines, deep at the body, between two tapering webs.
        for side in (-1, 1):
            shift = across * 0.11 * side
            root = high[k] * 0.97
            plate(
                [Vector((root.x, 0.66, root.z)) + shift, Vector((low[k].x, 0.05, low[k].z)) + shift, end + shift + Vector((0, -0.05, 0)), end + shift + Vector((0, 0.07, 0))],
                0.018,
                "paint_white_base",
            )
            # A stiffener down the web, and a brace out to the next frame corner.
            tube(Vector((root.x, 0.66, root.z)) + shift * 1.15, end + shift * 1.15 + Vector((0, 0.07, 0)), 0.016, "grey_brushed")
            tube(Vector((low[k].x, 0.05, low[k].z)) + shift * 1.15, end + shift * 1.15 + Vector((0, -0.05, 0)), 0.016, "grey_brushed")
        for t in (0.3, 0.55, 0.8):
            mid = mix(Vector((high[k].x, 0.36, high[k].z)), end, t)
            box(mid, (0.02, 0.36 - 0.26 * t, 0.2), "grey_brushed", turn, 0)
        tube(ring[k], end + Vector((0, 0.09, 0)), 0.024, "paint_white_base", 10, 0.15)
        for other in ((k + 1) % 6, (k - 1) % 6):
            near = ring[other]
            if (near - end).length < 1.75:
                tube(near, end + Vector((0, 0.08, 0)), 0.018, "paint_white_base", 8, 0.12)
        # The platform the pair hangs from.
        box(end, (0.26, 0.09, 0.5), "paint_white_base", turn, 0.012)
        box(end + Vector((0, 0.06, 0)), (0.2, 0.05, 0.4), "gunmetal", turn, 0.01)
        for side, spread in ((-1, 0.145), (1, 0.145)):
            axis = DOWN * math.cos(CANT) + out * math.sin(CANT)
            hang = end + across * spread * side + Vector((0, -0.075, 0))
            empties.append(engine(hang, axis, c * 2 + (0 if side < 0 else 1)))
            for way in (-1, 1):
                tube(hang + out * 0.09 * way + Vector((0, 0.05, 0)), hang + axis * 0.1 + out * 0.03 * way, 0.009, "aluminum", 6)
        # Little thrusters for steering, two to a corner.
        for way in (across, -across):
            at = end + way * 0.27 + Vector((0, 0.03, 0))
            box(at, (0.07, 0.07, 0.06), "gunmetal_dark", turn, 0.006)
            lathe(at + way * 0.03, way + Vector((0, -0.35, 0)), [(0, 0.012), (0.02, 0.012), (0.08, 0.032), (0.081, 0.027), (0.03, 0.008)], "bronze", 12, close=False)
        # Foil round the root of the arm.
        crinkle(box(mix(high[k], end, 0.18) + Vector((0, -0.05, 0)), (0.2, 0.3, 0.26), "foil_orange", turn, 0.0), 4, 0.022, c)
    return empties


def tanks():
    for index, (x, z) in enumerate(((1.0, 0.0), (-1.0, 0.0), (0.0, 1.0))):
        out = Vector((x, 0, z))
        across = Vector((-out.z, 0, out.x))
        at = out * 1.03 + Vector((0, 0.42, 0))
        crinkle(ball(at, TANK_R, "foil_orange", 40, 1.06), 0, 0.012, index + 11)
        for tilt in (0.0,):
            lathe(at + Vector((0, tilt - 0.02, 0)), (0, 1, 0), [(0, TANK_R + 0.004), (0.003, TANK_R + 0.016), (0.037, TANK_R + 0.016), (0.04, TANK_R + 0.004)], "aluminum", 40, close=False)
        for way in (1, -1):
            lathe(at + Vector((0, way * TANK_R * 1.03, 0)), (0, way, 0), [(-0.02, 0.075), (0.012, 0.07), (0.02, 0.045), (0.05, 0.04), (0.052, 0.02)], "aluminum", 16)
        # Held off the body, and out to the arms either side. The body has a corner to the sides and a flat to the back.
        sides = x != 0
        for side in (-1, 1):
            rim = at + across * side * (TANK_R + 0.01)
            tube(rim, out * (0.57 if sides else 0.65) + across * side * 0.33 + Vector((0, 0.64, 0)), 0.014, "aluminum", 8, 0.15)
            tube(rim, out * (0.44 if sides else 0.53) + across * side * 0.28 + Vector((0, 0.08, 0)), 0.014, "aluminum", 8, 0.15)
            tube(rim, out * (1.0 if sides else 0.74) + across * side * (0.79 if sides else 0.62) + Vector((0, 0.2, 0)), 0.014, "aluminum", 8, 0.12)
        pipe([at + Vector((0, -TANK_R * 1.2, 0)), at + out * -0.1 + Vector((0, -TANK_R - 0.13, 0)), out * 0.62 + across * 0.12 + Vector((0, 0.0, 0)), out * 0.4 + across * 0.25 + Vector((0, 0.0, 0))], 0.014, "copper")
        pipe([at + Vector((0, TANK_R * 1.2, 0)), at + out * -0.1 + Vector((0, TANK_R + 0.13, 0)), out * 0.6 + Vector((0, 0.78, 0)), out * 0.3 + Vector((0, 0.8, 0))], 0.011)
    # The two pressurant tanks on the top deck.
    for side in (-1, 1):
        at = Vector((side * 0.33, BODY_TOP + 0.25, 0.12))
        ball(at, 0.205, "black_krinkle", 24)
        lathe(at - Vector((0, 0.012, 0)), (0, 1, 0), [(0, 0.206), (0.003, 0.214), (0.022, 0.214), (0.025, 0.206)], "bronze", 28, close=False)
        lathe(at + Vector((0, 0.2, 0)), (0, 1, 0), [(0, 0.035), (0.03, 0.03), (0.05, 0.015)], "aluminum", 12)
        for a in range(3):
            foot = Vector((math.cos(a * 2.094), 0, math.sin(a * 2.094))) * 0.19
            tube(at + foot * 1.02 + Vector((0, -0.02, 0)), at + foot * 1.25 + Vector((0, -0.24, 0)), 0.011, "aluminum", 6)
        pipe([at + Vector((0, 0.24, 0)), at + Vector((-side * 0.12, 0.27, -0.08)), Vector((side * 0.06, BODY_TOP + 0.2, -0.12)), Vector((side * 0.06, BODY_TOP + 0.02, -0.16))], 0.009)


def top_deck():
    y = BODY_TOP + 0.03
    rng = random.Random(4)
    for x, z, sx, sy, sz, mat in (
        (0.0, -0.38, 0.34, 0.16, 0.2, "paint_white_base"),
        (0.36, -0.33, 0.2, 0.12, 0.22, "gunmetal"),
        (-0.37, -0.32, 0.22, 0.2, 0.2, "foil_orange"),
        (0.0, 0.47, 0.3, 0.13, 0.18, "paint_white_base"),
        (0.0, 0.1, 0.16, 0.1, 0.24, "gunmetal_dark"),
    ):
        made = box((x, y + sy / 2, z), (sx, sy, sz), mat, 0, 0.01)
        if mat == "foil_orange":
            crinkle(made, 4, 0.014, 21)
        else:
            for _ in range(3):
                px, pz = x + (rng.random() - 0.5) * sx * 0.7, z + (rng.random() - 0.5) * sz * 0.6
                lathe((px, y + sy, pz), (0, 1, 0), [(0, 0.014), (0.022, 0.014)], "aluminum", 8)
    # The radio's antenna, and a whip.
    lathe((0.46, y, 0.42), (0, 1, 0), [(0, 0.05), (0.02, 0.05), (0.025, 0.036), (0.36, 0.036), (0.38, 0.02)], "paint_white_base", 16)
    tube((-0.48, y, 0.4), (-0.48, y + 0.75, 0.4), 0.007, "aluminum", 6)
    lathe((-0.48, y, 0.4), (0, 1, 0), [(0, 0.03), (0.05, 0.02), (0.07, 0.01)], "gunmetal", 10)


def radar():
    """The landing radar: six dishes on a bracket in front, each looking its own way down."""
    hub = Vector((0, 0.1, -1.24))
    for side in (-1, 1):
        tube((side * 0.3, 0.64, -0.68), hub + Vector((side * 0.27, 0.1, 0.06)), 0.02, "foil_orange", 8, 0.15)
        tube((side * 0.27, 0.07, -0.55), hub + Vector((side * 0.27, -0.02, 0.06)), 0.02, "foil_orange", 8, 0.15)
        tube((side * 0.3, 0.64, -0.68), hub + Vector((side * 0.27, -0.02, 0.06)), 0.013, "aluminum", 8, 0.12)
    crinkle(box(hub + Vector((0, 0.09, 0.03)), (0.62, 0.2, 0.22), "foil_orange", 0, 0), 5, 0.018, 31)
    box(hub + Vector((0, -0.03, 0)), (0.7, 0.03, 0.3), "grey_brushed", 0, 0.006)
    dishes = (
        (-0.25, -0.02, (-0.55, -1, -0.25)),
        (0.25, -0.02, (0.55, -1, -0.25)),
        (0.0, -0.05, (0, -1, -0.05)),
        (-0.17, -0.17, (-0.3, -0.75, -0.75)),
        (0.17, -0.17, (0.3, -0.75, -0.75)),
        (0.0, 0.14, (0, -1, 0.4)),
    )
    for x, z, way in dishes:
        at = hub + Vector((x, -0.06, z))
        way = Vector(way).normalized()
        lathe(at, way, [(-0.03, 0.03), (0.03, 0.03), (0.035, 0.088), (0.062, 0.094), (0.066, 0.088)], "gunmetal", 22)
        lathe(at, way, [(0.064, 0.086), (0.072, 0.083), (0.075, 0.06)], "paint_white_base", 22)


def underside():
    """The bridle's drum and pulleys, under the middle."""
    lathe((0, 0.05, 0), DOWN, [(0, 0.33), (0.05, 0.33), (0.06, 0.3), (0.075, 0.3)], "gunmetal", 32)
    lathe((0, -0.02, 0), DOWN, [(0, 0.17), (0.03, 0.17), (0.035, 0.1), (0.075, 0.09), (0.08, 0.06)], "aluminum", 28)
    for k in range(3):
        a = math.radians(90 + 120 * k)
        out = Vector((math.cos(a), 0, math.sin(a)))
        across = Vector((-out.z, 0, out.x))
        at = out * 0.23 + Vector((0, -0.045, 0))
        lathe(at - across * 0.014, across, [(0, 0.045), (0.006, 0.045), (0.009, 0.034), (0.019, 0.034), (0.022, 0.045), (0.028, 0.045)], "bronze", 20)
        for side in (-1, 1):
            box(at + across * 0.024 * side + Vector((0, 0.02, 0)), (0.06, 0.09, 0.008), "gunmetal_dark", -a, 0.002)
    # The reel the rover's cable comes off.
    lathe((0.34, -0.03, -0.12), (0, 0, 1), [(0, 0.09), (0.015, 0.09), (0.017, 0.06), (0.12, 0.06), (0.122, 0.09), (0.137, 0.09)], "aluminum", 24)
    box((-0.32, -0.02, -0.05), (0.2, 0.1, 0.24), "paint_white_base", 0, 0.01)
    box((-0.05, -0.01, 0.42), (0.26, 0.08, 0.12), "foil_orange", 0, 0.01)


def build():
    body()
    empties = corners()
    tanks()
    top_deck()
    radar()
    underside()
    bpy.ops.object.select_all(action="DESELECT")
    for part in PARTS:
        part.select_set(True)
    bpy.context.view_layer.objects.active = PARTS[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = obj.data.name = "skycrane"
    print("triangles", sum(len(p.vertices) - 2 for p in obj.data.polygons))
    return obj, empties


def export(obj, empties):
    bpy.ops.object.select_all(action="DESELECT")
    for item in (obj, *empties):
        item.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_PATH),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_texcoords=False,
        export_animations=False,
        check_existing=False,
    )
    print("wrote", OUT_PATH)


def preview(folder, obj):
    folder = Path(folder)
    scene = bpy.context.scene
    try:
        bpy.ops.import_scene.gltf(filepath=str(ROVER_PATH))
        for root in [o for o in bpy.context.selected_objects if o.parent is None]:
            root.location.z -= 3.0
    except Exception as exc:
        print("no rover for the preview:", exc)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 880, 640
    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.42, 0.29, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.7
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4
    sun.rotation_euler = (math.radians(40), math.radians(20), math.radians(50))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    for name, at, look, lens in (
        ("side", (4.2, 1.4, -4.0), (0, 0.2, 0), 50),
        ("below", (2.6, -2.6, -3.0), (0, 0.2, 0), 45),
        ("above", (-3.0, 3.6, 3.4), (0, 0.3, 0), 50),
        ("both", (7.5, -1.2, -7.5), (0, -1.2, 0), 50),
    ):
        cam.location = R(at)
        cam.data.lens = lens
        cam.rotation_euler = (R(look) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(folder / f"skycrane-{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obj, empties = build()
    export(obj, empties)
    for arg in sys.argv:
        if arg.startswith("--preview="):
            preview(arg.split("=", 1)[1], obj)


try:
    main()
except Exception:
    traceback.print_exc()
    sys.exit(1)
