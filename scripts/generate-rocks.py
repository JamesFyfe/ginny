"""Generate original Mars rock GLBs for the Jezero ground.

Run from the repo root:

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate-rocks.py

Blender stays on a factory-empty file. Nothing here opens or saves the user's scene.
"""

import json
import math
import os
import random
import struct
import sys
import traceback
from pathlib import Path

import addon_utils
import bmesh
import bpy
from mathutils import Vector, noise


ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "models" / "rocks"
CATALOG_PATH = ROOT / "src" / "config" / "rocks.ts"
PREVIEW_PATH = ROOT / "scripts" / "rocks-preview.png"

BUDGETS = {
    "pebble": (80, 220),
    "cobble": (150, 450),
    "stone": (250, 750),
    "slab": (120, 450),
    "boulder": (400, 1200),
}

HORIZONTAL_MAX = {
    "pebble": 0.4,
    "cobble": 0.7,
    "stone": 1.3,
    "slab": 1.6,
    "boulder": 2.2,
}


def srgb_hex(value):
    value = value.lstrip("#")
    channels = [int(value[i : i + 2], 16) / 255 for i in (0, 2, 4)]

    def linear(channel):
        if channel <= 0.04045:
            return channel / 12.92
        return ((channel + 0.055) / 1.055) ** 2.4

    return tuple(linear(channel) for channel in channels)


INK = srgb_hex("6e463c")
SOIL = srgb_hex("804838")
DUST = srgb_hex("9a5c48")
SAND = srgb_hex("c48468")
PALE = srgb_hex("d4a088")
BARK = srgb_hex("8e4e38")
GROUND = srgb_hex("d49464")
SKY = srgb_hex("e0b090")


def clamp(value, low=0.0, high=1.0):
    return max(low, min(high, value))


def mix(a, b, t):
    return tuple(a[i] * (1.0 - t) + b[i] * t for i in range(3))


def tri_count_mesh(mesh):
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def tri_count_bm(bm):
    return sum(max(len(face.verts) - 2, 0) for face in bm.faces)


def bbox_center(bm):
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    return Vector(
        (
            (min(xs) + max(xs)) * 0.5,
            (min(ys) + max(ys)) * 0.5,
            (min(zs) + max(zs)) * 0.5,
        )
    )


def measure_mesh(mesh):
    xs = [v.co.x for v in mesh.vertices]
    ys = [v.co.y for v in mesh.vertices]
    zs = [v.co.z for v in mesh.vertices]
    return min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)


def yaw_bm(bm, angle):
    c = math.cos(angle)
    s = math.sin(angle)
    for vert in bm.verts:
        x, y = vert.co.x, vert.co.y
        vert.co.x = x * c - y * s
        vert.co.y = x * s + y * c


def scale_bm(bm, sx, sy, sz):
    for vert in bm.verts:
        vert.co.x *= sx
        vert.co.y *= sy
        vert.co.z *= sz


def lobe(bm, direction, amount, power=1.35):
    direction = Vector(direction).normalized()
    center = bbox_center(bm)
    for vert in bm.verts:
        offset = vert.co - center
        if offset.length < 1e-8:
            continue
        facing = offset.normalized().dot(direction)
        if facing > 0.0:
            vert.co += direction * amount * (facing**power)


def facet(bm, direction, coverage, strength=1.0):
    direction = Vector(direction).normalized()
    dots = [vert.co.dot(direction) for vert in bm.verts]
    hi = max(dots)
    lo = min(dots)
    plane_d = hi - (hi - lo) * coverage
    for vert in bm.verts:
        dist = vert.co.dot(direction) - plane_d
        if dist > 0.0:
            vert.co -= direction * dist * strength


def chip_plane(bm, direction, coverage):
    direction = Vector(direction).normalized()
    dots = [vert.co.dot(direction) for vert in bm.verts]
    hi = max(dots)
    lo = min(dots)
    if hi - lo < 1e-6:
        return
    plane_d = hi - (hi - lo) * coverage
    plane_co = direction * plane_d
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm,
        geom=geom,
        dist=1e-5,
        plane_co=plane_co,
        plane_no=direction,
        clear_outer=True,
        clear_inner=False,
    )


def flatten_bottom(bm, fraction):
    zs = [vert.co.z for vert in bm.verts]
    z0 = min(zs)
    z1 = max(zs)
    height = z1 - z0
    if height < 1e-8:
        return
    cut = z0 + height * fraction
    for vert in bm.verts:
        if vert.co.z < cut:
            wobble = (math.sin(vert.co.x * 23.0 + vert.co.y * 17.0) * 0.5 + 0.5) * height * 0.012
            vert.co.z = cut + wobble


def displace(bm, amp, freq, octaves, seed):
    bm.normal_update()
    offset = Vector((seed * 0.17, seed * 0.09, seed * 0.13))
    for vert in bm.verts:
        total = 0.0
        amplitude = 1.0
        frequency = 1.0
        weight = 0.0
        for _ in range(octaves):
            sample = (vert.co + offset) * (freq * frequency)
            total += noise.noise(sample, noise_basis="PERLIN_ORIGINAL") * amplitude
            weight += amplitude
            amplitude *= 0.5
            frequency *= 2.07
        vert.co += vert.normal * (total / weight) * amp


def smooth(bm, iterations, factor):
    for _ in range(iterations):
        bmesh.ops.smooth_vert(
            bm,
            verts=list(bm.verts),
            factor=factor,
            use_axis_x=True,
            use_axis_y=True,
            use_axis_z=True,
        )


def cleanup(bm):
    loose = [vert for vert in bm.verts if not vert.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    if not bm.verts:
        return
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    if bm.edges:
        bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=1e-5)
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()


def densify(bm, minimum):
    if bm.faces:
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
    guard = 0
    while tri_count_bm(bm) < minimum and guard < 4 and bm.edges:
        bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=1, use_grid_fill=True)
        if bm.faces:
            bmesh.ops.triangulate(bm, faces=list(bm.faces))
        guard += 1
    return tri_count_bm(bm)


def add_cluster(pts, rng, center, normal, spread, count):
    normal = Vector(normal).normalized()
    helper = Vector((0.0, 0.0, 1.0)) if abs(normal.z) < 0.85 else Vector((1.0, 0.0, 0.0))
    tangent = normal.cross(helper).normalized()
    bitangent = normal.cross(tangent).normalized()
    for _ in range(count):
        pts.append(
            center
            + tangent * rng.uniform(-spread, spread)
            + bitangent * rng.uniform(-spread, spread)
            + normal * rng.uniform(-0.01, 0.012)
        )


