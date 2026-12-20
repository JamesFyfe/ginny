"""Ginny's belly charge socket, where Percy's pad charger plugs in.

Run from the repo root:

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate-charge-port.py

Writes public/models/charge_port.glb. Origin at the mating face, +Y up, so the
game can parent it under Ginny's body at roverChargeArmTuning.portHeight.
"""

import math
import sys
import traceback
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "public" / "models" / "charge_port.glb"


def material(name, color, metal, rough):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    return mat


def cylinder(radius, depth, z, mat, verts=20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=(0, 0, z))
    obj = bpy.context.view_layer.objects.active
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    return obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    dark = material("port_housing", (0.08, 0.08, 0.09, 1.0), 0.7, 0.4)
    gold = material("port_contact", (0.72, 0.52, 0.18, 1.0), 0.9, 0.28)
    parts = [
        cylinder(0.018, 0.01, 0.005, dark),
        cylinder(0.01, 0.006, 0.002, gold, 16),
        cylinder(0.022, 0.003, 0.0095, dark),
    ]
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = "charge_port"
    obj.data.name = "charge_port"
    obj.select_set(True)
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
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


try:
    main()
except Exception:
    traceback.print_exc()
    sys.exit(1)
