"""The hardware Percy fits: every upgrade part on Ginny, and the Sample rack on Percy's deck.

Run from the repo root, with Blender or with its Python module (`pip install bpy`):

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate-upgrades.py
  python3 scripts/generate-upgrades.py

Writes public/models/ginny_parts.glb and public/models/sample_rack.glb.

Ginny's parts are modelled in place, in her own frame (metres from her feet, x right, y up,
z back, as in ingenuity.glb), so where a part sits is decided here and nowhere else. Each is
an object named after its upgrade id, with its origin at the point it is bolted on by; a part
that moves on its own has a name with a suffix (`gyro-1_wheel`). src/scene/upgradeParts.ts
puts them on. Three kinds are modelled about their own origin instead, and placed by the
game: the sample arm (along -y), the leg parts (+y toward the foot), and the rotor's pitch
links (z along the blades).

Her body is 0.16 m square, from y 0.131 (the belly) to 0.272; the panel's cells are at 0.486
and its rim at 0.491. Under the belly: the camera at the front, the charge socket in the
middle, which must stay open to Percy's pad charger from below, the landing laser (15 mm across,
src/config/laser.ts) just ahead of it on the left, and the packs at the back.

Materials named as Ginny's or Percy's own (gunmetal, aluminum, ...) are swapped for them in
the game. R() turns the game's frame into Blender's, which the exporter turns back.
"""

import math
import sys
import traceback
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "public" / "models"

BELLY = 0.131
CELLS = 0.486


def R(x, y, z):
    return Vector((x, -z, y))