def base_ring(pts, rng, rx, ry, z, count=7):
    for index in range(count):
        angle = index / count * math.tau + rng.uniform(-0.15, 0.15)
        pts.append(
            Vector(
                (
                    math.cos(angle) * rx * rng.uniform(0.72, 1.0),
                    math.sin(angle) * ry * rng.uniform(0.72, 1.0),
                    z + rng.uniform(-0.02, 0.02),
                )
            )
        )


def hull_from_points(points):
    bm = bmesh.new()
    for point in points:
        bm.verts.new(point)
    bm.verts.ensure_lookup_table()
    result = bmesh.ops.convex_hull(bm, input=list(bm.verts))
    junk = []
    for key in ("geom_interior", "geom_unused", "geom_holes"):
        junk.extend(result.get(key, []))
    verts = []
    seen = set()
    for item in junk:
        if isinstance(item, bmesh.types.BMVert) and item.index not in seen:
            seen.add(item.index)
            verts.append(item)
    if verts:
        bmesh.ops.delete(bm, geom=verts, context="VERTS")
    if not bm.faces:
        raise RuntimeError("convex hull produced no faces")
    return bm


def points_wedge(rng):
    pts = []
    for _ in range(28):
        along = rng.uniform(0.0, 1.0)
        butt = along**0.7
        if rng.random() < 0.4:
            y = rng.uniform(-0.07, 0.07) * (0.35 + butt)
            z = rng.uniform(0.02, 0.34) * (0.25 + butt)
        else:
            angle = rng.uniform(0.0, math.tau)
            y = math.cos(angle) * rng.uniform(0.12, 0.46) * (0.22 + butt)
            z = math.sin(angle) * rng.uniform(0.08, 0.24) * (0.3 + butt)
        x = (along - 0.42) * 1.25
        pts.append(Vector((x, y, z)))
    pts.append(Vector((0.82, 0.0, 0.03)))
    pts.append(Vector((0.74, 0.05, 0.08)))
    pts.append(Vector((0.74, -0.045, 0.07)))
    pts.append(Vector((0.62, 0.0, 0.2)))
    for y, z in ((-0.38, -0.08), (0.36, -0.1), (0.02, 0.32), (-0.2, 0.16), (0.22, 0.12), (0.0, -0.16)):
        pts.append(Vector((-0.58, y, z)))
    return pts


def points_blocky(rng, scales, faces):
    pts = []
    sx, sy, sz = scales
    base_ring(pts, rng, sx * 0.72, sy * 0.72, -sz * 0.42)
    for direction, reach, spread, count in faces:
        direction = Vector(direction).normalized()
        center = Vector((direction.x * sx, direction.y * sy, direction.z * sz)) * reach
        add_cluster(pts, rng, center, direction, spread, count)
        pts.append(center + direction * rng.uniform(0.0, spread * 0.35))
    return pts


def carve_crack(bm, angle, offset, depth, width):
    direction = Vector((math.cos(angle), math.sin(angle), 0.0))
    side = Vector((-direction.y, direction.x, 0.0))
    origin = side * offset
    zmin = min(vert.co.z for vert in bm.verts)
    for vert in bm.verts:
        rel = Vector((vert.co.x, vert.co.y, 0.0)) - origin
        perp = abs(rel.x * direction.y - rel.y * direction.x)
        if perp < width and vert.co.z > zmin + 0.004:
            falloff = 1.0 - perp / width
            vert.co.z = max(zmin + 0.003, vert.co.z - depth * (falloff**1.35))


def lift_side(bm, direction, amount):
    direction = Vector(direction).normalized()
    dots = [vert.co.dot(direction) for vert in bm.verts]
    mid = (max(dots) + min(dots)) * 0.5
    for vert in bm.verts:
        if vert.co.dot(direction) > mid:
            vert.co.z += amount


def rim_chips(bm, rng, count, depth):
    radii = [math.hypot(vert.co.x, vert.co.y) for vert in bm.verts]
    reach = max(radii) if radii else 1.0
    for _ in range(count):
        angle = rng.uniform(0.0, math.tau)
        direction = Vector((math.cos(angle), math.sin(angle), 0.0))
        support = max(vert.co.dot(direction) for vert in bm.verts)
        inset = support - reach * depth * rng.uniform(0.65, 1.15)
        wedge = rng.uniform(0.55, 0.9)
        for vert in bm.verts:
            horiz = Vector((vert.co.x, vert.co.y, 0.0))
            if horiz.length < 1e-6:
                continue
            if horiz.normalized().dot(direction) < wedge:
                continue
            dist = vert.co.dot(direction) - inset
            if dist > 0.0:
                vert.co -= direction * dist


def warp_top(bm, amp, freq, seed):
    zs = [vert.co.z for vert in bm.verts]
    z_mid = (min(zs) + max(zs)) * 0.5
    for vert in bm.verts:
        if vert.co.z < z_mid:
            continue
        sample = Vector((vert.co.x * freq, vert.co.y * freq, seed))
        vert.co.z += noise.noise(sample, noise_basis="PERLIN_ORIGINAL") * amp


def build_hull_rock(spec, rng):
    if spec["points"] == "wedge":
        pts = points_wedge(rng)
    else:
        pts = points_blocky(rng, spec["scales"], spec["faces"])
    bm = hull_from_points(pts)
    for direction, amount in spec.get("dents", []):
        lobe(bm, direction, -amount, power=1.15)
    for direction, coverage in spec.get("chips", []):
        chip_plane(bm, direction, coverage)
    for direction, coverage, strength in spec.get("facets", []):
        facet(bm, direction, coverage, strength)
    yaw_bm(bm, spec["yaw"])
    flatten_bottom(bm, spec["bottom"])
    cleanup(bm)
    return bm


def build_worn_rock(spec, rng):
    del rng
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=spec["sub"], radius=1.0)
    scale_bm(bm, *spec["scales"])
    displace(bm, spec["amp"], spec["freq"], spec["octaves"], spec["seed"])
    for direction, amount in spec.get("lobes", []):
        lobe(bm, direction, amount, power=spec.get("lobe_power", 1.4))
    for direction, amount in spec.get("dents", []):
        lobe(bm, direction, -amount, power=1.2)
    if spec.get("wind"):
        direction, coverage, strength = spec["wind"]
        facet(bm, direction, coverage, strength)
    smooth(bm, spec["smooth"], spec["smooth_factor"])
    yaw_bm(bm, spec["yaw"])
    flatten_bottom(bm, spec["bottom"])
    cleanup(bm)
    return bm


