"""Sculpt every Mars rock the scatter uses, as GLBs in metres.

Run from the repo root (names are optional; several runs with different names can go at once):

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate-weathered-rocks.py -- boulder_a block_b

Each rock starts as a dense sphere pulled in to a set of fracture planes, then weathers:
wind scallops, chipped edges, bedding, pits. It is reduced to its triangle budget and takes
its normals from the dense one, so a few hundred triangles still shade like the sculpt.

Vertex colour is data for src/scene/rockMaterial.ts, not a colour:
  R  openness: 0 in creases and hollows, 1 on open faces
  G  tone: mottling and bedding, 0.5 is neutral
  B  wear: high on edges the wind has scoured clean

This replaced the shapes from generate-rocks.py, generate-extra-rocks.py, generate-pavers.py
and generate-flags.py. Sizes are the same, so colliders and hand-placed rocks still fit.
"""

import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

OUT = Path(__file__).resolve().parent.parent / "public" / "models" / "rocks"

# name: (size x, y, z), kind, triangles, seed. Blender z is up; glTF z is Blender -y.
ROCKS = {
    "pebble_sharp": ((0.14, 0.098, 0.072), "chip", 150, 41),
    "pebble_round": ((0.16, 0.106, 0.09), "worn", 150, 42),
    "pebble_flat": ((0.18, 0.144, 0.048), "chip", 130, 43),
    "pebble_chip": ((0.103, 0.11, 0.036), "chip", 110, 44),
    "pebble_grit": ((0.07, 0.06, 0.04), "chip", 90, 45),
    "pebble_nub": ((0.13, 0.108, 0.058), "worn", 130, 46),
    "cobble_a": ((0.3, 0.273, 0.165), "facet", 300, 51),
    "cobble_b": ((0.269, 0.36, 0.189), "chip", 320, 52),
    "cobble_rust": ((0.33, 0.34, 0.18), "worn", 320, 53),
    "stone_jagged": ((0.571, 0.62, 0.347), "chip", 700, 61),
    "stone_block": ((0.74, 0.549, 0.46), "bedded", 760, 62),
    "stone_worn": ((0.366, 0.58, 0.251), "worn", 640, 63),
    "stone_rust": ((0.98, 0.88, 0.5), "facet", 760, 64),
    "stone_basalt": ((0.606, 0.68, 0.4), "facet", 720, 65),
    # Loose plates, and the flat bedrock they come off.
    "slab_wide": ((1.05, 0.662, 0.16), "plate", 520, 71),
    "slab_broken": ((0.56, 0.8, 0.13), "plate", 460, 72),
    "paver_hex": ((0.85, 0.728, 0.127), "plate", 340, 73),
    "paver_trap": ((0.7, 0.455, 0.116), "plate", 300, 74),
    "paver_split": ((1.05, 0.812, 0.138), "plate", 380, 75),
    "paver_wide": ((1.35, 0.795, 0.113), "plate", 380, 76),
    "paver_long": ((1.15, 0.55, 0.105), "plate", 340, 77),
    "paver_broken": ((0.95, 0.838, 0.132), "plate", 380, 78),
    "flag_a": ((0.42, 0.417, 0.057), "plate", 180, 81),
    "flag_b": ((0.34, 0.316, 0.053), "plate", 170, 82),
    "flag_c": ((0.5, 0.28, 0.063), "plate", 180, 83),
    "flag_d": ((0.38, 0.286, 0.053), "plate", 170, 84),
    "flag_e": ((0.433, 0.55, 0.071), "plate", 190, 85),
    # Wind-faceted and broken boulders.
    "boulder_a": ((1.076, 1.25, 0.973), "facet", 1200, 11),
    "boulder_b": ((1.023, 1.55, 0.576), "worn", 1100, 12),
    "boulder_pale": ((1.42, 1.215, 0.92), "bedded", 1300, 13),
    # Big ones for the boulder fields and the feet of cliffs.
    "block_a": ((2.9, 2.5, 1.95), "facet", 2200, 21),
    "block_b": ((3.3, 2.2, 1.5), "worn", 2000, 22),
    "block_c": ((2.6, 2.75, 2.1), "bedded", 2600, 23),
    "block_d": ((3.6, 2.6, 1.7), "facet", 2200, 24),
    # Bedrock standing out of the sand in broken ledges.
    "ledge_a": ((4.6, 3.2, 0.62), "ledge", 2400, 31),
    "ledge_b": ((3.8, 3.6, 0.5), "ledge", 2200, 32),
    "ledge_c": ((5.2, 2.6, 0.74), "ledge", 2600, 33),
}


