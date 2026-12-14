"""Export four extra Jezero rock GLBs. Does not rewrite src/config/rocks.ts.

Run from anywhere:

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate-extra-rocks.py

Imports the worn/hull builders from generate-rocks.py. That module only builds
when executed as a script, so this does not regenerate the rest of the catalog.
"""

import importlib.util
import os
import sys
from pathlib import Path

import addon_utils
import bpy


ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "models" / "rocks"


def load_rocks():
    path = Path(__file__).resolve().parent / "generate-rocks.py"
    spec = importlib.util.spec_from_file_location("generate_rocks", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def extra_specs(rocks):
    hx = rocks.srgb_hex
    rust_dark = hx("7a301c")
    rust = hx("b85a32")
    ochre = hx("d48458")
    basalt_dark = hx("4a2c24")
    basalt = hx("6e4034")
    basalt_dust = hx("d4a890")
    salmon_dark = hx("8e5644")
    salmon = hx("c48468")
    salmon_dust = hx("e8b8a0")
    cobble_dark = hx("6e3428")
    cobble = hx("c46840")
    cobble_dust = hx("d49468")
    return [
        {
            "name": "stone_rust",
            "role": "stone",
            "family": "worn",
            "seed": 149,
            "sub": 4,
            "scales": (1.34, 1.02, 0.96),
            "amp": 0.07,
            "freq": 0.7,
            "octaves": 2,
            "lobes": [((0.06, 0.04, 1.0), 0.2), ((0.88, -0.18, 0.08), 0.16)],
            "dents": [((-0.72, 0.42, 0.06), 0.12)],
            "smooth": 1,
            "smooth_factor": 0.24,
            "yaw": 0.55,
            "bottom": 0.12,
            "target": 0.98,
            "target_height": 0.5,
            "flat": False,
            "palette": (rust_dark, rust, ochre),
            "dust": 0.46,
            "color_freq": 4.4,
        },
        {
            "name": "stone_basalt",
            "role": "stone",
            "family": "worn",
            "seed": 163,
            "sub": 4,
            "scales": (1.08, 0.94, 0.86),
            "amp": 0.04,
            "freq": 0.52,
            "octaves": 2,
            "lobes": [((0.02, 0.04, 1.0), 0.16)],
            "dents": [((0.82, 0.18, 0.08), 0.07)],
            "smooth": 2,
            "smooth_factor": 0.36,
            "yaw": 1.65,
            "bottom": 0.16,
            "target": 0.68,
            "target_height": 0.4,
            "flat": False,
            "palette": (basalt_dark, basalt, basalt_dust),
            "dust": 0.96,
            "color_freq": 3.6,
        },
        {
            "name": "boulder_pale",
            "role": "boulder",
            "family": "worn",
            "seed": 181,
            "sub": 4,
            "scales": (1.1, 0.96, 0.94),
            "amp": 0.055,
            "freq": 0.46,
            "octaves": 2,
            "lobes": [((0.48, 0.18, 0.62), 0.14), ((-0.12, 0.08, 0.96), 0.1)],
            "dents": [((0.12, -0.92, 0.1), 0.1), ((-0.78, 0.22, 0.05), 0.08)],
            "smooth": 2,
            "smooth_factor": 0.34,
            "yaw": -0.42,
            "bottom": 0.14,
            "target": 1.42,
            "target_height": 0.92,
            "flat": False,
            "palette": (salmon_dark, salmon, salmon_dust),
            "dust": 0.94,
            "color_freq": 2.0,
        },
        {
            "name": "cobble_rust",
            "role": "cobble",
            "family": "hull",
            "points": "block",
            "seed": 191,
            "scales": (0.58, 0.5, 0.54),
            "yaw": 0.8,
            "bottom": 0.14,
            "target": 0.34,
            "target_height": 0.18,
            "flat": False,
            "palette": (cobble_dark, cobble, cobble_dust),
            "dust": 0.5,
            "color_freq": 14.0,
            "grit": 0.035,
            "grit_freq": 1.6,
            "pushes": [((0.05, 0.04, 1.0), 0.1)],
            "faces": [
                ((1.0, 0.12, 0.38), 0.9, 0.12, 5),
                ((-0.86, 0.22, 0.32), 0.86, 0.11, 4),
                ((0.1, 0.96, 0.3), 0.84, 0.1, 4),
                ((-0.08, -1.0, 0.34), 0.88, 0.1, 4),
                ((0.1, 0.04, 1.05), 0.94, 0.14, 5),
                ((0.52, -0.38, 0.68), 0.7, 0.08, 3),
                ((-0.42, 0.4, 0.72), 0.68, 0.08, 3),
            ],
        },
    ]


def main():
    os.chdir(ROOT)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("io_scene_gltf2")
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    rocks = load_rocks()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    problems = []
    for spec in extra_specs(rocks):
        obj = rocks.build_spec(spec)
        path = OUT_DIR / f"{spec['name']}.glb"
        rocks.export_object(obj, path)
        gltf = rocks.load_glb(path)
        mn, _mx, size = rocks.world_bounds(gltf)
        tris = rocks.glb_tris(gltf)
        horiz = max(size[0], size[2])
        color = any(
            "COLOR_0" in prim.get("attributes", {})
            for mesh in gltf.get("meshes", [])
            for prim in mesh.get("primitives", [])
        )
        row = {
            "name": spec["name"],
            "role": spec["role"],
            "tris": tris,
            "size": size,
            "min": mn,
            "radius": horiz * 0.5,
            "meshes": len(gltf.get("meshes", [])),
            "color": color,
        }
        row_problems = rocks.validate_row(row)
        if row_problems:
            problems.append((spec["name"], row_problems))
        print(
            f"CATALOG {row['name']} {row['role']} radius={row['radius']:.4f} "
            f"size=({size[0]:.3f},{size[1]:.3f},{size[2]:.3f}) minY={mn[1]:.4f} tris={tris}",
            flush=True,
        )
        print(f"exported {path.name}", flush=True)

    if problems:
        print("SPEC PROBLEMS")
        for name, items in problems:
            print(f"  {name}: {', '.join(items)}")
        sys.exit(1)


if __name__ == "__main__":
    main()