def build_slab(spec, rng):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    scale_bm(bm, *spec["scales"])
    bmesh.ops.subdivide_edges(
        bm,
        edges=list(bm.edges),
        cuts=spec["cuts"],
        use_grid_fill=True,
    )
    # Push a few rim vertices out before the chips so the plate is not a rectangle.
    radii = [math.hypot(vert.co.x, vert.co.y) for vert in bm.verts]
    reach = max(radii) if radii else 1.0
    for vert in bm.verts:
        radius = math.hypot(vert.co.x, vert.co.y)
        if radius < reach * 0.82:
            continue
        angle = math.atan2(vert.co.y, vert.co.x)
        bulge = noise.noise(Vector((angle * 1.7, spec["seed"], vert.co.z)), noise_basis="PERLIN_ORIGINAL")
        vert.co.x += math.cos(angle) * bulge * reach * 0.07
        vert.co.y += math.sin(angle) * bulge * reach * 0.07
    rim_chips(bm, rng, spec["chips"], spec["chip_depth"])
    for direction, coverage in spec.get("bites", []):
        chip_plane(bm, direction, coverage)
    if spec.get("lift"):
        lift_side(bm, spec["lift"][0], spec["lift"][1])
    warp_top(bm, spec["warp"], spec["warp_freq"], spec["seed"])
    yaw_bm(bm, spec["yaw"])
    flatten_bottom(bm, spec["bottom"])
    if spec.get("crack"):
        angle, offset, depth, width = spec["crack"]
        carve_crack(bm, angle, offset, depth, width)
    cleanup(bm)
    return bm


def bm_to_object(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.validate(clean_customdata=False)
    return obj


def decimate_to_range(obj, minimum, maximum, target):
    count = tri_count_mesh(obj.data)
    if minimum <= count <= maximum:
        return count

    def trial(ratio):
        mod = obj.modifiers.new("Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.update()
        depsgraph = bpy.context.evaluated_depsgraph_get()
        evaluated = obj.evaluated_get(depsgraph)
        trial_mesh = bpy.data.meshes.new_from_object(evaluated, depsgraph=depsgraph)
        obj.modifiers.remove(mod)
        return trial_mesh, tri_count_mesh(trial_mesh)

    def score_of(trial_count):
        if trial_count < minimum:
            return 100000 + (minimum - trial_count)
        if trial_count > maximum:
            return 100000 + (trial_count - maximum)
        return abs(trial_count - target)

    best_mesh = None
    best_count = count
    best_score = score_of(count)
    low = 0.04
    high = 0.98
    for _ in range(16):
        ratio = (low + high) * 0.5
        trial_mesh, trial_count = trial(ratio)
        score = score_of(trial_count)
        if score < best_score:
            if best_mesh is not None:
                bpy.data.meshes.remove(best_mesh)
            best_mesh = trial_mesh
            best_count = trial_count
            best_score = score
        else:
            bpy.data.meshes.remove(trial_mesh)
        if trial_count > target:
            high = ratio
        else:
            low = ratio

    if not (minimum <= best_count <= maximum):
        for step in range(4, 40):
            trial_mesh, trial_count = trial(step / 40.0)
            score = score_of(trial_count)
            if score < best_score:
                if best_mesh is not None:
                    bpy.data.meshes.remove(best_mesh)
                best_mesh = trial_mesh
                best_count = trial_count
                best_score = score
            else:
                bpy.data.meshes.remove(trial_mesh)

    if best_mesh is not None:
        old = obj.data
        old.name = f"{obj.name}_predecimate"
        best_mesh.name = obj.name
        obj.data = best_mesh
        if old.users == 0:
            bpy.data.meshes.remove(old)
    return tri_count_mesh(obj.data)


def limit_density(obj, role):
    low, high = BUDGETS[role]
    count = tri_count_mesh(obj.data)
    if count > high:
        target = high - int((high - low) * 0.18)
        count = decimate_to_range(obj, low, high, target)
    if count < low:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        densify(bm, low)
        bm.to_mesh(obj.data)
        bm.free()
        count = tri_count_mesh(obj.data)
        if count > high:
            target = (low + high) // 2
            count = decimate_to_range(obj, low, high, target)
    return count


def add_detail(bm, high):
    """One extra subdivision when the hull is still coarse for its budget."""
    count = tri_count_bm(bm)
    if count < high * 0.62 and bm.edges:
        bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=1, use_grid_fill=True)
        if bm.faces:
            bmesh.ops.triangulate(bm, faces=list(bm.faces))
    return tri_count_bm(bm)


def pinch_crest(bm, amount):
    zs = [vert.co.z for vert in bm.verts]
    z0 = min(zs)
    height = max(max(zs) - z0, 1e-6)
    for vert in bm.verts:
        along = max(0.0, (vert.co.z - z0) / height)
        vert.co.y *= 1.0 - amount * (along**1.3)


def mesh_extent(bm):
    xs = [vert.co.x for vert in bm.verts]
    ys = [vert.co.y for vert in bm.verts]
    zs = [vert.co.z for vert in bm.verts]
    return max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), 1e-6)


