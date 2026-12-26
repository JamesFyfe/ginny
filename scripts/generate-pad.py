"""Percy's deck pad mechanism: the mount, turntable, arm, tube, fan rib, rib light and hub charger.

Run from the repo root:

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate-pad.py

Starts from factory-empty data and writes public/models/deck_pad.glb, plus a
preview (scripts/pad-preview.png) of the parts posed on Percy at five stages of
the deploy. After `--`: `--close=N` shows stage N (0 folded .. 4 open) up close,
`--tight` closer still, `--view=top` looks straight down, `--no-preview` skips it.
The cloth is drawn by the game (src/scene/deckPad.ts), since it fans.

Each part is its own object with its origin at its pivot, posed as when the pad is
open; the game puts them together (deckPad.ts). Sizes match roverPadTuning in
src/config/rover.ts: hinge axle 0.096 m above the deck, arm 0.67 m from the axle
to the joint, tube 0.93 m long and centred on the arm, cloth 0.98 m: its
dark rim runs past the tube's cap, since a longer tube would fold into the RTG. The charger
well sits in the hub; its pin and plug rise from there. Materials carry the names of Percy's own
(paint_white_base, gunmetal, aluminum, ...), and the game swaps in Percy's.

Authoring is in the rover's frame (x right, y up, z back); R() turns that into
Blender's (x, -z, y), which the glTF exporter turns back with +Y up.
"""

import math
import sys
import traceback
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "public" / "models" / "deck_pad.glb"
PREVIEW_PATH = ROOT / "scripts" / "pad-preview.png"
ROVER_PATH = ROOT / "public" / "models" / "perseverance.glb"

# roverPadTuning
DECK_Y = 1.134
HINGE = 0.096
ARM = 0.67
TUBE = 0.93
TUBE_OFFSET = 0.0
PAD = (-0.08, 1.9, 0.65)
TURNTABLE_Y = 0.024  # turntable origin above the deck
RIBS = 12
LIGHT_RIBS = (2, 5, 8, 11)
CLOTH_R = 0.98
# Hub charger: well in the pad centre, pin that telescopes up to Ginny's belly.
CHARGER_WELL_R = 0.028
CHARGER_PIN_R = 0.011
CHARGER_PIN_H = 0.12
CHARGER_PLUG_R = 0.016


def R(x, y, z):
    return Vector((x, -z, y))