def srgb(value):
    value = value.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(value[i : i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


# colour, metalness, roughness, glow
MATERIALS = {
    # Ginny's and Percy's own.
    "gunmetal": ((0.301, 0.283, 0.283, 1.0), 1.0, 0.35, 0),
    "gunmetal_dark": ((0.083, 0.078, 0.078, 1.0), 1.0, 0.55, 0),
    "aluminum": ((0.965, 0.965, 0.965, 1.0), 1.0, 0.28, 0),
    "gold": ((1.0, 0.631, 0.051, 1.0), 1.0, 0.5, 0),
    "paint_white_base": ((0.653, 0.653, 0.692, 1.0), 0.0, 0.5, 0),
    # Ours.
    "part_foil": (srgb("#c9a24a"), 0.8, 0.34, 0),
    "part_strap": (srgb("#2b2826"), 0.1, 0.75, 0),
    "part_white": (srgb("#d8d2c4"), 0.1, 0.5, 0),
    "part_orange": (srgb("#e08a4c"), 0.25, 0.45, 0),
    "part_teal": (srgb("#4f827d"), 0.45, 0.38, 0),
    "part_grey": (srgb("#8c939c"), 0.5, 0.42, 0),
    "part_black": (srgb("#1b1b1e"), 0.3, 0.45, 0),
    "part_shell": (srgb("#c9cdd2"), 0.35, 0.32, 0),
    "part_copper": (srgb("#c67b4e"), 0.9, 0.32, 0),
    "part_cable": (srgb("#b5562c"), 0.0, 0.55, 0),
    "part_cells_wide": (srgb("#16233f"), 0.35, 0.22, 0),
    "part_cells_tandem": (srgb("#35245c"), 0.4, 0.2, 0),
    "part_lens": (srgb("#0f1830"), 0.2, 0.05, 0),
    "part_window": (srgb("#3fa7c9"), 0.2, 0.1, 0.25),
    "part_lamp": (srgb("#fff6d8"), 0.0, 0.3, 0.5),
    "part_dome": (srgb("#7fe3ff"), 0.1, 0.15, 0.5),
}


def material(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    color, metal, rough, glow = MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    if glow:
        bsdf.inputs["Emission Color"].default_value = color
        bsdf.inputs["Emission Strength"].default_value = glow
    return mat


# --- Shapes. Points and axes are in the game's frame. -----------------------------------------

AXES = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}


def made(name, verts, faces, mat, smooth=35.0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.materials.append(material(mat))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth))
    return obj


def bevelled(obj, width, segments=2):
    if width > 0:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = width
        mod.segments = segments
        mod.limit_method = "ANGLE"
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    return obj


def turned(profile, at, axis, mat, sides=20):
    """A lathe: `profile` is (radius, distance along the axis from `at`), open ends capped."""
    along = Vector(AXES[axis] if isinstance(axis, str) else axis).normalized()
    side = along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
    other = along.cross(side)
    base = Vector(at)
    verts, faces = [], []
    for r, d in profile:
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(R(*(base + along * d + (side * math.cos(a) + other * math.sin(a)) * r)))
    rows = len(profile)
    for i in range(rows - 1):
        for k in range(sides):
            n = (k + 1) % sides
            faces.append((i * sides + k, i * sides + n, (i + 1) * sides + n, (i + 1) * sides + k))
    faces.append(tuple(range(sides)))
    faces.append(tuple(range((rows - 1) * sides, rows * sides)))
    return made("turned", verts, faces, mat)


def rod(a, b, radius, mat, sides=12, end=None):
    a, b = Vector(a), Vector(b)
    return turned([(radius, 0), (end if end is not None else radius, (b - a).length)], a, b - a, mat, sides)


def ring(radius, tube, at, axis, mat, sides=24, around=8):
    """A torus."""
    along = Vector(AXES[axis] if isinstance(axis, str) else axis).normalized()
    side = along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
    other = along.cross(side)
    base = Vector(at)
    path = [base + (side * math.cos(2 * math.pi * k / sides) + other * math.sin(2 * math.pi * k / sides)) * radius for k in range(sides)]
    return pipe(path, tube, mat, around, closed=True)


def pipe(path, radius, mat, around=8, closed=False):
    """A tube along a list of points, for cables and springs."""
    path = [Vector(p) for p in path]
    count = len(path)
    verts, faces = [], []
    normal = None
    for i, p in enumerate(path):
        before = path[i - 1] if i > 0 or closed else p
        after = path[(i + 1) % count] if i < count - 1 or closed else p
        along = (after - before).normalized()
        if normal is None:
            normal = along.cross(Vector((0, 1, 0)) if abs(along.y) < 0.9 else Vector((1, 0, 0)))
        normal = (normal - along * normal.dot(along)).normalized()
        across = along.cross(normal)
        for k in range(around):
            a = 2 * math.pi * k / around
            verts.append(R(*(p + (normal * math.cos(a) + across * math.sin(a)) * radius)))
    for i in range(count if closed else count - 1):
        j = (i + 1) % count
        for k in range(around):
            n = (k + 1) % around
            faces.append((i * around + k, i * around + n, j * around + n, j * around + k))
    if not closed:
        faces.append(tuple(range(around)))
        faces.append(tuple(range((count - 1) * around, count * around)))
    return made("pipe", verts, faces, mat, 60)


def bend(a, b, c, steps=8):
    """Points along a smooth curve from a to c, pulled toward b."""
    a, b, c = Vector(a), Vector(b), Vector(c)
    return [a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t for t in (i / steps for i in range(steps + 1))]


def box(size, at, mat, bevel=0.0, turn=None, segments=2):
    """`turn` is (axis, radians) about the box's middle."""
    x, y, z = (s / 2 for s in size)
    spin = Matrix.Rotation(turn[1], 3, Vector(AXES[turn[0]])) if turn else Matrix.Identity(3)
    corners = [Vector((sx * x, sy * y, sz * z)) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    verts = [R(*(Vector(at) + spin @ c)) for c in corners]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return bevelled(made("box", verts, faces, mat), bevel, segments)


def screws(points, axis, mat="aluminum", radius=0.0016, proud=0.001):
    return [turned([(radius, -0.0005), (radius, proud * 0.6), (radius * 0.7, proud)], p, axis, mat, 6) for p in points]


def part(name, origin, pieces):
    pieces = [p for piece in pieces for p in (piece if isinstance(piece, list) else [piece])]
    bpy.ops.object.select_all(action="DESELECT")
    for p in pieces:
        p.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    if len(pieces) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = obj.data.name = name
    bpy.context.scene.cursor.location = R(*origin)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return obj


# --- Ginny ------------------------------------------------------------------------------------


def batteries():
    # Extra battery pack: gold foil under the back of the belly, held by two straps.
    z = 0.054
    y = 0.1185
    p = [box((0.112, 0.02, 0.05), (0, y, z), "part_foil", 0.0035, segments=3)]
    for x in (-0.034, 0.034):
        p.append(box((0.011, 0.0225, 0.0525), (x, y, z), "part_strap", 0.003))
        p.append(box((0.013, 0.006, 0.002), (x, y, z + 0.027), "aluminum", 0.0005))
        p += screws([(x, y, z + 0.028)], "z")
    p.append(box((0.02, 0.012, 0.004), (0, y, z + 0.026), "gunmetal", 0.001))
    p += [rod((s * 0.005, y, z + 0.0275), (s * 0.005, y, z + 0.031), 0.0025, "gold") for s in (-1, 1)]
    p.append(pipe(bend((0.005, y, z + 0.031), (0.02, y + 0.004, z + 0.04), (0.02, 0.137, z + 0.028)), 0.0016, "part_cable"))
    part("battery-pack", (0, BELLY, z), p)

    # Dense cells: a second, ribbed pack under it, ten cells side by side in a pale case.
    y = 0.0975
    p = [box((0.112, 0.004, 0.05), (0, y + 0.0085, z), "part_white", 0.0012), box((0.112, 0.004, 0.05), (0, y - 0.0085, z), "part_white", 0.0012)]
    for k in range(10):
        x = -0.0495 + k * 0.011
        p.append(turned([(0.003, -0.0235), (0.0048, -0.0225), (0.0048, 0.0225), (0.003, 0.0235)], (x, y, z), "z", "gunmetal" if k % 2 else "part_grey", 12))
    for s in (-1, 1):
        p.append(box((0.106, 0.0035, 0.0015), (0, y, z + s * 0.0245), "part_copper", 0.0004))
        p.append(box((0.003, 0.021, 0.05), (s * 0.0555, y, z), "part_white", 0.001))
        p.append(box((0.008, 0.026, 0.012), (s * 0.0595, y + 0.004, z), "gunmetal", 0.001))
    part("battery-dense", (0, BELLY, z), p)

    # Solid-state pack: a slab across the body's front, on a frame, with cooling fins.
    y, z = 0.2, -0.09
    p = [box((0.122, 0.07, 0.006), (0, y, -0.081), "gunmetal", 0.0015), box((0.112, 0.062, 0.014), (0, y, z), "part_teal", 0.004, segments=3)]
    for k in range(9):
        p.append(box((0.0035, 0.04, 0.005), (-0.036 + k * 0.009, y - 0.004, z - 0.0085), "part_teal", 0.0008))
    p.append(box((0.084, 0.006, 0.002), (0, y + 0.024, z - 0.007), "part_orange", 0.0006))
    p += screws([(sx * 0.057, y + sy * 0.031, -0.084) for sx in (-1, 1) for sy in (-1, 1)], (0, 0, -1), radius=0.0022, proud=0.0016)
    p.append(rod((0.05, y - 0.02, z - 0.006), (0.05, y - 0.02, z - 0.012), 0.0035, "gold"))
    p.append(pipe(bend((0.05, y - 0.02, z - 0.012), (0.052, y - 0.062, z - 0.016), (0.05, 0.133, -0.07)), 0.002, "part_cable"))
    part("battery-solid", (0, y, -0.078), p)

    # Backup cell: two round cells in a cradle on her left side.
    x, y = -0.0925, 0.2
    p = [box((0.004, 0.056, 0.056), (-0.082, y, 0.002), "gunmetal", 0.001)]
    for dy in (-0.0125, 0.0125):
        p.append(turned([(0.008, -0.034), (0.0108, -0.032), (0.0108, 0.032), (0.008, 0.034)], (x, y + dy, 0.002), "z", "part_white", 20))
        p.append(turned([(0.011, -0.0245), (0.011, -0.0185)], (x, y + dy, 0.002), "z", "part_orange", 20))
        p.append(rod((x, y + dy, 0.035), (x, y + dy, 0.039), 0.0035, "gold"))
    for dz in (-0.009, 0.021):
        p.append(box((0.0125, 0.051, 0.006), (x - 0.0012, y, 0.002 + dz), "part_strap", 0.002))
    p.append(box((0.004, 0.027, 0.0025), (x, y, 0.0405), "part_copper", 0.0006))
    part("backup-cell", (-0.08, y, 0.002), p)


def radio():
    # Bigger mast, on the gold plate beside the stock whip. It sways about its foot.
    x, z = 0.0, 0.002
    foot = 0.4925
    p = [turned([(0.011, 0), (0.011, 0.003), (0.0075, 0.005), (0.0055, 0.011), (0.0042, 0.012)], (x, foot, z), "y", "gunmetal", 20)]
    p += screws([(x + 0.0085 * math.cos(a), foot + 0.003, z + 0.0085 * math.sin(a)) for a in (0.6, 2.2, 3.7, 5.3)], "y", radius=0.0011)
    turns = [(x + 0.0042 * math.cos(t), foot + 0.012 + 0.018 * t / (12 * math.pi), z + 0.0042 * math.sin(t)) for t in (i * math.pi / 5 for i in range(61))]
    p.append(pipe(turns, 0.0009, "aluminum", 6))
    p.append(turned([(0.0024, 0.01), (0.0024, 0.075), (0.0018, 0.078), (0.0014, 0.18)], (x, foot, z), "y", "part_white", 12))
    p.append(turned([(0.0026, 0.074), (0.0046, 0.077), (0.0046, 0.094), (0.0026, 0.097)], (x, foot, z), "y", "part_copper", 16))
    p.append(turned([(0.0024, 0.178), (0.0046, 0.181), (0.0052, 0.185), (0.0036, 0.1895), (0.001, 0.191)], (x, foot, z), "y", "part_orange", 14))
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        p.append(rod((x, foot + 0.15, z), (x + 0.02 * math.cos(a), foot + 0.156, z + 0.02 * math.sin(a)), 0.0009, "aluminum", 6))
    part("antenna-mast", (x, foot, z), p)

    # Stronger transmitter: a finned amplifier on the panel, wired to the plate, and its own twin whip.
    x, z = 0.035, -0.05
    p = [box((0.042, 0.004, 0.032), (x, CELLS + 0.002, z), "gunmetal", 0.001), box((0.036, 0.011, 0.026), (x, CELLS + 0.0095, z), "part_foil", 0.0015)]
    for k in range(6):
        p.append(box((0.0018, 0.006, 0.024), (x - 0.0125 + k * 0.005, CELLS + 0.018, z), "gunmetal_dark", 0.0004))
    p += screws([(x + sx * 0.019, CELLS + 0.004, z + sz * 0.0135) for sx in (-1, 1) for sz in (-1, 1)], "y", radius=0.0012)
    p.append(pipe(bend((x - 0.018, CELLS + 0.009, z + 0.004), (0.004, CELLS + 0.01, z + 0.01), (0.004, foot, -0.008)), 0.0015, "part_cable"))
    part("antenna-power", (x, CELLS, z), p)
    wx = x + 0.0145
    base = CELLS + 0.015
    p = [turned([(0.0038, 0), (0.0038, 0.006), (0.0016, 0.009), (0.0011, 0.115), (0.0019, 0.116), (0.0019, 0.119)], (wx, base, z), "y", "part_white", 10)]
    for h, w in ((0.07, 0.034), (0.088, 0.027), (0.106, 0.02)):
        p.append(rod((wx - w / 2, base + h, z), (wx + w / 2, base + h, z), 0.0009, "aluminum", 6))
    part("antenna-power_whip", (wx, base, z), p)


def solar():
    # Wider cells: a framed wing on each end of the panel, on two hinges and a brace.
    y = 0.485
    p = []
    for s in (-1, 1):
        near, far = 0.2175, 0.3045
        mid = s * (near + far) / 2
        p.append(box((far - near, 0.0035, 0.162), (mid, y - 0.0015, 0.002), "gunmetal_dark", 0.001))
        for zz in (-0.0795, 0.0835):
            p.append(box((far - near, 0.006, 0.003), (mid, y, zz), "aluminum", 0.0008))
        for xx in (near + 0.0015, far - 0.0015):
            p.append(box((0.003, 0.006, 0.166), (s * xx, y, 0.002), "aluminum", 0.0008))
        for i in range(3):
            for k in range(6):
                p.append(box((0.0258, 0.0012, 0.0248), (s * (near + 0.0168 + i * 0.0267), y + 0.0008, -0.0638 + k * 0.0263), "part_cells_wide", 0.0))
            p.append(box((0.0008, 0.0014, 0.156), (s * (near + 0.0168 + i * 0.0267), y + 0.0009, 0.002), "aluminum"))
        for zz in (-0.05, 0.054):
            p.append(box((0.012, 0.004, 0.012), (s * 0.2135, y - 0.004, zz), "gunmetal", 0.0008))
            p.append(rod((s * 0.2145, y - 0.0015, zz - 0.007), (s * 0.2145, y - 0.0015, zz + 0.007), 0.0026, "aluminum", 10))
            p.append(rod((s * 0.17, y - 0.008, zz), (s * 0.27, y - 0.0045, zz), 0.0018, "aluminum", 8))
    part("solar-wide", (0, y, 0.002), p)

    # Layered cells: a violet wing front and back, each two sheets deep with a gap between.
    p = []
    for s in (-1, 1):
        near, far = 0.0855, 0.1525
        mid = 0.002 + s * (near + far) / 2
        depth = far - near
        p.append(box((0.41, 0.0018, depth - 0.008), (0, y - 0.0065, mid), "part_cells_wide", 0.0004))
        p.append(box((0.418, 0.003, depth), (0, y - 0.001, mid), "gunmetal_dark", 0.0008))
        for zz in (near + 0.0015, far - 0.0015):
            p.append(box((0.421, 0.0055, 0.003), (0, y, 0.002 + s * zz), "part_foil", 0.0008))
        for xx in (-0.2095, 0.2095):
            p.append(box((0.003, 0.0055, depth), (xx, y, mid), "part_foil", 0.0008))
        for i in range(12):
            for k in range(2):
                p.append(box((0.0335, 0.0014, 0.0295), (-0.1903 + i * 0.0346, y + 0.0009, 0.002 + s * (near + 0.0185 + k * 0.0302)), "part_cells_tandem"))
        for xx in (-0.14, 0, 0.14):
            p.append(box((0.014, 0.004, 0.012), (xx, y - 0.004, 0.002 + s * 0.0825), "gunmetal", 0.0008))
            p.append(rod((xx, y - 0.0105, 0.002 + s * 0.05), (xx, y - 0.008, 0.002 + s * 0.14), 0.0018, "aluminum", 8))
    part("solar-tandem", (0, y, 0.002), p)


def panel_top():
    # Gust damper: a reaction wheel in an open cage, on the panel.
    x, z = 0.088, 0.018
    y = CELLS
    p = [turned([(0.034, 0), (0.034, 0.003), (0.032, 0.004)], (x, y, z), "y", "gunmetal", 32)]
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        p.append(rod((x + 0.0315 * math.cos(a), y + 0.003, z + 0.0315 * math.sin(a)), (x + 0.0315 * math.cos(a), y + 0.022, z + 0.0315 * math.sin(a)), 0.0018, "aluminum", 8))
        p.append(rod((x, y + 0.0225, z), (x + 0.0315 * math.cos(a), y + 0.0225, z + 0.0315 * math.sin(a)), 0.0014, "aluminum", 8))
    p.append(ring(0.0315, 0.0022, (x, y + 0.0225, z), "y", "aluminum", 36))
    p.append(turned([(0.006, 0.0205), (0.006, 0.025), (0.004, 0.0265)], (x, y, z), "y", "part_orange", 16))
    part("gyro-1", (x, y, z), p)
    p = [turned([(0.0275, -0.0045), (0.0285, -0.0035), (0.0285, 0.0035), (0.0275, 0.0045), (0.0215, 0.0045), (0.0205, 0.002), (0.0205, -0.002), (0.0215, -0.0045), (0.0275, -0.0045)], (x, y + 0.012, z), "y", "part_grey", 36)]
    p.append(turned([(0.005, -0.006), (0.005, 0.006)], (x, y + 0.012, z), "y", "gunmetal", 16))
    for k in range(5):
        a = k * 2 * math.pi / 5
        p.append(rod((x + 0.004 * math.cos(a), y + 0.012, z + 0.004 * math.sin(a)), (x + 0.022 * math.cos(a), y + 0.012, z + 0.022 * math.sin(a)), 0.002, "part_orange", 8))
    part("gyro-1_wheel", (x, y + 0.012, z), p)


def belly():
    # Resource scanner: dome down between the long lens and the spectrometer.
    x, y, z = 0.0315, 0.130, -0.052
    p = [turned([(0.0215, 0), (0.0215, 0.0025), (0.018, 0.004), (0.0165, 0.012), (0.0185, 0.014), (0.0185, 0.017), (0.0155, 0.0185)], (x, y, z), "y", "part_grey", 28)]
    p.append(turned([(0.0172, 0.0065), (0.0172, 0.0095)], (x, y, z), "y", "part_orange", 28))
    p.append(turned([(0.0135 * math.cos(t), 0.0183 + 0.0125 * math.sin(t)) for t in (i * math.pi / 2 / 7 for i in range(7))] + [(0.0004, 0.0308)], (x, y, z), "y", "part_dome", 24))
    for k in range(3):
        a = 0.4 + k * 2 * math.pi / 3
        p.append(rod((x + 0.0165 * math.cos(a), y + 0.017, z + 0.0165 * math.sin(a)), (x + 0.0155 * math.cos(a), y + 0.0255, z + 0.0155 * math.sin(a)), 0.0012, "gunmetal", 6))
    p += screws([(x + 0.0195 * math.cos(a), y + 0.0025, z + 0.0195 * math.sin(a)) for a in (0, 1.57, 3.14, 4.71)], "y", radius=0.0011)
    scanner = part("scanner-1", (x, y, z), p)
    scanner.data.transform(Matrix.Rotation(math.pi, 4, "X") @ Matrix.Scale(0.6, 4))

    # Charge lead: contact pads round the belly socket, fed by a heavy cable from the packs.
    p = [turned([(0.0235, 0.0), (0.0285, 0.0), (0.0285, 0.006), (0.0235, 0.0085), (0.0235, 0.0)], (0, 0.1215, 0), "y", "part_black", 32)]
    for k in range(8):
        a = math.pi / 8 + k * math.pi / 4
        p.append(turned([(0.0021, 0), (0.0021, 0.0016)], (0.026 * math.cos(a), 0.1205, 0.026 * math.sin(a)), "y", "gold", 10))
    for s in (-1, 1):
        p.append(pipe(bend((s * 0.024, 0.126, 0.0145), (s * 0.034, 0.1265, 0.024), (s * 0.04, 0.1285, 0.034)), 0.0026, "part_cable"))
    part("charge-lead", (0, BELLY, 0), p)

    # Charge converter: a finned box beside the socket.
    x, z = -0.056, 0.004
    p = [box((0.034, 0.013, 0.036), (x, 0.1245, z), "part_grey", 0.002)]
    for k in range(6):
        p.append(box((0.03, 0.005, 0.002), (x, 0.1165, z - 0.0135 + k * 0.0054), "gunmetal_dark", 0.0005))
    p.append(box((0.003, 0.006, 0.026), (x - 0.0175, 0.1245, z), "part_orange", 0.0006))
    for dz in (-0.007, 0.007):
        p.append(pipe(bend((x + 0.017, 0.124, z + dz), (x + 0.026, 0.1215, z + dz), (-0.0265, 0.1255, z + dz)), 0.0019, "part_copper"))
    part("charge-converter", (x, BELLY, z), p)

    # Cameras: a lens in a clamp under the camera, aimed ahead and down. Telephoto, then the Long lens in its place.
    aim = Vector((0, -math.cos(0.75), -math.sin(0.75)))
    root = Vector((0, 0.1225, -0.047))
    clamp = lambda r: [box((0.03, 0.006, 0.026), (0, 0.1285, -0.045), "gunmetal", 0.0015)] + [
        box((0.004, 0.02, 0.02), (s * (r + 0.0015), 0.119, -0.049), "gunmetal", 0.0012) for s in (-1, 1)
    ]
    p = clamp(0.0105)
    p.append(turned([(0.0085, -0.006), (0.0105, -0.004), (0.0105, 0.01), (0.0095, 0.011), (0.0095, 0.02), (0.012, 0.022), (0.012, 0.03), (0.0095, 0.03), (0.0095, 0.026)], root, aim, "part_black", 24))
    p.append(turned([(0.0111, 0.012), (0.0111, 0.0145)], root, aim, "gold", 24))
    p.append(turned([(0.0095, 0.0262), (0.006, 0.0276), (0.001, 0.0282)], root, aim, "part_lens", 20))
    part("camera-tele", (0, BELLY, -0.045), p)
    p = clamp(0.013)
    p.append(turned([(0.009, -0.008), (0.013, -0.005), (0.013, 0.012), (0.0115, 0.0135), (0.0115, 0.024), (0.0155, 0.029), (0.0155, 0.043), (0.0168, 0.044), (0.0172, 0.056), (0.0158, 0.056), (0.0145, 0.045)], root, aim, "part_black", 28))
    for a, b, r in ((0.015, 0.018, 0.0132), (0.0195, 0.0215, 0.0132), (0.0375, 0.0405, 0.0162)):
        p.append(turned([(r, a), (r, b)], root, aim, "gold" if r > 0.015 else "aluminum", 28))
    p.append(turned([(0.0145, 0.0452), (0.009, 0.0482), (0.001, 0.0495)], root, aim, "part_lens", 24))
    part("camera-2", (0, BELLY, -0.045), p)

    # Spectrometer: a box on the belly's right front corner, its window facing down.
    x, z = 0.061, -0.047
    p = [box((0.028, 0.022, 0.036), (x, 0.1195, z), "part_grey", 0.0025), box((0.03, 0.003, 0.038), (x, 0.1295, z), "gunmetal", 0.0008)]
    p.append(turned([(0.0098, 0), (0.0098, 0.004), (0.0078, 0.0045), (0.0078, 0.002)], (x, 0.109, z - 0.005), (0, -1, 0), "gunmetal_dark", 24))
    p.append(turned([(0.0078, 0.0018), (0.003, 0.0026), (0.0005, 0.0028)], (x, 0.109, z - 0.005), (0, -1, 0), "part_window", 20))
    p += [turned([(0.0024, 0), (0.0024, 0.0025)], (x + dx, 0.109, z + 0.0115), (0, -1, 0), "part_lens" if dx < 0 else "gold", 10) for dx in (-0.005, 0.005)]
    p.append(box((0.0015, 0.004, 0.026), (x + 0.0142, 0.122, z), "part_orange", 0.0004))
    p.append(pipe(bend((x - 0.004, 0.122, z + 0.018), (x - 0.004, 0.121, z + 0.03), (x - 0.008, 0.1315, z + 0.03)), 0.0015, "part_cable"))
    part("spectrometer", (x, BELLY, z), p)

    # Landing light: a lamp in a yoke on the left front corner, tipped the way its beam goes (LandingLight.tsx).
    x, z = -0.061, -0.047
    beam = Vector((0, -math.sin(0.75), -math.cos(0.75)))
    lamp = Vector((x, 0.1135, z))
    p = [box((0.032, 0.004, 0.02), (x, 0.129, z), "gunmetal", 0.001)]
    for s in (-1, 1):
        p.append(box((0.003, 0.018, 0.01), (x + s * 0.0155, 0.119, z), "gunmetal", 0.001))
        p.append(rod((x + s * 0.013, lamp.y, z), (x + s * 0.0185, lamp.y, z), 0.0028, "aluminum", 10))
    p.append(turned([(0.005, -0.013), (0.0085, -0.011), (0.0095, -0.002), (0.0128, 0.004), (0.0135, 0.009), (0.0122, 0.0095), (0.0115, 0.006)], lamp, beam, "part_black", 24))
    p.append(turned([(0.0117, 0.0062), (0.007, 0.0078), (0.0005, 0.0084)], lamp, beam, "part_lamp", 24))
    for d in (-0.0085, -0.0055):
        p.append(turned([(0.0106, d), (0.0106, d + 0.0014)], lamp, beam, "gunmetal", 20))
    part("light-1", (x, BELLY, z), p)

    # Winch: a drum wound with line between two cheeks, right of the socket, its line led in to a roller.
    x, z = 0.057, 0.004
    y = 0.111
    p = [box((0.036, 0.004, 0.04), (x, 0.129, z), "gunmetal", 0.001)]
    for s in (-1, 1):
        zz = z + s * 0.0165
        p.append(box((0.026, 0.026, 0.003), (x, 0.117, zz), "aluminum", 0.0012))
        p.append(turned([(0.0045, 0), (0.0045, 0.003), (0.003, 0.004)], (x, y, zz + s * 0.0014), (0, 0, s), "gunmetal", 14))
        p.append(box((0.018, 0.005, 0.0025), (x - 0.018, 0.111, z + s * 0.0065), "aluminum", 0.0008))
    wound = [(0.004, -0.0145)]
    for k in range(13):
        wound += [(0.0094, -0.0138 + k * 0.00212), (0.0105, -0.01274 + k * 0.00212)]
    p.append(turned(wound + [(0.0094, 0.0138), (0.004, 0.0145)], (x, y, z), "z", "part_white", 20))
    for s in (-1, 1):
        p.append(turned([(0.0125, 0), (0.0125, 0.0012)], (x, y, z + s * 0.0141 - 0.0006), "z", "gunmetal", 24))
    p.append(turned([(0.0085, 0), (0.0085, 0.01), (0.006, 0.012)], (x, y, z + 0.018), "z", "part_orange", 18))
    p.append(turned([(0.0042, -0.0055), (0.0028, -0.002), (0.0028, 0.002), (0.0042, 0.0055)], (x - 0.0245, 0.111, z), "z", "gunmetal_dark", 14))
    p.append(rod((x - 0.0245, 0.111, z - 0.009), (x - 0.0245, 0.111, z + 0.009), 0.0014, "aluminum", 8))
    part("winch-1", (x, BELLY, z), p)

    # Ground radar: a flat antenna on four posts, under the packs, clear of the socket.
    y, z = 0.081, 0.055
    p = [box((0.15, 0.0035, 0.058), (0, y, z), "part_white", 0.0012)]
    for sx in (-1, 1):
        p.append(made("bowtie", [R(sx * 0.004, y - 0.0022, z - 0.003), R(sx * 0.004, y - 0.0022, z + 0.003), R(sx * 0.066, y - 0.0022, z + 0.024), R(sx * 0.066, y - 0.0022, z - 0.024),
                                 R(sx * 0.004, y - 0.001, z - 0.003), R(sx * 0.004, y - 0.001, z + 0.003), R(sx * 0.066, y - 0.001, z + 0.024), R(sx * 0.066, y - 0.001, z - 0.024)],
                      [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "part_copper"))
        p.append(box((0.003, 0.0055, 0.058), (sx * 0.075, y, z), "part_orange", 0.0008))
        for sz in (-1, 1):
            p.append(rod((sx * 0.0695, y, z + sz * 0.022), (sx * 0.0695, 0.134, z + sz * 0.018), 0.0023, "aluminum", 10))
            p.append(turned([(0.004, 0), (0.004, 0.0025)], (sx * 0.0695, y + 0.0015, z + sz * 0.022), "y", "gunmetal", 10))
    p.append(turned([(0.006, 0), (0.006, 0.003), (0.003, 0.004)], (0, y - 0.0015, z), (0, -1, 0), "gunmetal", 16))
    part("radar-1", (0, BELLY, z), p)


def back():
    # Sample boxes: a lidded box each side of the sample arm, two tube caps showing in the lid.
    for name, s in (("sample-box-1", 1), ("sample-box-2", -1)):
        x, y, z = s * 0.048, 0.2, 0.0965
        p = [box((0.05, 0.05, 0.004), (x, y, 0.083), "gunmetal", 0.001), box((0.044, 0.046, 0.024), (x, y, z), "part_white", 0.003, segments=3)]
        p.append(box((0.047, 0.007, 0.0265), (x, y + 0.0245, z), "part_orange", 0.002))
        for dx in (-0.01, 0.01):
            p.append(turned([(0.0068, 0), (0.0068, 0.003), (0.005, 0.0042)], (x + dx, y + 0.0275, z), "y", "aluminum", 18))
        p.append(box((0.01, 0.012, 0.0025), (x, y + 0.018, z + 0.0132), "gunmetal", 0.0007))
        for dy in (-0.004, -0.013):
            p.append(box((0.034, 0.003, 0.002), (x, y + dy, z + 0.012), "part_grey", 0.0007))
        p += screws([(x + sx * 0.0232, y + sy * 0.0215, 0.085) for sx in (-1, 1) for sy in (-1, 1)], "z", radius=0.0012)
        part(name, (x, y, 0.082), p)


def fairing():
    # Smooth fairing: a shell over the carbon top plate that closes in round the mast.
    rows = 9
    sides = 64
    verts, faces = [], []

    def outline(share, k, inset=0.0):
        """From a rounded square at the plate's edge to a circle round the mast."""
        a = 2 * math.pi * (k + 0.5) / sides
        power = 7.0 - 5.0 * share
        c, s = math.cos(a), math.sin(a)
        square = (abs(c) ** power + abs(s) ** power) ** (-1 / power)
        size = 0.104 + (0.0395 - 0.104) * share - inset
        return size * square * c, 0.002 + size * square * s

    heights = [0.262, 0.272] + [0.272 + 0.029 * math.sin(math.pi / 2 * i / (rows - 2)) ** 1.0 for i in range(1, rows - 1)]
    shares = [0.0, 0.0] + [1 - math.cos(math.pi / 2 * i / (rows - 2)) for i in range(1, rows - 1)]
    for inner in (0, 1):
        for y, share in zip(heights, shares):
            for k in range(sides):
                x, z = outline(share, k, 0.0018 * inner)
                verts.append(R(x, y - 0.0016 * inner, z))
    n = rows
    for layer in (0, 1):
        o = layer * n * sides
        for i in range(n - 1):
            for k in range(sides):
                q = (k + 1) % sides
                faces.append((o + i * sides + k, o + i * sides + q, o + (i + 1) * sides + q, o + (i + 1) * sides + k))
    for i in (0, n - 1):
        for k in range(sides):
            q = (k + 1) % sides
            faces.append((i * sides + k, i * sides + q, (n + i) * sides + q, (n + i) * sides + k))
    p = [made("shell", verts, faces, "part_shell", 50)]
    p.append(ring(0.0395, 0.0018, (0, 0.301, 0.002), "y", "part_orange", 40))
    for s in (-1, 1):
        p += screws([(s * 0.1036, 0.267, 0.002 + d) for d in (-0.045, 0, 0.045)], (s, 0, 0), radius=0.0016)
        p += screws([(d, 0.267, 0.002 + s * 0.1036) for d in (-0.045, 0, 0.045)], (0, 0, s), radius=0.0016)
    part("fairing-1", (0, 0.272, 0.002), p)

    # Its cover over the top of a leg, about its own middle, +y toward the foot.
    p = [turned([(0.0085, -0.05), (0.0125, -0.046), (0.0158, -0.034), (0.0162, -0.022), (0.0142, 0.006), (0.0112, 0.034), (0.0092, 0.05), (0.0075, 0.05)], (0, 0, 0), "y", "part_shell", 24)]
    p.append(turned([(0.0117, 0.034), (0.0117, 0.0375)], (0, 0, 0), "y", "part_orange", 24))
    part("fairing-1_leg", (0, 0, 0), p)


def motors():
    # Stronger motors: a finned motor can round the mast under the lower rotor.
    p = [turned([(0.02, 0.273), (0.0315, 0.275), (0.0315, 0.279), (0.027, 0.281), (0.027, 0.303), (0.031, 0.3045), (0.031, 0.3075), (0.019, 0.309)], (0, 0, 0.002), "y", "gunmetal", 36)]
    for k in range(20):
        a = 2 * math.pi * k / 20
        p.append(box((0.0065, 0.022, 0.0017), (0.0292 * math.cos(a), 0.292, 0.002 - 0.0292 * math.sin(a)), "part_copper", 0.0004, ("y", a)))
    part("rotors-motors", (0, 0.275, 0.002), p)

    # Boost motors: a wound motor pod each side of the mast, standing up through the fairing if there is one,
    # with a cable from each into the mast.
    p = []
    for s in (-1, 1):
        x, z = s * 0.066, 0.002
        p.append(turned([(0.0165, 0.27), (0.0165, 0.2745), (0.014, 0.2765), (0.012, 0.2775), (0.012, 0.3055), (0.014, 0.3065), (0.0148, 0.309), (0.0135, 0.3125), (0.006, 0.314)], (x, 0, z), "y", "gunmetal", 28))
        for k in range(7):
            p.append(ring(0.0122, 0.0018, (x, 0.2805 + k * 0.0037, z), "y", "part_copper", 24, 6))
        p.append(turned([(0.0148, 0.3078), (0.0154, 0.3088), (0.0148, 0.3098)], (x, 0, z), "y", "part_orange", 28))
        for a in (0.8, 2.34, 3.94, 5.48):
            p += screws([(x + 0.0098 * math.cos(a), 0.3132, z + 0.0098 * math.sin(a))], "y", radius=0.0011)
        p.append(pipe(bend((x - s * 0.013, 0.304, z), (s * 0.04, 0.316, z), (s * 0.018, 0.306, z)), 0.0022, "part_cable", 8))
    part("boost-1", (0, 0.275, 0.002), p)

    # Steeper blades: a collar on the hub with a link down to each blade's root. z along the blades, origin at the rotor's.
    p = [turned([(0.0085, 0.006), (0.021, 0.006), (0.0225, 0.0075), (0.0225, 0.0105), (0.021, 0.012), (0.0085, 0.012)], (0, 0, 0), "y", "part_orange", 32)]
    for s in (-1, 1):
        p.append(box((0.012, 0.0045, 0.022), (0, 0.009, s * 0.029), "part_orange", 0.0014))
        for dx in (-0.0045, 0.0045):
            p.append(rod((dx, 0.008, s * 0.037), (dx, -0.026, s * 0.056), 0.0016, "aluminum", 8))
        p.append(rod((-0.0075, 0.008, s * 0.037), (0.0075, 0.008, s * 0.037), 0.0026, "gunmetal", 10))
        p.append(rod((-0.0085, -0.026, s * 0.056), (0.0085, -0.026, s * 0.056), 0.003, "gunmetal", 10))
    part("blade-pitch", (0, 0, 0), p)


def arm():
    # The sample arm's shoulder, low on the back of the body: a ball in a socket.
    x, y, z = 0, 0.152, 0.082
    p = [box((0.034, 0.03, 0.003), (x, y, z + 0.001), "gunmetal", 0.001)]
    p.append(turned([(0.0145, 0), (0.0145, 0.004), (0.0115, 0.0065), (0.0102, 0.006)], (x, y, z + 0.002), "z", "part_grey", 24))
    p.append(turned([(0.0102 * math.cos(t), 0.0055 + 0.0085 * math.sin(t)) for t in (i * math.pi / 2 / 5 for i in range(5))] + [(0.0045, 0.0142), (0.0045, 0.0175), (0.0025, 0.0175)], (x, y, z + 0.002), "z", "aluminum", 20))
    p += screws([(x + sx * 0.0145, y + sy * 0.0125, z + 0.0025) for sx in (-1, 1) for sy in (-1, 1)], "z", radius=0.0013)
    part("scoop-1_knob", (x, y, z + 0.008), p)

    # Its sections hang along -y; the game slides each out by scaling y.
    for k, r in enumerate((0.0085, 0.007, 0.0055, 0.0042)):
        p = [turned([(r, 0), (r, 0.21)], (0, 0, 0), (0, -1, 0), "aluminum" if k % 2 else "part_grey", 16)]
        p.append(turned([(r + 0.0012, 0.192), (r + 0.0012, 0.21)], (0, 0, 0), (0, -1, 0), "gunmetal", 16))
        part(f"scoop-1_section{k}", (0, 0, 0), p)

    # The scoop: a bucket, mouth down, with teeth on its outer lip.
    w, d, h, t = 0.03, 0.034, 0.02, 0.0018
    p = [box((w, t, d), (0, -t / 2, 0), "aluminum", 0.0006), turned([(0.006, 0), (0.006, 0.006)], (0, 0.006, 0), (0, -1, 0), "gunmetal", 16)]
    for s in (-1, 1):
        p.append(box((t, h, d), (s * (w - t) / 2, -h / 2, 0), "aluminum", 0.0006))
        p.append(box((w, h, t), (0, -h / 2, s * (d - t) / 2), "aluminum", 0.0006))
    p.append(box((w + 0.001, 0.003, 0.0026), (0, -h + 0.001, d / 2), "part_orange", 0.0006))
    for k in range(5):
        p.append(turned([(0.0021, 0), (0.0003, 0.007)], (-0.0116 + k * 0.0058, -h, d / 2 - 0.0005), (0, -1, 0), "gunmetal", 4))
    part("scoop-1_cup", (0, 0, 0), p)

    # The drill: a motor head and a fluted coring bit, which turns.
    p = [turned([(0.007, 0.014), (0.0135, 0.012), (0.0145, 0.004), (0.0145, -0.006), (0.0118, -0.009), (0.0085, -0.015), (0.0072, -0.015)], (0, 0, 0), "y", "part_grey", 28)]
    p.append(turned([(0.0149, 0.0015), (0.0149, 0.0045)], (0, 0, 0), "y", "part_orange", 28))
    p.append(box((0.009, 0.014, 0.007), (0, 0.001, -0.0155), "gunmetal", 0.0012))
    for k in range(8):
        a = k * math.pi / 4
        p.append(box((0.0025, 0.007, 0.0018), (0.0142 * math.cos(a), -0.003, 0.0142 * math.sin(a)), "gunmetal_dark", 0.0003, ("y", -a)))
    part("sampler-1_head", (0, 0, 0), p)
    p = [turned([(0.0036, -0.013), (0.0036, -0.055), (0.0052, -0.057), (0.0052, -0.0605), (0.0034, -0.0605)], (0, 0, 0), "y", "gunmetal", 16)]
    for start in (0, math.pi):
        turns = [(0.0041 * math.cos(start + t), -0.016 - 0.04 * t / (6 * math.pi), 0.0041 * math.sin(start + t)) for t in (i * math.pi / 6 for i in range(37))]
        p.append(pipe(turns, 0.0011, "aluminum", 6))
    for k in range(4):
        a = k * math.pi / 2
        p.append(box((0.002, 0.004, 0.0018), (0.0044 * math.cos(a), -0.0615, 0.0044 * math.sin(a)), "gold", 0.0003, ("y", -a)))
    part("sampler-1_bit", (0, 0, 0), p)


def legs():
    # Thicker legs: a clamped sleeve round each strut, about its own middle, +y toward the foot.
    p = [turned([(0.0065, -0.055), (0.0092, -0.053), (0.0092, 0.053), (0.0065, 0.055)], (0, 0, 0), "y", "gunmetal_dark", 20)]
    for d in (-0.047, 0, 0.047):
        p.append(turned([(0.0103, d - 0.004), (0.0108, d - 0.003), (0.0108, d + 0.003), (0.0103, d + 0.004)], (0, 0, 0), "y", "part_copper", 20))
        p.append(box((0.006, 0.006, 0.0055), (0.0112, d, 0), "gunmetal", 0.0008))
        p.append(rod((0.0118, d, -0.0045), (0.0118, d, 0.0045), 0.0014, "aluminum", 6))
    part("legs-thick", (0, 0, 0), p)

    # Sturdy legs: a coil-over damper on the strut, and a wide dished pad under the foot.
    p = [turned([(0.0065, -0.065), (0.0095, -0.063), (0.0095, -0.02), (0.008, -0.018), (0.0072, 0.063), (0.0065, 0.065)], (0, 0, 0), "y", "part_grey", 20)]
    for d in (-0.055, 0.055):
        p.append(turned([(0.0085, d - 0.004), (0.0148, d - 0.0025), (0.0148, d + 0.0025), (0.0085, d + 0.004)], (0, 0, 0), "y", "gunmetal", 24))
    turns = [(0.0128 * math.cos(t), -0.0515 + 0.103 * t / (15 * math.pi), 0.0128 * math.sin(t)) for t in (i * math.pi / 6 for i in range(91))]
    p.append(pipe(turns, 0.0019, "part_orange", 7))
    part("legs-1", (0, 0, 0), p)
    p = [turned([(0.03, -0.004), (0.041, -0.0035), (0.0425, 0.0), (0.0415, 0.004), (0.0385, 0.0035), (0.034, -0.001), (0.014, -0.001), (0.011, 0.006), (0.004, 0.006)], (0, 0, 0), "y", "part_orange", 32)]
    for k in range(6):
        a = k * math.pi / 3
        p.append(box((0.026, 0.004, 0.002), (0.0245 * math.cos(a), 0.0008, 0.0245 * math.sin(a)), "gunmetal", 0.0005, ("y", -a)))
    p.append(turned([(0.0125, 0.0), (0.0125, 0.0045), (0.0105, 0.0065), (0.0095, 0.0065)], (0, 0, 0), "y", "gunmetal", 24))
    part("legs-1_pad", (0, 0, 0), p)


# --- Percy ------------------------------------------------------------------------------------


def rack():
    """Eight more tubes on the deck, in two rows. Origin on the deck, under the middle."""
    long, wide = 0.27, 0.115
    p = [box((wide, 0.008, long), (0, 0.004, 0), "gunmetal", 0.002)]
    p += [turned([(0.006, 0), (0.006, 0.004), (0.004, 0.006)], (sx * (wide / 2 - 0.009), 0.008, sz * (long / 2 - 0.009)), "y", "aluminum", 6) for sx in (-1, 1) for sz in (-1, 1)]
    for sz in (-1, 1):
        p.append(box((wide - 0.024, 0.104, 0.006), (0, 0.06, sz * (long / 2 - 0.02)), "paint_white_base", 0.002))
        p.append(box((0.05, 0.05, 0.008), (0, 0.06, sz * (long / 2 - 0.02)), "part_orange", 0.002))
        p.append(box((0.04, 0.04, 0.0095), (0, 0.06, sz * (long / 2 - 0.02)), "paint_white_base", 0.002))
    p.append(box((wide - 0.012, 0.008, long - 0.03), (0, 0.108, 0), "paint_white_base", 0.002))
    p.append(box((wide - 0.02, 0.005, long - 0.05), (0, 0.045, 0), "gunmetal_dark", 0.001))
    for sx in (-1, 1):
        for k in range(4):
            x, z = sx * 0.026, -0.0825 + k * 0.055
            p.append(turned([(0.0225, 0.108), (0.0225, 0.115), (0.0205, 0.1165), (0.0195, 0.1165)], (x, 0, z), "y", "gunmetal", 28))
            p.append(turned([(0.012, 0.009), (0.018, 0.013), (0.018, 0.124), (0.0165, 0.126)], (x, 0, z), "y", "aluminum", 28))
            p.append(turned([(0.0186, 0.118), (0.0186, 0.123)], (x, 0, z), "y", "gold", 28))
            p.append(turned([(0.0165, 0.126), (0.0165, 0.135), (0.0145, 0.1365), (0.007, 0.1365), (0.006, 0.142), (0.0035, 0.143)], (x, 0, z), "y", "part_white", 24))
        p.append(pipe([(sx * (wide / 2 - 0.004), h, z) for h, z in ((0.108, -0.1), (0.128, -0.094), (0.133, -0.08), (0.133, 0.08), (0.128, 0.094), (0.108, 0.1))], 0.003, "aluminum", 8))
    part("rack-1", (0, 0, 0), p)


def export(path):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=False,
        export_materials="EXPORT",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_normals=True,
        check_existing=False,
    )
    print("wrote", path, path.stat().st_size)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for build in (batteries, radio, solar, panel_top, belly, back, fairing, motors, arm, legs):
        build()
    export(MODELS / "ginny_parts.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rack()
    export(MODELS / "sample_rack.glb")


try:
    main()
except Exception:
    traceback.print_exc()
    sys.exit(1)