def close_holes(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if bm.verts:
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
    edges = [edge for edge in bm.edges if edge.is_boundary]
    if edges:
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    leftover = sum(1 for edge in bm.edges if edge.is_boundary)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return leftover


def disturb_surface(mesh, spec):
    """Break perfect hull planes after the triangle budget is settled."""
    if spec["family"] not in ("hull", "slab"):
        return
    bm = bmesh.new()
    bm.from_mesh(mesh)
    size = mesh_extent(bm)
    if spec["family"] == "hull":
        displace(
            bm,
            size * spec.get("grit", 0.05),
            spec.get("grit_freq", 1.8),
            3,
            spec["seed"] + 3,
        )
        for direction, amount in spec.get("pushes", []):
            lobe(bm, direction, size * amount, power=1.25)
        for direction, amount in spec.get("dents", []):
            lobe(bm, direction, -size * amount * 0.65, power=1.15)
        if spec.get("crest"):
            pinch_crest(bm, spec["crest"])
        for direction, coverage in spec.get("cuts", []):
            facet(bm, direction, coverage, 1.0)
        flatten_bottom(bm, spec["bottom"] * 0.55)
    else:
        warp_top(bm, size * 0.012, 1.7, spec["seed"] + 5)
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def fit_mesh(mesh, target_horiz, target_height=None):
    minx, maxx, miny, maxy, minz, maxz = measure_mesh(mesh)
    horiz = max(maxx - minx, maxy - miny)
    if horiz < 1e-6:
        raise RuntimeError("rock has no horizontal extent")
    scale = target_horiz / horiz
    for vert in mesh.vertices:
        vert.co *= scale
    if target_height is not None:
        _, _, _, _, minz, maxz = measure_mesh(mesh)
        height = maxz - minz
        if height > 1e-6:
            zscale = target_height / height
            for vert in mesh.vertices:
                vert.co.z *= zscale
    minx, maxx, miny, maxy, minz, maxz = measure_mesh(mesh)
    cx = (minx + maxx) * 0.5
    cy = (miny + maxy) * 0.5
    for vert in mesh.vertices:
        vert.co.x -= cx
        vert.co.y -= cy
        vert.co.z -= minz
        if vert.co.z < 0.0:
            vert.co.z = 0.0
    mesh.update()


def paint(mesh, spec):
    mesh.update()
    adjacency = [[] for _ in mesh.vertices]
    for edge in mesh.edges:
        a, b = edge.vertices
        adjacency[a].append(b)
        adjacency[b].append(a)
    zs = [vert.co.z for vert in mesh.vertices]
    z0 = min(zs)
    height = max(max(zs) - z0, 1e-6)
    while len(mesh.color_attributes):
        mesh.color_attributes.remove(mesh.color_attributes[0])
    layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    mesh.color_attributes.active_color_index = 0
    mesh.color_attributes.render_color_index = 0

    shadow, body, dust_col = spec["palette"]
    seed = spec["seed"]
    freq = spec["color_freq"]
    blotch_freq = 2.4 / spec["target"]
    samples = []
    for poly in mesh.polygons:
        up = max(0.0, poly.normal.z)
        for loop_index in poly.loop_indices:
            vi = mesh.loops[loop_index].vertex_index
            vert = mesh.vertices[vi]
            neighbors = adjacency[vi]
            if neighbors:
                average = sum(mesh.vertices[j].co.z for j in neighbors) / len(neighbors)
                crease = max(0.0, (average - vert.co.z) / height)
            else:
                crease = 0.0
            height_t = (vert.co.z - z0) / height
            n1 = noise.noise(
                vert.co * freq + Vector((seed * 0.17, 1.7, 0.4)),
                noise_basis="PERLIN_ORIGINAL",
            )
            n2 = noise.noise(
                vert.co * freq * 2.6 + Vector((0.4, seed * 0.11, 2.2)),
                noise_basis="PERLIN_ORIGINAL",
            )
            blotch = noise.noise(
                vert.co * blotch_freq + Vector((seed * 0.05, 0.2, seed * 0.08)),
                noise_basis="PERLIN_ORIGINAL",
            )
            tone = clamp(0.28 + 0.62 * n1 + 0.18 * blotch)
            color = mix(shadow, body, tone)
            if blotch > 0.05:
                color = mix(color, dust_col, clamp(0.15 + blotch * 0.55))
            elif n2 < -0.25:
                color = mix(color, shadow, 0.55)
            down = max(0.0, -poly.normal.z)
            dust_t = clamp(up * 0.95 + height_t * 0.4 + max(blotch, 0.0) * 0.15 - crease * 1.3 - down * 0.35)
            color = mix(color, dust_col, clamp(dust_t * spec["dust"]))
            value = clamp(0.7 + 0.34 * n2 + 0.12 * n1, 0.45, 1.25)
            darken = 1.0 - clamp(crease * 3.2) * 0.7 - down * 0.22
            color = tuple(clamp(channel * value * darken, 0.0, 1.0) for channel in color)
            layer.data[loop_index].color = (color[0], color[1], color[2], 1.0)
            samples.append(color)
    mean = (
        sum(c[0] for c in samples) / len(samples),
        sum(c[1] for c in samples) / len(samples),
        sum(c[2] for c in samples) / len(samples),
    )
    var = sum((c[0] - mean[0]) ** 2 + (c[1] - mean[1]) ** 2 + (c[2] - mean[2]) ** 2 for c in samples)
    var /= len(samples)
    return mean, var


def add_material(obj):
    mat = bpy.data.materials.new(obj.name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.92
    bsdf.inputs["Metallic"].default_value = 0.0
    vertex_color = nodes.new("ShaderNodeVertexColor")
    vertex_color.layer_name = "Color"
    color_out = vertex_color.outputs.get("Color") or vertex_color.outputs[0]
    links.new(color_out, bsdf.inputs["Base Color"])
    obj.data.materials.append(mat)


def shade_mesh(mesh, flat):
    if flat:
        mesh.shade_flat()
    else:
        mesh.shade_smooth()
    mesh.update()


def export_object(obj, path):
    for other in bpy.context.view_layer.objects:
        other.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.location = (0.0, 0.0, 0.0)
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_texcoords=True,
        export_normals=True,
        check_existing=False,
        export_copyright="",
    )


def load_glb(path):
    data = Path(path).read_bytes()
    if data[16:20] != b"JSON":
        raise RuntimeError(f"{path} is not a GLB")
    json_len = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20 : 20 + json_len])


def quat_mul(a, b):
    aw, ax, ay, az = a
    bw, bx, by, bz = b
    return (
        aw * bw - ax * bx - ay * by - az * bz,
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
    )


def quat_rotate(q, v):
    w, x, y, z = q
    vx, vy, vz = v
    ix = w * vx + y * vz - z * vy
    iy = w * vy + z * vx - x * vz
    iz = w * vz + x * vy - y * vx
    iw = -x * vx - y * vy - z * vz
    return (
        ix * w + iw * -x + iy * -z - iz * -y,
        iy * w + iw * -y + iz * -x - ix * -z,
        iz * w + iw * -z + ix * -y - iy * -x,
    )