def lattice(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return ((h ^ (h >> 13)) & 0xFFFFFF) / 0xFFFFFF


def noise(p, seed):
    """Value noise, -1..1."""
    base = np.floor(p).astype(np.int64)
    f = p - base
    f = f * f * f * (f * (f * 6 - 15) + 10)
    out = np.zeros(len(p))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out += w * lattice(base[:, 0] + dx, base[:, 1] + dy, base[:, 2] + dz, seed)
    return out * 2 - 1


def fbm(p, seed, octaves=4):
    total, amp, weight = np.zeros(len(p)), 1.0, 0.0
    for k in range(octaves):
        total += amp * noise(p * 2.03**k + k * 7.3, seed + k * 17)
        weight += amp
        amp *= 0.52
    return total / weight


def cells(p, seed):
    """Distance to the nearest and second-nearest scattered point, and the nearest one's own number."""
    base = np.floor(p).astype(np.int64)
    near = np.full(len(p), 9.0)
    second = np.full(len(p), 9.0)
    ident = np.zeros(len(p))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = base + (dx, dy, dz)
                q = np.stack([c[:, k] + lattice(c[:, 0], c[:, 1], c[:, 2], seed + 31 * k) for k in range(3)], 1)
                d = np.linalg.norm(p - q, axis=1)
                closer = d < near
                second = np.where(closer, near, np.minimum(second, d))
                ident = np.where(closer, lattice(c[:, 0], c[:, 1], c[:, 2], seed + 97), ident)
                near = np.where(closer, d, near)
    return near, second, ident


def smoothstep(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def sphere(level):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1.0)
    points = np.array([v.co[:] for v in bm.verts])
    bm.verts.index_update()
    faces = np.array([[v.index for v in f.verts] for f in bm.faces])
    edges = np.array([[v.index for v in e.verts] for e in bm.edges])
    bm.free()
    return points / np.linalg.norm(points, axis=1, keepdims=True), faces, edges


def normals_of(p, faces):
    a, b, c = p[faces[:, 0]], p[faces[:, 1]], p[faces[:, 2]]
    n = np.cross(b - a, c - a)
    out = np.zeros_like(p)
    for k in range(3):
        for axis in range(3):
            out[:, axis] += np.bincount(faces[:, k], n[:, axis], len(p))
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def blur(values, edges, count, steps):
    """Average over neighbours, so a rough surface can be compared with its own smooth one."""
    degree = np.bincount(edges.ravel(), minlength=count).astype(float)
    v = values.astype(float).copy()
    flat = v.ndim == 1
    if flat:
        v = v[:, None]
    for _ in range(steps):
        total = np.stack([
            np.bincount(edges[:, 0], v[edges[:, 1], k], count) + np.bincount(edges[:, 1], v[edges[:, 0], k], count)
            for k in range(v.shape[1])], 1)
        v = 0.4 * v + 0.6 * total / degree[:, None]
    return v[:, 0] if flat else v


def planes_for(kind, rng):
    """Fracture planes in a unit box: direction, distance, and how rounded the edges between them are."""
    out = []
    plate = kind in ("plate", "ledge")
    if plate:
        out += [((0, 0, 1), 0.82), ((0, 0, -1), 0.9)]
        sides = rng.integers(5, 8)
        turn = rng.uniform(0, math.tau)
        for k in range(sides):
            a = turn + (k + rng.uniform(-0.28, 0.28)) / sides * math.tau
            out.append(((math.cos(a), math.sin(a), rng.uniform(-0.1, 0.32)), rng.uniform(0.68, 0.96)))
        return out, 34
    if kind == "bedded":
        out += [((rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), 1), 0.74), ((0, 0, -1), 0.9)]
        turn = rng.uniform(0, math.tau)
        for k in range(6):
            a = turn + (k + rng.uniform(-0.25, 0.25)) / 6 * math.tau
            out.append(((math.cos(a), math.sin(a), rng.uniform(-0.12, 0.3)), rng.uniform(0.66, 0.92)))
        return out, 30
    count = {"facet": 10, "worn": 9, "chip": 8}[kind]
    for k in range(count):
        # Spread over the sphere, then shaken, so no two sides are parallel.
        z = 1 - 2 * (k + 0.5) / count
        a = k * 2.39996 + rng.uniform(-0.5, 0.5)
        r = math.sqrt(1 - z * z)
        d = np.array([r * math.cos(a), r * math.sin(a), z]) + rng.normal(0, 0.24, 3)
        out.append((tuple(d / np.linalg.norm(d)), rng.uniform(0.56, 0.95)))
    return out, {"facet": 44, "worn": 9, "chip": 50}[kind]