def srgb(value):
    value = value.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(value[i : i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


# Same names as Percy's materials; the values are close to its own for the preview.
MATERIALS = {
    "paint_white_base": dict(color=(0.653, 0.653, 0.692, 1.0), metal=0.0, rough=0.5),
    "gunmetal": dict(color=(0.301, 0.283, 0.283, 1.0), metal=1.0, rough=0.35),
    "gunmetal_dark": dict(color=(0.083, 0.078, 0.078, 1.0), metal=1.0, rough=0.55),
    "aluminum": dict(color=(0.965, 0.965, 0.965, 1.0), metal=1.0, rough=0.28),
    "bronze": dict(color=(0.523, 0.344, 0.203, 1.0), metal=1.0, rough=0.35),
    "foil_orange": dict(color=(0.458, 0.182, 0.025, 1.0), metal=1.0, rough=0.24),
    "pad_light": dict(color=srgb("#18241c"), metal=0.0, rough=0.3),
    "pad_cloth": dict(color=srgb("#e4e1da"), metal=0.0, rough=0.75),
    "pad_plug": dict(color=srgb("#c9a24a"), metal=0.85, rough=0.28),
}


def material(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    spec = MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = spec["color"]
    bsdf.inputs["Metallic"].default_value = spec["metal"]
    bsdf.inputs["Roughness"].default_value = spec["rough"]
    return mat


AXIS_ROT = {
    "y": Euler((0, 0, 0)),
    "x": Euler((0, math.pi / 2, 0)),
    "z": Euler((math.pi / 2, 0, 0)),
}


def cylinder(radius, length, at, axis, mat, verts=24, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=length, location=R(*at), rotation=AXIS_ROT[axis])
    obj = bpy.context.active_object
    finish(obj, mat, bevel)
    return obj


def box(size, at, mat, bevel=0.0):
    sx, sy, sz = size
    bpy.ops.mesh.primitive_cube_add(size=1, location=R(*at))
    obj = bpy.context.active_object
    obj.scale = (sx, sz, sy)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    finish(obj, mat, bevel)
    return obj


def sphere(radius, at, mat, squash=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=radius, location=R(*at))
    obj = bpy.context.active_object
    obj.scale = (1, 1, squash)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    finish(obj, mat, 0.0)
    return obj


def finish(obj, mat, bevel):
    # Bake the primitive's rotation into its mesh, so a joined part carries none.
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.clear()
    obj.data.materials.append(material(mat))
    if bevel > 0:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))


def join(name, parts):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    obj.data.name = name
    # Origin stays at the world origin: the part's pivot.
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return obj


def build():
    parts = {}
    # Mount: a plate bolted to the deck with the bearing ring. Origin on the deck.
    p = [box((0.17, 0.012, 0.17), (0, 0.006, 0), "gunmetal", 0.004)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.append(cylinder(0.008, 0.006, (sx * 0.065, 0.014, sz * 0.065), "y", "aluminum", 12))
    p.append(cylinder(0.055, 0.012, (0, 0.018, 0), "y", "aluminum", 32, 0.002))
    # The cradle the folded arm and tube rest in, near their far end (they lie toward -z).
    rest = HINGE - 0.019  # under the folded arm
    p.append(box((0.03, 0.01, 0.05), (0, 0.005, -ARM + 0.12), "gunmetal", 0.002))
    p.append(cylinder(0.008, rest - 0.022, (0, 0.01 + (rest - 0.022) / 2, -ARM + 0.12), "y", "aluminum", 12))
    p.append(box((0.05, 0.012, 0.03), (0, rest - 0.006, -ARM + 0.12), "gunmetal_dark", 0.003))
    parts["pad_mount"] = join("pad_mount", p)

    # Turntable: the disc and the yoke the arm hinges in. Origin on the bearing; it spins about y.
    axle = HINGE - TURNTABLE_Y
    p = [cylinder(0.05, 0.012, (0, 0.006, 0), "y", "paint_white_base", 32, 0.002)]
    for sx in (-1, 1):
        p.append(box((0.01, axle, 0.05), (sx * 0.034, 0.012 + (axle - 0.012) / 2, 0), "gunmetal", 0.002))
        p.append(cylinder(0.025, 0.01, (sx * 0.034, axle, 0), "x", "gunmetal", 24))
    p.append(cylinder(0.007, 0.088, (0, axle, 0), "x", "aluminum", 12))
    parts["pad_turntable"] = join("pad_turntable", p)

    # Arm: upright from the hinge axle to the joint at the pad's height.
    p = [cylinder(0.02, 0.05, (0, 0, 0), "x", "gunmetal", 24)]
    p.append(cylinder(0.019, ARM - 0.04, (0, (ARM) / 2, 0), "y", "paint_white_base", 24))
    for y in (0.2, 0.48):
        p.append(cylinder(0.0215, 0.016, (0, y, 0), "y", "aluminum", 24, 0.002))
    p.append(cylinder(0.024, 0.05, (0, ARM, 0), "x", "gunmetal", 24, 0.002))
    p.append(cylinder(0.0085, 0.028, (0, ARM, 0), "x", "aluminum", 12))
    p.append(box((0.006, 0.03, 0.028), (0, ARM - 0.05, 0.02), "gunmetal_dark", 0.001))
    parts["pad_arm"] = join("pad_arm", p)

    # Tube: from the joint, level and pointing back, centred on the arm. The cloth lives in it.
    x = TUBE_OFFSET
    p = [cylinder(0.021, 0.04, (x, 0, 0), "x", "gunmetal", 24, 0.002)]
    body = TUBE - 0.045
    p.append(cylinder(0.017, body, (x, 0, 0.02 + body / 2), "z", "paint_white_base", 24))
    p.append(box((0.004, 0.007, body - 0.06), (x - 0.0165, 0, 0.05 + (body - 0.06) / 2), "gunmetal_dark"))
    p.append(cylinder(0.0178, 0.05, (x, 0, 0.07), "z", "foil_orange", 24))
    p.append(cylinder(0.02, 0.025, (x, 0, TUBE - 0.0125), "z", "bronze", 24, 0.003))
    parts["pad_tube"] = join("pad_tube", p)

    # One fan rib, from the hub to the rim along +z, on top of the cloth. Origin at the pad's centre.
    p = [box((0.01, 0.004, CLOTH_R - 0.05), (0, 0.002, 0.05 + (CLOTH_R - 0.05) / 2), "aluminum", 0.001)]
    p.append(cylinder(0.008, 0.006, (0, 0.003, CLOTH_R - 0.006), "y", "gunmetal", 12))
    parts["pad_rib"] = join("pad_rib", p)

    # A rib-tip light: a small dome. Origin at the rib's tip.
    parts["pad_light"] = join("pad_light", [sphere(0.0095, (0, 0.006, 0), "pad_light", 0.6)])

    # Hub charger: a well in the pad centre with a ball the pin can lean on.
    # Origin at the pad's top, pin rising +y when Ginny is centred.
    p = [cylinder(CHARGER_WELL_R, 0.016, (0, 0.008, 0), "y", "gunmetal", 24, 0.002)]
    p.append(cylinder(CHARGER_WELL_R * 0.72, 0.01, (0, 0.018, 0), "y", "gunmetal_dark", 20))
    p.append(cylinder(CHARGER_WELL_R * 1.15, 0.006, (0, 0.003, 0), "y", "aluminum", 24, 0.001))
    p.append(sphere(0.016, (0, 0.014, 0), "gunmetal", 0.85))
    parts["pad_charger"] = join("pad_charger", p)

    # Telescoping pin, origin at its foot so the game can scale it up out of the well.
    pin = cylinder(CHARGER_PIN_R, CHARGER_PIN_H, (0, CHARGER_PIN_H / 2, 0), "y", "aluminum", 16, 0.001)
    parts["pad_charger_pin"] = join("pad_charger_pin", [pin])

    # Gold plug on the pin's tip. Origin at the pin's top.
    plug = [
        cylinder(CHARGER_PLUG_R, 0.012, (0, 0.006, 0), "y", "pad_plug", 16, 0.001),
        cylinder(CHARGER_PIN_R * 0.7, 0.01, (0, 0.016, 0), "y", "bronze", 12),
    ]
    parts["pad_charger_plug"] = join("pad_charger_plug", plug)
    return parts


def export(parts):
    for o in bpy.context.view_layer.objects:
        o.select_set(o.name in parts)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_PATH),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_normals=True,
        check_existing=False,
    )
    print("wrote", OUT_PATH)