def world_bounds(gltf):
    nodes = gltf.get("nodes") or []
    parent = [-1] * len(nodes)
    for index, node in enumerate(nodes):
        for child in node.get("children") or []:
            parent[child] = index

    def world_of(index):
        chain = []
        cursor = index
        while cursor >= 0:
            chain.append(cursor)
            cursor = parent[cursor]
        chain.reverse()
        translation = (0.0, 0.0, 0.0)
        rotation = (1.0, 0.0, 0.0, 0.0)
        scale = (1.0, 1.0, 1.0)
        for node_index in chain:
            node = nodes[node_index]
            if "matrix" in node:
                raise RuntimeError("node uses a matrix transform; bounds helper expects TRS")
            local_t = node.get("translation", [0, 0, 0])
            xyzw = node.get("rotation", [0, 0, 0, 1])
            local_r = (xyzw[3], xyzw[0], xyzw[1], xyzw[2])
            local_s = node.get("scale", [1, 1, 1])
            moved = quat_rotate(
                rotation,
                (local_t[0] * scale[0], local_t[1] * scale[1], local_t[2] * scale[2]),
            )
            translation = (
                translation[0] + moved[0],
                translation[1] + moved[1],
                translation[2] + moved[2],
            )
            rotation = quat_mul(rotation, local_r)
            scale = (scale[0] * local_s[0], scale[1] * local_s[1], scale[2] * local_s[2])
        return translation, rotation, scale

    mn = [math.inf, math.inf, math.inf]
    mx = [-math.inf, -math.inf, -math.inf]
    found = False
    for index, node in enumerate(nodes):
        if "mesh" not in node:
            continue
        translation, rotation, scale = world_of(index)
        mesh = gltf["meshes"][node["mesh"]]
        for prim in mesh["primitives"]:
            acc_index = prim["attributes"].get("POSITION")
            if acc_index is None:
                continue
            acc = gltf["accessors"][acc_index]
            found = True
            for x in (acc["min"][0], acc["max"][0]):
                for y in (acc["min"][1], acc["max"][1]):
                    for z in (acc["min"][2], acc["max"][2]):
                        point = quat_rotate(rotation, (x * scale[0], y * scale[1], z * scale[2]))
                        world = (
                            point[0] + translation[0],
                            point[1] + translation[1],
                            point[2] + translation[2],
                        )
                        for axis in range(3):
                            mn[axis] = min(mn[axis], world[axis])
                            mx[axis] = max(mx[axis], world[axis])
    if not found:
        raise RuntimeError("no POSITION accessor")
    size = [mx[i] - mn[i] for i in range(3)]
    return mn, mx, size


def glb_tris(gltf):
    total = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            if "indices" not in prim:
                raise RuntimeError("primitive has no indices")
            total += gltf["accessors"][prim["indices"]]["count"] // 3
    return total


def fmt_num(value):
    text = f"{value:.4f}".rstrip("0").rstrip(".")
    if "." not in text:
        text += ".0"
    return text


def write_catalog(rows):
    lines = [
        "/** Original dusty rocks for the Jezero ground, in metres. */",
        "",
        "export type RockRole = 'pebble' | 'cobble' | 'stone' | 'slab' | 'boulder'",
        "",
        "export type RockAsset = {",
        "  file: string // 'models/rocks/pebble_sharp.glb' relative to public/, same style as src/config/models.ts",
        "  role: RockRole",
        "  /** Half of the larger horizontal size, metres. Used to space instances. */",
        "  radius: number",
        "}",
        "",
        "export const rockAssets = [",
    ]
    for row in rows:
        lines.append(
            "  { file: 'models/rocks/%s.glb', role: '%s', radius: %s },"
            % (row["name"], row["role"], fmt_num(row["radius"]))
        )
    lines.append("] as const")
    lines.append("")
    CATALOG_PATH.write_text("\n".join(lines))