def sculpt(size, kind, seed):
    rng = np.random.default_rng(seed)
    big = max(size)
    level = 7 if big > 2 else 6
    d, faces, edges = sphere(level)
    planes, hard = planes_for(kind, rng)
    # Soft minimum of the distances to each plane: high powers leave crisp edges.
    inverse = np.zeros(len(d))
    for direction, distance in planes:
        n = np.array(direction, float)
        n /= np.linalg.norm(n)
        inverse += np.maximum(d @ n, 0) ** hard / distance**hard
    radius = np.maximum(inverse, 1e-9) ** (-1 / hard)
    # Corners never last: past this they are knocked off, unevenly.
    blunt = (1.08 if kind != "worn" else 0.98) + 0.1 * fbm(d * 2.3, seed + 1, 3)
    radius = -np.logaddexp(-radius * 28, -blunt * 28) / 28
    p = d * radius[:, None]
    half = np.array(size) / 2
    span = np.maximum(p.max(0) - p.min(0), 1e-6)
    p = (p - (p.max(0) + p.min(0)) / 2) / span * 2 * half
    unit = p / big  # The same rock at any size gets the same features.
    tone = 0.5 + 0.22 * fbm(unit * 5 + seed, seed + 3) + 0.1 * fbm(unit * 19, seed + 4)
    thick = size[2]

    if kind in ("ledge", "bedded", "plate"):
        # Beds: hard layers stand proud, soft ones are cut back. Joints break each into blocks.
        count = {"ledge": 4, "bedded": 5, "plate": 2}[kind]
        cuts = np.sort((np.arange(1, count) + rng.uniform(-0.38, 0.38, count - 1)) / count)
        level_z = p[:, 2] / thick + 0.5 + 0.05 * fbm(unit * 2.6, seed + 8, 3)
        bed = np.searchsorted(cuts, level_z).astype(np.int64)
        gap = np.abs(level_z[:, None] - cuts[None, :]).min(1) * thick / big
        proud = lattice(bed, bed * 0 + 3, bed * 0, seed) - 0.5
        # The seam between two beds comes and goes.
        groove = np.exp(-(gap / 0.007) ** 2) * smoothstep(-0.35, 0.35, fbm(unit * 4.7 + 3, seed + 9, 2))
        joint, joint2, block = cells(np.stack([unit[:, 0] * 3.1, unit[:, 1] * 3.1, bed * 3.7], 1) + 0.3 * noise(unit * 6, seed + 7)[:, None], seed + 5)
        crack = np.exp(-(((joint2 - joint)) / 0.05) ** 2)
        reach = {"ledge": 0.13, "bedded": 0.05, "plate": 0.05}[kind]
        side = np.clip(np.linalg.norm(p[:, :2] / half[:2], axis=1), 0, 1.4)
        flat = np.stack([p[:, 0], p[:, 1], np.zeros(len(p))], 1)
        push = reach * (0.9 * proud + 0.55 * (block - 0.5)) - 0.022 * groove - 0.012 * crack
        p = p + flat * (push * smoothstep(0.25, 0.8, side))[:, None]
        # The top breaks away in steps, one bed at a time.
        top = smoothstep(0.2, 0.44, p[:, 2] / thick)
        step = np.round((0.5 + 0.9 * fbm(unit * 2.1 + 9, seed + 6, 2) + 0.5 * (block - 0.5)) * 2.4) / 2.4
        p[:, 2] -= top * thick * np.clip(step, 0, 1) * {"ledge": 0.42, "bedded": 0.1, "plate": 0.16}[kind]
        p[:, 2] -= top * crack * big * (0.007 if kind == "ledge" else 0.004)
        tone += 0.2 * proud + 0.12 * (block - 0.5) - 0.14 * groove - 0.1 * crack

    n = normals_of(p, faces)
    n = blur(n, edges, len(p), 6)
    unit = p / big
    move = np.zeros(len(p))
    # Broad lumps, then scallops the wind has worn out of the faces.
    move += {"facet": 0.022, "worn": 0.05, "chip": 0.02, "bedded": 0.018, "ledge": 0.01, "plate": 0.012}[kind] * fbm(unit * 3.1 + 2, seed + 20, 3)
    if kind in ("facet", "worn", "chip"):
        near, second, _ = cells(unit * 3.6 + 0.35 * noise(unit * 5, seed + 21)[:, None], seed + 22)
        some = smoothstep(-0.1, 0.35, fbm(unit * 2.2 + 5, seed + 28, 2))
        move -= {"facet": 0.045, "worn": 0.035, "chip": 0.02}[kind] * some * np.clip(1 - (near / 0.62) ** 2, 0, 1)
        # Flakes off the edges leave small flat faces.
        _, _, flake = cells(unit * 9, seed + 23)
        move += 0.011 * (flake - 0.5)
    move += 0.008 * fbm(unit * 12, seed + 24, 4)
    rough = 0.008 if kind in ("plate",) else 0.011
    move += rough * (0.5 - np.abs(fbm(unit * 23, seed + 25, 3))) * 0.8
    # Pits: vesicles in lava, wind pits in the rest. They gather in patches.
    near, _, pick = cells(unit * (26 if big > 0.5 else 13), seed + 26)
    patch = smoothstep(-0.15, 0.4, fbm(unit * 3.4, seed + 27, 2))
    pits = np.where(pick > 0.45, np.clip(1 - (near / 0.4) ** 2, 0, 1), 0) * patch
    if kind in ("facet", "worn"):
        move -= 0.0085 * pits
        tone -= 0.12 * pits
    p = p + n * (move * big)[:, None]

    # Sit on a level base and match the size asked for exactly.
    p[:, 2] -= p[:, 2].min()
    floor = (0.1 if kind in ("facet", "worn", "chip") else 0.04) * p[:, 2].max()
    p[:, 2] = np.maximum(p[:, 2], floor) - floor
    lo, hi = p.min(0), p.max(0)
    p = (p - np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, 0])) * (np.array(size) / np.maximum(hi - lo, 1e-9))

    # Creases lie under the smoothed surface, worn edges above it.
    n = normals_of(p, faces)
    fine = ((p - blur(p, edges, len(p), 8)) * n).sum(1) / big
    broad = ((p - blur(p, edges, len(p), 60)) * n).sum(1) / big
    crease = np.clip(-fine / 0.004, 0, 1) * 0.5 + np.clip(-broad / 0.022, 0, 1) * 0.6
    under = np.clip(-n[:, 2], 0, 1) * 0.35 + 0.3 * np.exp(-p[:, 2] / (0.1 * thick)) * np.clip(1 - n[:, 2], 0, 1)
    openness = np.clip(1 - crease - under, 0.05, 1)
    wear = np.clip(fine / 0.0035, 0, 1) * 0.55 + np.clip(broad / 0.02, 0, 1) * 0.6
    return p, faces, n, np.stack([openness, np.clip(tone, 0, 1), np.clip(wear, 0, 1)], 1)