def pose_copy(obj, matrix, collection):
    copy = obj.copy()
    copy.data = obj.data
    copy.matrix_world = matrix
    collection.objects.link(copy)
    return copy


def rover_matrix(position, rot_rover):
    """A Blender matrix for a rover-frame position and a rover-frame rotation matrix (3x3)."""
    to_b = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    m = (to_b @ rot_rover @ to_b.inverted()).to_4x4()
    m.translation = R(*position)
    return m


def rx(a):
    c, s = math.cos(a), math.sin(a)
    return Matrix(((1, 0, 0), (0, c, -s), (0, s, c)))


def ry(a):
    c, s = math.cos(a), math.sin(a)
    return Matrix(((c, 0, s), (0, 1, 0), (-s, 0, c)))


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def cloth_mesh(name, phi, collection, offset):
    """The fanned cloth as the game draws it, for the preview."""
    verts, faces = [], []
    if phi <= 1e-4:
        return
    steps = max(2, int(48 * phi / (2 * math.pi)))
    cx, cy, cz = PAD
    for i in range(steps + 1):
        a = phi * i / steps
        for r in (0.05, CLOTH_R):
            verts.append(R(cx + offset[0] + r * math.sin(a), cy + 0.001, cz + offset[2] + r * math.cos(a)))
    for i in range(steps):
        faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.materials.append(material("pad_cloth"))
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)