def look_at(obj, target):
    direction = target - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_lineup(objects):
    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_EEVEE"
    except TypeError as exc:
        print("EEVEE rejected:", exc)
        scene.render.engine = "BLENDER_WORKBENCH"

    if scene.render.engine == "BLENDER_EEVEE":
        scene.eevee.taa_render_samples = 32
        if hasattr(scene.eevee, "use_shadows"):
            scene.eevee.use_shadows = True

    xs = []
    for obj in objects:
        xs.append(obj.location.x)
    center = Vector((sum(xs) / len(xs), 0.05, 0.28))

    ground_bm = bmesh.new()
    half_x = (max(xs) - min(xs)) * 0.5 + 3.5
    half_y = 6.0
    coords = [
        (center.x - half_x, -half_y, -0.002),
        (center.x + half_x, -half_y, -0.002),
        (center.x + half_x, half_y, -0.002),
        (center.x - half_x, half_y, -0.002),
    ]
    verts = [ground_bm.verts.new(co) for co in coords]
    ground_bm.faces.new(verts)
    ground = bm_to_object("ground", ground_bm)
    ground_mat = bpy.data.materials.new("ground")
    ground_mat.use_nodes = True
    ground_bsdf = next(node for node in ground_mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    ground_bsdf.inputs["Base Color"].default_value = (*GROUND, 1.0)
    ground_bsdf.inputs["Roughness"].default_value = 1.0
    ground_bsdf.inputs["Metallic"].default_value = 0.0
    ground.data.materials.append(ground_mat)

    world = bpy.data.worlds.new("Sky")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    if background is None:
        background = world.node_tree.nodes.new("ShaderNodeBackground")
        output = world.node_tree.nodes.new("ShaderNodeOutputWorld")
        world.node_tree.links.new(background.outputs["Background"], output.inputs["Surface"])
    background.inputs[0].default_value = (*SKY, 1.0)
    background.inputs[1].default_value = 0.32

    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = 4.2
    sun_data.color = (1.0, 0.74, 0.5)
    if hasattr(sun_data, "angle"):
        sun_data.angle = math.radians(3.5)
    sun = bpy.data.objects.new("sun", sun_data)
    scene.collection.objects.link(sun)
    sun.location = center + Vector((5.5, 2.8, 7.5))
    look_at(sun, center)

    fill_data = bpy.data.lights.new("fill", "SUN")
    fill_data.energy = 0.4
    fill_data.color = (0.95, 0.86, 0.74)
    fill = bpy.data.objects.new("fill", fill_data)
    scene.collection.objects.link(fill)
    fill.location = center + Vector((-3.0, -6.0, 4.0))
    look_at(fill, center)

    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 48
    cam_data.clip_start = 0.01
    cam_data.clip_end = 200.0
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    from bpy_extras.object_utils import world_to_camera_view

    bpy.context.view_layer.update()
    try:
        scene.view_settings.view_transform = "Standard"
    except TypeError:
        pass
    corners = []
    for obj in objects:
        for corner in obj.bound_box:
            corners.append(obj.matrix_world @ Vector(corner))
    look = Vector((0.0, 1.35, 0.32))
    cam_data.lens = 22
    back = 1.05
    lift = 0.78

    def rocks_in_frame():
        cam.location = Vector((0.05, -back, lift))
        look_at(cam, look)
        bpy.context.view_layer.update()
        projected = [world_to_camera_view(scene, cam, corner) for corner in corners]
        px = [p.x for p in projected]
        py = [p.y for p in projected]
        pz = [p.z for p in projected]
        return (
            min(pz) > 0.02
            and min(px) > 0.02
            and max(px) < 0.98
            and min(py) > 0.02
            and max(py) < 0.96
        )

    for _ in range(18):
        if rocks_in_frame():
            break
        back *= 1.12
        lift *= 1.04
    else:
        rocks_in_frame()
    print(f"preview camera y={-back:.2f} z={lift:.2f} lens={cam_data.lens}")
    sun.location = cam.location + Vector((-1.6, -0.15, 2.8))
    look_at(sun, look)
    fill.location = cam.location + Vector((1.8, 0.3, 0.7))
    look_at(fill, look)

    scene.render.resolution_x = 2400
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(PREVIEW_PATH)
    bpy.ops.render.render(write_still=True)


ROCKS = [
    {
        "name": "pebble_sharp",
        "role": "pebble",
        "family": "hull",
        "points": "wedge",
        "seed": 11,
        "yaw": 0.55,
        "bottom": 0.12,
        "target": 0.14,
        "target_height": 0.072,
        "flat": True,
        "palette": (INK, BARK, SAND),
        "dust": 0.78,
        "color_freq": 22.0,
        "chips": [((0.2, -1.0, 0.35), 0.18)],
        "grit": 0.075,
        "grit_freq": 2.4,
        "crest": 0.42,
        "pushes": [((0.85, 0.15, 0.4), 0.2)],
        "cuts": [((0.1, 0.15, 1.0), 0.24), ((-0.35, 0.85, 0.25), 0.16)],
    },
    {
        "name": "pebble_round",
        "role": "pebble",
        "family": "worn",
        "seed": 23,
        "sub": 3,
        "scales": (1.32, 0.78, 0.84),
        "amp": 0.04,
        "freq": 0.85,
        "octaves": 2,
        "lobes": [((1.0, 0.05, 0.12), 0.28), ((0.1, 0.2, 0.85), 0.1)],
        "dents": [((-0.15, 0.95, 0.05), 0.16)],
        "wind": ((0.35, 0.82, 0.45), 0.34, 0.92),
        "smooth": 1,
        "smooth_factor": 0.28,
        "yaw": -0.4,
        "bottom": 0.14,
        "target": 0.16,
        "target_height": None,
        "flat": False,
        "palette": (SOIL, DUST, PALE),
        "dust": 0.8,
        "color_freq": 18.0,
    },
    {
        "name": "pebble_flat",
        "role": "pebble",
        "family": "slab",
        "seed": 37,
        "scales": (1.25, 0.78, 0.22),
        "cuts": 3,
        "chips": 8,
        "chip_depth": 0.22,
        "bites": [((1.0, 0.35, 0.04), 0.26), ((-0.7, -0.85, 0.02), 0.18)],
        "warp": 0.012,
        "warp_freq": 2.4,
        "yaw": 0.35,
        "bottom": 0.1,
        "target": 0.18,
        "target_height": 0.048,
        "flat": True,
        "palette": (BARK, DUST, PALE),
        "dust": 0.74,
        "color_freq": 20.0,
    },
    {
        "name": "cobble_a",
        "role": "cobble",
        "family": "hull",
        "points": "block",
        "seed": 41,
        "scales": (0.62, 0.5, 0.48),
        "yaw": 0.7,
        "bottom": 0.16,
        "target": 0.3,
        "target_height": None,
        "flat": True,
        "palette": (INK, BARK, SAND),
        "dust": 0.66,
        "color_freq": 11.0,
        "grit": 0.06,
        "grit_freq": 1.9,
        "pushes": [((0.75, -0.35, 0.35), 0.16)],
        "cuts": [((0.15, 0.9, 0.45), 0.2), ((-0.85, 0.05, 0.4), 0.15)],
        "faces": [
            ((1.0, 0.15, 0.25), 0.92, 0.16, 5),
            ((-0.85, 0.35, 0.2), 0.84, 0.15, 5),
            ((0.2, 1.0, 0.1), 0.8, 0.14, 5),
            ((-0.1, -1.0, 0.15), 0.88, 0.13, 4),
            ((0.35, -0.2, 1.0), 0.78, 0.14, 5),
            ((0.7, 0.65, 0.55), 0.7, 0.1, 4),
            ((-0.6, -0.45, 0.7), 0.66, 0.1, 4),
        ],
        "dents": [((0.4, -0.8, 0.3), 0.08)],
    },
    {
        "name": "cobble_b",
        "role": "cobble",
        "family": "worn",
        "seed": 53,
        "sub": 4,
        "scales": (1.28, 0.86, 0.7),
        "amp": 0.16,
        "freq": 1.15,
        "octaves": 3,
        "lobes": [((0.9, -0.25, 0.2), 0.42), ((-0.15, 0.35, 0.9), 0.2)],
        "dents": [((-0.8, 0.4, 0.1), 0.28)],
        "wind": ((-0.15, 0.95, 0.3), 0.2, 0.5),
        "smooth": 1,
        "smooth_factor": 0.22,
        "yaw": 1.1,
        "bottom": 0.14,
        "target": 0.36,
        "target_height": None,
        "flat": False,
        "palette": (SOIL, SAND, PALE),
        "dust": 0.72,
        "color_freq": 9.5,
        "lobe_power": 1.25,
    },
    {
        "name": "stone_jagged",
        "role": "stone",
        "family": "hull",
        "points": "block",
        "seed": 67,
        "scales": (0.72, 0.56, 0.5),
        "yaw": -0.85,
        "bottom": 0.1,
        "target": 0.62,
        "target_height": None,
        "flat": True,
        "palette": (INK, SOIL, SAND),
        "dust": 0.52,
        "color_freq": 6.5,
        "grit": 0.07,
        "grit_freq": 1.7,
        "crest": 0.08,
        "pushes": [((0.85, 0.35, 0.2), 0.18), ((-0.2, 0.9, 0.25), 0.12)],
        "cuts": [((0.95, -0.15, 0.25), 0.2), ((-0.25, 0.9, 0.4), 0.17)],
        "faces": [
            ((1.15, 0.1, 0.45), 1.05, 0.08, 3),
            ((-0.3, 1.05, 0.55), 0.98, 0.07, 3),
            ((0.15, -0.95, 0.7), 1.02, 0.07, 3),
            ((-0.9, -0.25, 0.2), 0.86, 0.1, 4),
            ((0.45, 0.35, 1.15), 0.9, 0.08, 3),
            ((-0.55, 0.4, 0.95), 0.78, 0.07, 3),
            ((0.8, -0.7, 0.25), 0.84, 0.08, 3),
            ((1.15, 0.05, 0.85), 1.22, 0.045, 2),
            ((-0.2, 1.1, 0.55), 1.18, 0.04, 2),
            ((-0.15, -0.2, -0.2), 0.4, 0.08, 3),
        ],
        "chips": [((0.95, 0.15, 0.2), 0.14), ((-0.2, 0.9, 0.45), 0.12)],
    },
    {
        "name": "stone_block",
        "role": "stone",
        "family": "hull",
        "points": "block",
        "seed": 71,
        "scales": (0.74, 0.52, 0.64),
        "yaw": 0.25,
        "bottom": 0.12,
        "target": 0.74,
        "target_height": 0.46,
        "flat": True,
        "palette": (INK, SOIL, SAND),
        "dust": 0.5,
        "color_freq": 5.2,
        "grit": 0.04,
        "grit_freq": 1.4,
        "pushes": [((0.25, 0.1, 0.95), 0.1)],
        "cuts": [((0.9, 0.3, 0.35), 0.16)],
        "faces": [
            ((1.0, 0.05, 0.12), 0.96, 0.22, 6),
            ((-1.0, 0.12, 0.08), 0.9, 0.2, 6),
            ((0.08, 1.0, 0.1), 0.82, 0.16, 5),
            ((-0.05, -1.0, 0.16), 0.88, 0.16, 5),
            ((0.2, 0.05, 1.0), 0.74, 0.18, 5),
            ((0.72, 0.55, 0.48), 0.62, 0.12, 4),
        ],
    },
    {
        "name": "stone_worn",
        "role": "stone",
        "family": "worn",
        "seed": 83,
        "sub": 4,
        "scales": (1.42, 0.92, 0.64),
        "amp": 0.075,
        "freq": 0.75,
        "octaves": 2,
        "lobes": [((0.12, 0.15, 1.0), 0.18), ((1.0, -0.2, 0.05), 0.26)],
        "dents": [((-0.9, 0.2, 0.05), 0.16)],
        "wind": ((0.45, 0.8, 0.42), 0.36, 0.9),
        "smooth": 2,
        "smooth_factor": 0.32,
        "yaw": 2.1,
        "bottom": 0.18,
        "target": 0.58,
        "target_height": None,
        "flat": False,
        "palette": (DUST, SAND, PALE),
        "dust": 0.92,
        "color_freq": 5.8,
    },
    {
        "name": "slab_wide",
        "role": "slab",
        "family": "slab",
        "seed": 97,
        "scales": (1.4, 0.82, 0.16),
        "cuts": 5,
        "chips": 7,
        "chip_depth": 0.14,
        "bites": [((-0.8, 1.0, 0.0), 0.12)],
        "warp": 0.018,
        "warp_freq": 1.6,
        "yaw": 0.18,
        "bottom": 0.12,
        "target": 1.05,
        "target_height": 0.16,
        "flat": True,
        "palette": (SOIL, SAND, PALE),
        "dust": 0.86,
        "color_freq": 3.6,
    },
    {
        "name": "slab_broken",
        "role": "slab",
        "family": "slab",
        "seed": 101,
        "scales": (1.15, 0.72, 0.15),
        "cuts": 5,
        "chips": 4,
        "chip_depth": 0.12,
        "bites": [((1.0, 0.55, 0.02), 0.34), ((-0.9, -0.7, 0.0), 0.16)],
        "lift": ((-0.2, 1.0, 0.0), 0.05),
        "crack": (0.4, 0.04, 0.055, 0.09),
        "warp": 0.01,
        "warp_freq": 2.1,
        "yaw": -0.45,
        "bottom": 0.1,
        "target": 0.8,
        "target_height": 0.13,
        "flat": True,
        "palette": (BARK, SOIL, SAND),
        "dust": 0.64,
        "color_freq": 4.4,
    },
    {
        "name": "boulder_a",
        "role": "boulder",
        "family": "hull",
        "points": "block",
        "seed": 113,
        "scales": (0.68, 0.56, 0.62),
        "yaw": 0.95,
        "bottom": 0.15,
        "target": 1.25,
        "target_height": None,
        "flat": True,
        "palette": (INK, BARK, SAND),
        "dust": 0.6,
        "color_freq": 2.8,
        "grit": 0.07,
        "grit_freq": 1.5,
        "pushes": [((0.55, 0.2, 0.7), 0.12), ((-0.85, 0.25, 0.15), 0.14)],
        "cuts": [((1.0, -0.2, 0.3), 0.18), ((-0.15, 0.75, 0.55), 0.15)],
        "faces": [
            ((1.05, 0.2, 0.55), 1.0, 0.12, 4),
            ((-0.75, 0.55, 0.85), 0.96, 0.1, 4),
            ((0.1, -1.05, 0.35), 0.9, 0.11, 4),
            ((-1.0, -0.15, 0.25), 0.86, 0.12, 4),
            ((0.55, 0.85, 0.3), 0.8, 0.1, 4),
            ((0.25, -0.15, 1.15), 0.88, 0.1, 3),
            ((-0.35, -0.7, 0.7), 0.74, 0.09, 3),
            ((0.85, -0.45, 0.7), 0.7, 0.08, 3),
        ],
        "chips": [((0.8, -0.3, 0.4), 0.13)],
        "dents": [((-0.2, 0.75, 0.2), 0.18)],
    },
    {
        "name": "boulder_b",
        "role": "boulder",
        "family": "worn",
        "seed": 127,
        "sub": 4,
        "scales": (1.52, 1.08, 0.66),
        "amp": 0.12,
        "freq": 0.62,
        "octaves": 2,
        "lobes": [((1.0, 0.08, -0.08), 0.46), ((-0.2, -0.15, 0.75), 0.14)],
        "dents": [((-0.1, 1.0, 0.05), 0.3), ((0.25, -0.85, 0.3), 0.14)],
        "wind": ((-0.55, 0.4, 0.62), 0.28, 0.78),
        "smooth": 2,
        "smooth_factor": 0.26,
        "yaw": -1.35,
        "bottom": 0.18,
        "target": 1.55,
        "target_height": None,
        "flat": False,
        "palette": (SOIL, DUST, PALE),
        "dust": 0.74,
        "color_freq": 2.4,
        "lobe_power": 1.2,
    },
]


def build_spec(spec):
    rng = random.Random(spec["seed"])
    family = spec["family"]
    if family == "hull":
        bm = build_hull_rock(spec, rng)
    elif family == "worn":
        bm = build_worn_rock(spec, rng)
    elif family == "slab":
        bm = build_slab(spec, rng)
    else:
        raise RuntimeError(family)
    low, high = BUDGETS[spec["role"]]
    before = densify(bm, low)
    if family == "hull":
        before = add_detail(bm, high)
    obj = bm_to_object(spec["name"], bm)
    count = limit_density(obj, spec["role"])
    disturb_surface(obj.data, spec)
    open_edges = close_holes(obj.data)
    count = limit_density(obj, spec["role"])
    if open_edges:
        print(f"  {spec['name']} still has {open_edges} open edges")
    fit_mesh(obj.data, spec["target"], spec["target_height"])
    mean, variance = paint(obj.data, spec)
    shade_mesh(obj.data, spec["flat"])
    add_material(obj)
    print(
        f"sculpted {spec['name']}: pre_tris={before} tris={count} "
        f"color_mean=({mean[0]:.2f},{mean[1]:.2f},{mean[2]:.2f}) var={variance:.4f}"
    )
    return obj


def validate_row(row):
    problems = []
    low, high = BUDGETS[row["role"]]
    if not (low <= row["tris"] <= high):
        problems.append(f"tris {row['tris']} outside {low}-{high}")
    horiz = max(row["size"][0], row["size"][2])
    if horiz >= HORIZONTAL_MAX[row["role"]]:
        problems.append(f"horizontal {horiz:.3f} too large")
    if not (-0.02 < row["min"][1] < 0.04):
        problems.append(f"min Y {row['min'][1]:.4f}")
    height = row["size"][1]
    if height <= 0.03:
        problems.append(f"height {height:.3f}")
    if row["role"] == "slab" and height >= 0.4:
        problems.append("slab too tall")
    if row["name"] == "slab_wide" and height >= 0.22:
        problems.append("slab_wide should stay under 0.22 m")
    if row["role"] == "boulder" and height <= 0.35:
        problems.append("boulder too short")
    half = horiz * 0.5
    if abs(row["radius"] - half) / half > 0.15:
        problems.append("radius mismatch")
    if row.get("meshes", 1) != 1:
        problems.append(f"mesh count {row['meshes']}")
    if not row.get("color"):
        problems.append("missing COLOR_0")
    return problems


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("io_scene_gltf2")
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    objects = []
    for spec in ROCKS:
        obj = build_spec(spec)
        export_object(obj, OUT_DIR / f"{spec['name']}.glb")
        objects.append(obj)
        print(f"exported {spec['name']}.glb", flush=True)

    rows = []
    problems = []
    for spec, obj in zip(ROCKS, objects):
        gltf = load_glb(OUT_DIR / f"{spec['name']}.glb")
        mn, _mx, size = world_bounds(gltf)
        tris = glb_tris(gltf)
        horiz = max(size[0], size[2])
        color = False
        for mesh in gltf.get("meshes", []):
            for prim in mesh["primitives"]:
                if "COLOR_0" in prim["attributes"]:
                    color = True
        row = {
            "name": spec["name"],
            "role": spec["role"],
            "tris": tris,
            "size": size,
            "min": mn,
            "radius": horiz * 0.5,
            "meshes": len(gltf.get("meshes", [])),
            "color": color,
            "obj": obj,
        }
        row_problems = validate_row(row)
        if row_problems:
            problems.append((spec["name"], row_problems))
        rows.append(row)

    write_catalog(rows)

    def place_row(subset, y):
        cursor = 0.0
        spots = []
        for row in subset:
            _minx, maxx, _miny, _maxy, _minz, _maxz = measure_mesh(row["obj"].data)
            minx = _minx
            half_x = (maxx - minx) * 0.5
            gap = 0.12 + row["radius"] * 0.22
            cursor += half_x
            spots.append(cursor)
            cursor += half_x + gap
        origin = spots[len(spots) // 2]
        for row, spot in zip(subset, spots):
            row["obj"].location = (spot - origin, y, 0.0)

    # Three rows: pebbles up front, slabs in the middle, boulders behind.
    place_row(rows[:5], 0.0)
    place_row(rows[5:10], 1.65)
    place_row(rows[10:], 3.15)

    preview_ok = False
    try:
        render_lineup([row["obj"] for row in rows])
        preview_ok = PREVIEW_PATH.exists() and PREVIEW_PATH.stat().st_size > 0
    except Exception:
        print("PREVIEW FAILED")
        traceback.print_exc()

    print()
    print(f"{'name':<16} {'tris':>6} {'x':>8} {'y':>8} {'z':>8} {'radius':>8} {'minY':>8}")
    for row in rows:
        sx, sy, sz = row["size"]
        print(
            f"{row['name']:<16} {row['tris']:6d} {sx:8.3f} {sy:8.3f} {sz:8.3f} "
            f"{row['radius']:8.3f} {row['min'][1]:8.4f}"
        )
    print("PREVIEW", "OK" if preview_ok else "FAILED", PREVIEW_PATH)
    if problems:
        print("SPEC PROBLEMS")
        for name, items in problems:
            print(f"  {name}: {', '.join(items)}")
        sys.exit(1)


if __name__ == "__main__":
    os.chdir(ROOT)
    main()