def build(name):
    size, kind, triangles, seed = ROCKS[name]
    p, faces, _, data = sculpt(size, kind, seed)
    return finish(name, p, faces, data, triangles)


def finish(name, p, faces, data, triangles):
    """The game's mesh: the dense one cut to its triangle budget, still shading like the sculpt."""
    dense = bpy.data.meshes.new(name + "_dense")
    dense.from_pydata(p.tolist(), [], faces.tolist())
    dense.shade_smooth()
    dense.update()
    high = bpy.data.objects.new(name + "_dense", dense)
    low = bpy.data.objects.new(name, dense.copy())
    low.data.name = name
    scene = bpy.context.scene.collection.objects
    scene.link(high)
    scene.link(low)

    bpy.context.view_layer.objects.active = low
    reduce = low.modifiers.new("Reduce", "DECIMATE")
    reduce.ratio = triangles / len(faces)
    bpy.ops.object.modifier_apply(modifier=reduce.name)
    copy = low.modifiers.new("Shade", "DATA_TRANSFER")
    copy.object = high
    copy.use_loop_data = True
    copy.data_types_loops = {"CUSTOM_NORMAL"}
    copy.loop_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.modifier_apply(modifier=copy.name)

    mesh = low.data
    tree = KDTree(len(p))
    for i, point in enumerate(p):
        tree.insert(point, i)
    tree.balance()
    layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for vert in mesh.vertices:
        hits = [i for _, i, _ in tree.find_n(vert.co, 12)]
        layer.data[vert.index].color = (*data[hits].mean(0), 1.0)
    mesh.color_attributes.active_color_index = 0
    mesh.color_attributes.render_color_index = 0

    # Share a normal round each vertex, except across a broken edge, which stays sharp.
    corner = np.array([loop.normal[:] for loop in mesh.loops])
    at = np.array([loop.vertex_index for loop in mesh.loops])
    face = np.zeros((len(corner), 3))
    for poly in mesh.polygons:
        for i in poly.loop_indices:
            face[i] = poly.normal[:]
    keep = np.zeros_like(corner)
    around = [[] for _ in mesh.vertices]
    for i, v in enumerate(at):
        around[v].append(i)
    for loops in around:
        n = face[loops]
        # A corner that took its normal from the far side of a crack falls back to its own face.
        wrong = (corner[loops] * n).sum(1) < 0.35
        corner[np.array(loops)[wrong]] = n[wrong]
        near = (n @ n.T > math.cos(math.radians(38))).astype(float)
        keep[loops] = near @ (corner[loops] + n * 0.6)
    keep /= np.maximum(np.linalg.norm(keep, axis=1, keepdims=True), 1e-9)
    mesh.normals_split_custom_set([Vector(v) for v in keep])
    bpy.data.objects.remove(high)
    return low


def export(obj, path):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_apply=False, export_yup=True,
        export_vertex_color="ACTIVE", export_materials="NONE", export_animations=False,
        export_texcoords=False, export_normals=True)


def main():
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in names or ROCKS:
        obj = build(name)
        export(obj, OUT / f"{name}.glb")
        print("ROCK", name, len(obj.data.loop_triangles) or len(obj.data.polygons), "tris", [round(v, 3) for v in obj.dimensions])


if __name__ == "__main__":
    main()