def preview(parts):
    try:
        bpy.ops.import_scene.gltf(filepath=str(ROVER_PATH))
    except Exception as exc:
        print("no rover for the preview:", exc)
        return
    col = bpy.data.collections.new("poses")
    bpy.context.scene.collection.children.link(col)
    # Four copies of the rear deck side by side: stowed, risen, swung, half fanned, open.
    stages = [0.0, 0.28, 0.45, 0.72, 1.0]
    rover_objs = [o for o in bpy.data.objects if o.name not in parts and o.users_collection and o.users_collection[0].name != "poses"]
    roots = [o for o in rover_objs if o.parent is None]
    spacing = 3.2
    for k, share in enumerate(stages):
        off = (k * spacing, 0, 0)
        if k > 0:
            for root in roots:
                dup_tree(root, Vector(R(*off)), col)
        rise = smooth(share / 0.28)
        swing = smooth((share - 0.28) / 0.17)
        fan = smooth((share - 0.45) / 0.55)
        px, py, pz = PAD
        base = (px + off[0], DECK_Y, pz)
        pose_copy(parts["pad_mount"], rover_matrix(base, Matrix.Identity(3)), col)
        spin = ry(fan * 2 * math.pi)
        tt = (base[0], DECK_Y + TURNTABLE_Y, pz)
        pose_copy(parts["pad_turntable"], rover_matrix(tt, spin), col)
        arm_rot = spin @ rx(-(1 - rise) * math.pi / 2)
        hinge = Vector((base[0], DECK_Y + HINGE, pz))
        pose_copy(parts["pad_arm"], rover_matrix(tuple(hinge), arm_rot), col)
        joint = hinge + arm_rot @ Vector((0, ARM, 0))
        tube_rot = arm_rot @ rx((1 - swing) * math.pi / 2)
        pose_copy(parts["pad_tube"], rover_matrix(tuple(joint), tube_rot), col)
        phi = fan * 2 * math.pi
        if phi > 1e-4:
            cloth_mesh(f"cloth{k}", phi, col, off)
            for i in range(RIBS):
                a = phi * i / RIBS
                pose_copy(parts["pad_rib"], rover_matrix((px + off[0], PAD[1], pz), ry(a)), col)
                if i in LIGHT_RIBS:
                    tip = (px + off[0] + (CLOTH_R - 0.006) * math.sin(a), PAD[1] + 0.006, pz + (CLOTH_R - 0.006) * math.cos(a))
                    pose_copy(parts["pad_light"], rover_matrix(tip, Matrix.Identity(3)), col)
            # Hub charger, retracted, once the pad is open enough to see the centre.
            if fan > 0.85:
                hub = (px + off[0], PAD[1], pz)
                pose_copy(parts["pad_charger"], rover_matrix(hub, Matrix.Identity(3)), col)
                pose_copy(parts["pad_charger_pin"], rover_matrix(hub, Matrix.Identity(3)), col)
                pose_copy(parts["pad_charger_plug"], rover_matrix((hub[0], hub[1] + CHARGER_PIN_H, hub[2]), Matrix.Identity(3)), col)
    for name in parts:
        parts[name].hide_render = True
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_shadows = True
    scene.render.resolution_x = 2400
    scene.render.resolution_y = 700
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 16.5
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    view = [a for a in sys.argv if a.startswith("--view=")]
    close = [a for a in sys.argv if a.startswith("--close=")]
    target = R(2 * spacing, 1.6, 0.4)
    cam.location = target + (R(0, 20, 0.001) if view and view[0] == "--view=top" else R(-6, 6, 9))
    if close:
        # One stage up close, from behind and to the left: --close=<stage index>.
        k = int(close[0].split("=")[1])
        target = R(k * spacing, 1.6, 0.3)
        cam.location = target + R(-5, 4.2, 7)
        cam_data.ortho_scale = 1.9 if "--tight" in sys.argv else 3.4
        scene.render.resolution_x = 1400
        scene.render.resolution_y = 1000
    direction = target - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.filepath = str(PREVIEW_PATH)
    bpy.ops.render.render(write_still=True)
    print("wrote", PREVIEW_PATH)


def dup_tree(obj, shift, col, parent=None):
    copy = obj.copy()
    if obj.data:
        copy.data = obj.data
    col.objects.link(copy)
    if parent is None:
        copy.matrix_world = Matrix.Translation(shift) @ obj.matrix_world
    else:
        copy.parent = parent
        copy.matrix_parent_inverse = obj.matrix_parent_inverse
    for child in obj.children:
        dup_tree(child, shift, col, copy)
    return copy


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = build()
    export(parts)
    if "--no-preview" not in sys.argv:
        preview(parts)


try:
    main()
except Exception:
    traceback.print_exc()
    sys.exit(1)
