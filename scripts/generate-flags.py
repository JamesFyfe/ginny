"""Flat Jezero chips and extra pebbles.

Run from the repo root:

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate-flags.py

Starts from factory-empty data. Does not open the user's scene and only writes
flag_*.glb, pebble_chip.glb, pebble_grit.glb, pebble_nub.glb, plus a preview.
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
PREVIEW_PATH = ROOT / "scripts" / "flag-preview.png"

ALLOWED = {
    "flag_a",
    "flag_b",
    "flag_c",
    "flag_d",
    "flag_e",
    "pebble_chip",
    "pebble_grit",
    "pebble_nub",
}

FLAG_BUDGET = (80, 280)
PEBBLE_BUDGET = (60, 200)

# Flag tops stay inside this sRGB box. Rims stay inside the dark box.
TOP_HEX = ("d4a080", "e8c0a0")
RIM_HEX = ("7a5044", "9a6450")


def srgb_hex(value):
    value = value.lstrip("#")
    channels = [int(value[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]

    def linear(channel):
        if channel <= 0.04045:
            return channel / 12.92
        return ((channel + 0.055) / 1.055) ** 2.4

    return tuple(linear(channel) for channel in channels)


def to_srgb(channel):
    if channel <= 0.0031308:
        return 12.92 * channel
    return 1.055 * (channel ** (1.0 / 2.4)) - 0.055


def hex_of(color):
    vals = [int(round(max(0.0, min(1.0, to_srgb(c))) * 255)) for c in color[:3]]
    return "#{:02x}{:02x}{:02x}".format(*vals)


def clamp(value, low=0.0, high=1.0):
    return max(low, min(high, value))


def mix(a, b, t):
    return tuple(a[i] * (1.0 - t) + b[i] * t for i in range(3))


def tri_count_mesh(mesh):
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def tri_count_bm(bm):
    return sum(max(len(face.verts) - 2, 0) for face in bm.faces)


def measure_mesh(mesh):
    xs = [v.co.x for v in mesh.vertices]
    ys = [v.co.y for v in mesh.vertices]
    zs = [v.co.z for v in mesh.vertices]
    return min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)


def solve3(matrix, rhs):
    rows = [list(matrix[i]) + [rhs[i]] for i in range(3)]
    for col in range(3):
        pivot = max(range(col, 3), key=lambda row: abs(rows[row][col]))
        rows[col], rows[pivot] = rows[pivot], rows[col]
        if abs(rows[col][col]) < 1e-12:
            return None
        scale = rows[col][col]
        for col_j in range(col, 4):
            rows[col][col_j] /= scale
        for row in range(3):
            if row == col:
                continue
            factor = rows[row][col]
            for col_j in range(col, 4):
                rows[row][col_j] -= factor * rows[col][col_j]
    return rows[0][3], rows[1][3], rows[2][3]


def fit_plane(points):
    """Least-squares plane z = a x + b y + c. Returns (a, b, c) or a flat fallback."""
    if len(points) < 3:
        z = points[0][2] if points else 0.0
        return 0.0, 0.0, z
    sxx = syy = sxy = sx = sy = sz = sxz = syz = 0.0
    n = float(len(points))
    for x, y, z in points:
        sxx += x * x
        syy += y * y
        sxy += x * y
        sx += x
        sy += y
        sz += z
        sxz += x * z
        syz += y * z
    solved = solve3(
        ((sxx, sxy, sx), (sxy, syy, sy), (sx, sy, n)),
        (sxz, syz, sz),
    )
    if solved is None:
        return 0.0, 0.0, sz / n
    return solved


def plane_z(plane, x, y):
    a, b, c = plane
    return a * x + b * y + c


def cleanup(bm):
    loose = [vert for vert in bm.verts if not vert.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    if bm.verts:
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-6)
    if bm.edges:
        bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=1e-6)
    if bm.faces:
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    zs = [vert.co.z for vert in bm.verts] or [0.0]
    z_cut = min(zs) + 0.55 * (max(zs) - min(zs))
    score = 0.0
    for face in bm.faces:
        if face.calc_center_median().z >= z_cut:
            score += face.normal.z
    if score < 0.0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
        bm.normal_update()
    boundary = [edge for edge in bm.edges if edge.is_boundary]
    if boundary:
        bmesh.ops.holes_fill(bm, edges=boundary, sides=0)
        if bm.faces:
            bmesh.ops.triangulate(bm, faces=list(bm.faces))
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.normal_update()


def subdivide_once(bm):
    if not bm.edges:
        return
    bmesh.ops.subdivide_edges(
        bm,
        edges=list(bm.edges),
        cuts=1,
        smooth=0.0,
        use_grid_fill=True,
    )
    if bm.faces:
        bmesh.ops.triangulate(bm, faces=list(bm.faces))


def bm_to_object(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.validate(clean_customdata=False)
    mesh.update()
    return obj


def edge_report(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    boundary = sum(1 for edge in bm.edges if edge.is_boundary)
    weird = sum(1 for edge in bm.edges if (not edge.is_manifold) and (not edge.is_boundary))
    bm.free()
    return boundary, weird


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
    low = 0.05
    high = 0.98
    for _ in range(14):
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
    if best_mesh is not None and minimum <= best_count <= maximum:
        old = obj.data
        old.name = f"{obj.name}_predecimate"
        best_mesh.name = obj.name
        obj.data = best_mesh
        if old.users == 0:
            bpy.data.meshes.remove(old)
    elif best_mesh is not None:
        bpy.data.meshes.remove(best_mesh)
    return tri_count_mesh(obj.data)


def limit_density(obj, budget):
    low, high = budget
    count = tri_count_mesh(obj.data)
    guard = 0
    while count < low and guard < 2:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        subdivide_once(bm)
        cleanup(bm)
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()
        count = tri_count_mesh(obj.data)
        guard += 1
    if count > high:
        target = high - int((high - low) * 0.22)
        count = decimate_to_range(obj, low, high, target)
    return count


def triangle_radius(theta):
    period = math.tau / 3.0
    half = period * 0.5
    angle = theta % period
    return math.cos(half) / max(0.2, math.cos(angle - half))


def outline_xy(spec):
    rng = random.Random(spec["seed"])
    kind = spec["outline"]
    count = spec["segments"]
    rot = spec.get("rot", 0.0)
    points = []
    for index in range(count):
        theta = (index + 0.5) / count * math.tau + rot
        if kind == "triangle":
            radius = triangle_radius(theta - rot)
            radius *= 1.0 + 0.14 * (max(0.0, math.cos((theta - rot) - 0.15)) ** 4)
            radius *= rng.uniform(0.97, 1.03)
        elif kind == "oval":
            radius = 1.0 + 0.16 * math.cos(2.0 * theta) + 0.035 * math.cos(3.0 * theta + 0.6)
            radius *= rng.uniform(0.985, 1.015)
        elif kind == "chip":
            radius = spec["radii"][index] * rng.uniform(0.985, 1.015)
        else:
            radius = spec["radii"][index] * rng.uniform(0.985, 1.015)
        radius = max(0.22, radius)
        points.append((math.cos(theta) * radius, math.sin(theta) * radius))
    stretch = spec.get("stretch", (1.0, 1.0))
    points = [(x * stretch[0], y * stretch[1]) for x, y in points]
    taper = spec.get("taper")
    if taper:
        amount, sign = taper
        xs = [point[0] for point in points]
        x0, x1 = min(xs), max(xs)
        span = max(x1 - x0, 1e-6)
        tapered = []
        for x, y in points:
            along = (x - x0) / span
            if sign < 0:
                along = 1.0 - along
            tapered.append((x, y * (1.0 - amount * along)))
        points = tapered
    return points


def build_flake(spec):
    points = outline_xy(spec)
    count = len(points)
    tilt = spec.get("tilt", (0.0, 0.0))
    cx = sum(point[0] for point in points) / count
    cy = sum(point[1] for point in points) / count
    top_z = [1.0 + tilt[0] * x + tilt[1] * y for x, y in points]
    center_z = 1.0 + tilt[0] * cx + tilt[1] * cy
    if min(min(top_z), center_z) <= 0.05:
        raise RuntimeError(f"{spec['name']} tilt cut through the bottom")

    bm = bmesh.new()
    bottom_center = bm.verts.new((cx, cy, 0.0))
    top_center = bm.verts.new((cx, cy, center_z))
    flare = spec.get("flare", 1.03)
    bottom_ring = []
    top_ring = []
    for (x, y), z in zip(points, top_z):
        bottom_ring.append(bm.verts.new((cx + (x - cx) * flare, cy + (y - cy) * flare, 0.0)))
        top_ring.append(bm.verts.new((x, y, z)))
    for index in range(count):
        nxt = (index + 1) % count
        bm.faces.new((top_center, top_ring[index], top_ring[nxt]))
        bm.faces.new((bottom_center, bottom_ring[nxt], bottom_ring[index]))
        bm.faces.new((bottom_ring[index], bottom_ring[nxt], top_ring[nxt]))
        bm.faces.new((bottom_ring[index], top_ring[nxt], top_ring[index]))
    subdivide_once(bm)
    cleanup(bm)
    return bm


def displace(bm, amp, freq, seed):
    bm.normal_update()
    offset = Vector((seed * 0.17, seed * 0.09, 0.4))
    for vert in bm.verts:
        sample = (vert.co + offset) * freq
        vert.co += vert.normal * noise.noise(sample, noise_basis="PERLIN_ORIGINAL") * amp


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


def build_grain(spec):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=spec["sub"], radius=1.0)
    displace(bm, spec["amp"], spec["freq"], spec["seed"])
    lobe = spec.get("lobe")
    if lobe:
        direction = Vector(lobe).normalized()
        for vert in bm.verts:
            facing = max(0.0, vert.co.normalized().dot(direction))
            vert.co += direction * (facing ** 1.6) * spec.get("lobe_amount", 0.12)
    smooth(bm, spec["smooth"], spec["smooth_factor"])
    cleanup(bm)
    return bm


def flatten_base(mesh, fraction):
    zs = [vert.co.z for vert in mesh.vertices]
    z0 = min(zs)
    height = max(max(zs) - z0, 1e-8)
    cut = z0 + height * fraction
    for vert in mesh.vertices:
        if vert.co.z < cut:
            vert.co.z = cut
    mesh.update()


def fit_mesh(mesh, spec):
    minx, maxx, miny, maxy, minz, maxz = measure_mesh(mesh)
    dx = max(maxx - minx, 1e-8)
    dy = max(maxy - miny, 1e-8)
    dz = max(maxz - minz, 1e-8)
    fit = spec["fit"]
    if fit["mode"] == "across":
        scale_xy = fit["across"] / max(dx, dy)
        sx = sy = scale_xy
    else:
        sx = fit["x"] / dx
        sy = fit["y"] / dy
    sz = fit["height"] / dz
    cx = (minx + maxx) * 0.5
    cy = (miny + maxy) * 0.5
    for vert in mesh.vertices:
        vert.co.x = (vert.co.x - cx) * sx
        vert.co.y = (vert.co.y - cy) * sy
        vert.co.z = (vert.co.z - minz) * sz
    mesh.update()


def seat(mesh):
    minx, maxx, miny, maxy, minz, _maxz = measure_mesh(mesh)
    cx = (minx + maxx) * 0.5
    cy = (miny + maxy) * 0.5
    for vert in mesh.vertices:
        vert.co.x -= cx
        vert.co.y -= cy
        vert.co.z -= minz
        if vert.co.z < 0.0:
            vert.co.z = 0.0
    mesh.update()


def top_indices(mesh, normal_min=0.58):
    mesh.update()
    chosen = set()
    for poly in mesh.polygons:
        if poly.normal.z > normal_min:
            chosen.update(poly.vertices)
    return chosen


def warp_top(mesh, indices, amp, freq, seed):
    for index in indices:
        vert = mesh.vertices[index]
        sample = Vector((vert.co.x * freq, vert.co.y * freq, seed))
        delta = noise.noise(sample, noise_basis="PERLIN_ORIGINAL") * amp
        delta = max(-amp, min(amp, delta))
        vert.co.z += delta
    mesh.update()


def dome_top(mesh, indices, amount):
    """Gentle crown. amount is the centre rise in metres; the rim stays put."""
    if amount <= 0.0 or not indices:
        return
    coords = [mesh.vertices[index].co for index in indices]
    cx = sum(co.x for co in coords) / len(coords)
    cy = sum(co.y for co in coords) / len(coords)
    reach = max(math.hypot(co.x - cx, co.y - cy) for co in coords)
    reach = max(reach, 1e-6)
    for index in indices:
        vert = mesh.vertices[index]
        radial = min(1.0, math.hypot(vert.co.x - cx, vert.co.y - cy) / reach)
        weight = max(0.0, math.cos(radial * math.pi * 0.5))
        vert.co.z += amount * (weight ** 1.2)
    mesh.update()


def bevel_rim(mesh, indices, drop):
    if drop <= 0.0 or not indices:
        return
    radii = []
    for index in indices:
        vert = mesh.vertices[index]
        radii.append(math.hypot(vert.co.x, vert.co.y))
    reach = max(radii) if radii else 1.0
    if reach < 1e-6:
        return
    for index in indices:
        vert = mesh.vertices[index]
        weight = math.hypot(vert.co.x, vert.co.y) / reach
        if weight > 0.8:
            vert.co.z -= drop * ((weight - 0.8) / 0.2) ** 1.2
    mesh.update()


def carve_crack(mesh, indices, depth, width, outer):
    if not indices:
        return
    rim = []
    reach = 0.0
    for index in indices:
        vert = mesh.vertices[index]
        radius = math.hypot(vert.co.x, vert.co.y)
        reach = max(reach, radius)
        rim.append((radius, index))
    if reach < 1e-6:
        return
    outer_ids = [index for radius, index in rim if radius > reach * 0.72]
    if not outer_ids:
        return
    notch = min(outer_ids, key=lambda index: math.hypot(mesh.vertices[index].co.x, mesh.vertices[index].co.y))
    notch_co = mesh.vertices[notch].co
    direction = Vector((notch_co.x, notch_co.y))
    if direction.length < 1e-6:
        return
    direction.normalize()
    for index in indices:
        vert = mesh.vertices[index]
        rel = Vector((vert.co.x, vert.co.y))
        radius = rel.length
        if radius < reach * outer:
            continue
        perp = abs(rel.x * direction.y - rel.y * direction.x)
        if perp >= width:
            continue
        falloff = (1.0 - perp / width) ** 1.35
        along = clamp((radius - reach * outer) / max(reach * (1.0 - outer), 1e-6))
        vert.co.z -= depth * falloff * (0.45 + 0.55 * along)
    mesh.update()


def enforce_plane(mesh, indices, max_dev):
    points = [(mesh.vertices[index].co.x, mesh.vertices[index].co.y, mesh.vertices[index].co.z) for index in indices]
    plane = fit_plane(points)
    clamped = 0
    for index in indices:
        vert = mesh.vertices[index]
        expected = plane_z(plane, vert.co.x, vert.co.y)
        delta = vert.co.z - expected
        if abs(delta) > max_dev:
            vert.co.z = expected + max_dev * (1.0 if delta > 0.0 else -1.0)
            clamped += 1
    mesh.update()
    return clamped


def clamp_height(mesh, low, high):
    _minx, _maxx, _miny, _maxy, minz, maxz = measure_mesh(mesh)
    height = maxz - minz
    if height < 1e-8 or low <= height <= high:
        return height
    target = min(max(height, low), high)
    scale = target / height
    for vert in mesh.vertices:
        vert.co.z = minz + (vert.co.z - minz) * scale
    mesh.update()
    return target


def adjacency(mesh):
    neighbors = [[] for _ in mesh.vertices]
    for edge in mesh.edges:
        a, b = edge.vertices
        neighbors[a].append(b)
        neighbors[b].append(a)
    return neighbors


def paint(mesh, spec):
    mesh.update()
    while len(mesh.color_attributes):
        mesh.color_attributes.remove(mesh.color_attributes[0])
    layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    mesh.color_attributes.active_color_index = 0
    mesh.color_attributes.render_color_index = 0
    neighbors = adjacency(mesh)
    seed = spec["seed"]
    freq = spec["color_freq"]
    if spec.get("mixed"):
        palette = [srgb_hex(value) for value in spec["palette"]]
        light = palette[-1]
        dark = palette[0]
    else:
        top_lo = srgb_hex(spec["top"][0])
        top_hi = srgb_hex(spec["top"][1])
        rim_lo = srgb_hex(spec["rim"][0])
        rim_hi = srgb_hex(spec["rim"][1])
        light = top_hi
        dark = rim_lo
    samples = []
    for poly in mesh.polygons:
        up = poly.normal.z
        for loop_index in poly.loop_indices:
            vi = mesh.loops[loop_index].vertex_index
            vert = mesh.vertices[vi]
            n1 = noise.noise(
                vert.co * freq + Vector((seed * 0.13, 0.4, 0.2)),
                noise_basis="PERLIN_ORIGINAL",
            )
            n2 = noise.noise(
                vert.co * freq * 2.7 + Vector((0.2, seed * 0.07, 1.3)),
                noise_basis="PERLIN_ORIGINAL",
            )
            tone = clamp(0.62 * (n1 * 0.5 + 0.5) + 0.38 * (n2 * 0.5 + 0.5))
            if spec.get("mixed"):
                stops = len(palette) - 1
                scaled = tone * stops
                left = int(scaled)
                if left >= stops:
                    color = palette[-1]
                else:
                    color = mix(palette[left], palette[left + 1], scaled - left)
                if up > 0.0:
                    color = mix(color, light, clamp(up) ** 0.65 * 0.72)
                else:
                    color = mix(color, dark, clamp(-up) * 0.55)
            else:
                if up > 0.8:
                    color = mix(top_lo, top_hi, tone)
                elif up < 0.32:
                    color = mix(rim_lo, rim_hi, tone)
                else:
                    band = clamp((up - 0.32) / 0.48)
                    color = mix(mix(rim_lo, rim_hi, tone), mix(top_lo, top_hi, tone), band)
                if up < -0.4:
                    color = mix(color, rim_lo, 0.6)
            linked = neighbors[vi]
            if linked and up > -0.2:
                average = sum(mesh.vertices[j].co.z for j in linked) / len(linked)
                pit = average - vert.co.z
                if pit > 0.0008:
                    color = mix(color, dark, clamp((pit - 0.0008) / 0.0035) * 0.9)
            layer.data[loop_index].color = (color[0], color[1], color[2], 1.0)
            samples.append((color, up))
    return samples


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
    if obj.data.materials:
        obj.data.materials.clear()
    obj.data.materials.append(mat)


def shade_mesh(mesh, flat):
    if flat:
        mesh.shade_flat()
    else:
        mesh.shade_smooth()
    mesh.update()


def enum_identifiers(rna_prop):
    return [item.identifier for item in rna_prop.enum_items]


def export_object(obj, path):
    for other in bpy.context.view_layer.objects:
        other.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.location = (0.0, 0.0, 0.0)
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()
    kwargs = dict(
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
    try:
        bpy.ops.export_scene.gltf(**kwargs)
    except Exception as exc:
        print("glTF export failed:", exc)
        rna = bpy.ops.export_scene.gltf.get_rna_type()
        for prop in rna.properties:
            if getattr(prop, "type", None) == "ENUM":
                print(f"ENUM {prop.identifier}: {enum_identifiers(prop)}")
        raise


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
                raise RuntimeError("node uses a matrix transform")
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
            acc = gltf["accessors"][prim["attributes"]["POSITION"]]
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


def flatness(mesh):
    mesh.update()
    indices = list(top_indices(mesh, 0.5))
    if len(indices) < 4:
        return {"warp": 0.0, "crown": 0.0, "slope": 0.0, "top_verts": len(indices)}
    points = [(mesh.vertices[index].co.x, mesh.vertices[index].co.y, mesh.vertices[index].co.z) for index in indices]
    plane = fit_plane(points)
    warp = 0.0
    for x, y, z in points:
        warp = max(warp, abs(z - plane_z(plane, x, y)))
    radii = [math.hypot(mesh.vertices[index].co.x, mesh.vertices[index].co.y) for index in indices]
    reach = max(radii) if radii else 1.0
    rim = [mesh.vertices[index].co for index, radius in zip(indices, radii) if radius > reach * 0.72]
    inner = [mesh.vertices[index].co for index, radius in zip(indices, radii) if radius < reach * 0.45]
    crown = 0.0
    if len(rim) >= 3 and inner:
        rim_plane = fit_plane([(co.x, co.y, co.z) for co in rim])
        crown = sum(co.z - plane_z(rim_plane, co.x, co.y) for co in inner) / len(inner)
    slope = 0.0
    for poly in mesh.polygons:
        if poly.normal.z < 0.45:
            continue
        center = poly.center
        if math.hypot(center.x, center.y) > reach * 0.72:
            continue
        slope = max(slope, math.degrees(math.acos(clamp(poly.normal.z))))
    return {"warp": warp, "crown": crown, "slope": slope, "top_verts": len(indices)}


def color_means(mesh):
    mesh.update()
    layer = mesh.color_attributes[0]
    buckets = {"top": [], "rim": []}
    for poly in mesh.polygons:
        key = "top" if poly.normal.z > 0.8 else "rim" if abs(poly.normal.z) < 0.35 else None
        if key is None:
            continue
        for loop_index in poly.loop_indices:
            buckets[key].append(layer.data[loop_index].color[:3])
    means = {}
    for key, cols in buckets.items():
        if not cols:
            means[key] = None
            continue
        mean = (
            sum(c[0] for c in cols) / len(cols),
            sum(c[1] for c in cols) / len(cols),
            sum(c[2] for c in cols) / len(cols),
        )
        means[key] = mean
    return means


def look_at(obj, target):
    direction = target - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_lineup(flags, pebbles):
    scene = bpy.context.scene
    engines = enum_identifiers(bpy.types.RenderSettings.bl_rna.properties["engine"])
    print("render engines:", engines)
    chosen = None
    for name in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        if name in engines:
            chosen = name
            break
    if chosen is None:
        raise RuntimeError(f"no supported render engine in {engines}")
    scene.render.engine = chosen
    print("preview engine", chosen)
    if chosen == "CYCLES":
        scene.cycles.samples = 24
        scene.cycles.use_denoising = False
        if hasattr(scene.cycles, "device"):
            scene.cycles.device = "CPU"
    elif hasattr(scene, "eevee"):
        for attr, value in (("taa_render_samples", 32), ("use_shadows", True)):
            if hasattr(scene.eevee, attr):
                setattr(scene.eevee, attr, value)

    objects = flags + pebbles

    def span_x(obj):
        xs = [vert.co.x for vert in obj.data.vertices]
        return max(xs) - min(xs)

    def place(row, y):
        gap = 0.1
        widths = [span_x(obj) for obj in row]
        total = sum(widths) + gap * (len(row) - 1)
        cursor = -total * 0.5
        for obj, width in zip(row, widths):
            obj.location = (cursor + width * 0.5, y, 0.0)
            cursor += width + gap

    place(flags, 0.42)
    place(pebbles, -0.38)
    bpy.context.view_layer.update()

    xs = [obj.location.x for obj in objects]
    center = Vector((sum(xs) / len(xs), 0.02, 0.04))
    ground_bm = bmesh.new()
    half_x = (max(xs) - min(xs)) * 0.5 + 0.8
    half_y = 1.6
    coords = [
        (center.x - half_x, -half_y, -0.003),
        (center.x + half_x, -half_y, -0.003),
        (center.x + half_x, half_y, -0.003),
        (center.x - half_x, half_y, -0.003),
    ]
    verts = [ground_bm.verts.new(co) for co in coords]
    ground_bm.faces.new(verts)
    ground = bm_to_object("preview_ground", ground_bm)
    ground_mat = bpy.data.materials.new("preview_ground")
    ground_mat.use_nodes = True
    ground_bsdf = next(node for node in ground_mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    ground_bsdf.inputs["Base Color"].default_value = (*srgb_hex("c48458"), 1.0)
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
    background.inputs[0].default_value = (*srgb_hex("e0b090"), 1.0)
    background.inputs[1].default_value = 0.55

    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = 4.5
    sun_data.color = (1.0, 0.78, 0.58)
    if hasattr(sun_data, "angle"):
        sun_data.angle = math.radians(2.5)
    sun = bpy.data.objects.new("sun", sun_data)
    scene.collection.objects.link(sun)

    try:
        scene.view_settings.view_transform = "Standard"
    except TypeError:
        pass

    from bpy_extras.object_utils import world_to_camera_view

    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 40
    cam_data.clip_start = 0.01
    cam_data.clip_end = 200.0
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    corners = []
    for obj in objects:
        for corner in obj.bound_box:
            corners.append(obj.matrix_world @ Vector(corner))
    back = 1.4
    for _ in range(22):
        cam.location = Vector((center.x + back * 0.28, center.y - back, center.z + back * 0.78))
        look_at(cam, center + Vector((0.0, 0.0, 0.02)))
        bpy.context.view_layer.update()
        projected = [world_to_camera_view(scene, cam, corner) for corner in corners]
        px = [p.x for p in projected]
        py = [p.y for p in projected]
        pz = [p.z for p in projected]
        if min(pz) > 0.02 and min(px) > 0.03 and max(px) < 0.97 and min(py) > 0.04 and max(py) < 0.96:
            break
        back *= 1.14
    sun.location = cam.location + Vector((-1.4, 0.4, 1.6))
    look_at(sun, center)
    print(f"preview camera {tuple(round(c, 2) for c in cam.location)}")

    scene.render.resolution_x = 2000
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(PREVIEW_PATH)
    bpy.ops.render.render(write_still=True)


SPECS = [
    {
        "name": "flag_a",
        "kind": "flake",
        "seed": 11,
        "segments": 12,
        "outline": "chip",
        "radii": [1.08, 0.82, 0.98, 1.18, 0.78, 0.92, 1.12, 0.84, 0.74, 1.00, 1.22, 0.88],
        "rot": 0.18,
        "tilt": (0.20, -0.07),
        "flare": 1.035,
        "fit": {"mode": "across", "across": 0.42, "height": 0.056},
        "height_range": (0.045, 0.085),
        "crown": 0.011,
        "warp": 0.0022,
        "warp_freq": 5.5,
        "plane_limit": 0.012,
        "bevel": 0.0,
        "flat_shade": True,
        "budget": FLAG_BUDGET,
        "top": ("e4b090", "ecc0a4"),
        "rim": ("804838", "8c5848"),
        "color_freq": 8.5,
        "flat_top": True,
    },
    {
        "name": "flag_b",
        "kind": "flake",
        "seed": 19,
        "segments": 12,
        "outline": "triangle",
        "rot": 0.62,
        "tilt": (0.04, 0.22),
        "flare": 1.03,
        "fit": {"mode": "across", "across": 0.34, "height": 0.050},
        "height_range": (0.04, 0.08),
        "crown": 0.009,
        "warp": 0.0018,
        "warp_freq": 6.5,
        "plane_limit": 0.011,
        "bevel": 0.0,
        "flat_shade": True,
        "budget": FLAG_BUDGET,
        "top": ("d4a080", "e4b090"),
        "rim": ("865040", "9a5c48"),
        "color_freq": 15.0,
        "flat_top": True,
    },
    {
        "name": "flag_c",
        "kind": "flake",
        "seed": 29,
        "segments": 14,
        "outline": "chip",
        "radii": [1.04, 1.16, 0.86, 0.64, 0.46, 0.42, 0.58, 0.82, 1.12, 1.24, 0.94, 0.70, 0.52, 0.76],
        "rot": 0.05,
        "stretch": (1.62, 0.78),
        "taper": (0.22, 1),
        "tilt": (0.14, 0.03),
        "flare": 1.028,
        "fit": {"mode": "box", "x": 0.50, "y": 0.28, "height": 0.062},
        "height_range": (0.05, 0.09),
        "crown": 0.011,
        "warp": 0.0024,
        "warp_freq": 4.8,
        "plane_limit": 0.012,
        "bevel": 0.0,
        "flat_shade": True,
        "budget": FLAG_BUDGET,
        "top": ("d8a484", "e8c0a4"),
        "rim": ("804838", "965848"),
        "color_freq": 6.5,
        "flat_top": True,
    },
    {
        "name": "flag_d",
        "kind": "flake",
        "seed": 37,
        "segments": 16,
        "outline": "oval",
        "rot": -0.45,
        "tilt": (0.05, 0.04),
        "flare": 1.02,
        "fit": {"mode": "across", "across": 0.38, "height": 0.049},
        "height_range": (0.04, 0.075),
        "crown": 0.007,
        "warp": 0.0016,
        "warp_freq": 5.0,
        "plane_limit": 0.011,
        "bevel": 0.0026,
        "flat_shade": False,
        "budget": FLAG_BUDGET,
        "top": ("e4b498", "ecc0a4"),
        "rim": ("8c5444", "9a5c48"),
        "color_freq": 10.0,
        "flat_top": True,
    },
    {
        "name": "flag_e",
        "kind": "flake",
        "seed": 47,
        "segments": 14,
        "outline": "chip",
        "radii": [1.06, 0.92, 1.00, 1.12, 0.98, 0.70, 0.42, 0.64, 0.90, 1.08, 0.96, 1.14, 0.88, 1.02],
        "rot": 0.28,
        "tilt": (-0.08, 0.12),
        "flare": 1.032,
        "fit": {"mode": "across", "across": 0.55, "height": 0.066},
        "height_range": (0.055, 0.095),
        "crown": 0.013,
        "warp": 0.0022,
        "warp_freq": 4.2,
        "plane_limit": 0.012,
        "bevel": 0.0,
        "crack": {"depth": 0.004, "width": 0.02, "outer": 0.52},
        "flat_shade": True,
        "budget": FLAG_BUDGET,
        "top": ("d4a080", "e0b090"),
        "rim": ("804838", "865044"),
        "color_freq": 7.5,
        "flat_top": True,
    },
    {
        "name": "pebble_chip",
        "kind": "flake",
        "seed": 59,
        "segments": 8,
        "outline": "chip",
        "radii": [1.34, 0.76, 0.62, 0.94, 0.56, 0.78, 1.08, 0.68],
        "rot": 0.95,
        "tilt": (0.10, -0.05),
        "flare": 1.05,
        "fit": {"mode": "across", "across": 0.11, "height": 0.036},
        "height_range": (0.02, 0.049),
        "warp": 0.0022,
        "warp_freq": 40.0,
        "bevel": 0.0,
        "flat_shade": True,
        "budget": PEBBLE_BUDGET,
        "top": ("c88868", "d4a088"),
        "rim": ("6e463c", "804838"),
        "color_freq": 26.0,
        "flat_top": True,
    },
    {
        "name": "pebble_grit",
        "kind": "grain",
        "seed": 67,
        "sub": 3,
        "amp": 0.09,
        "freq": 1.35,
        "smooth": 4,
        "smooth_factor": 0.42,
        "flatten": 0.28,
        "fit": {"mode": "box", "x": 0.070, "y": 0.060, "height": 0.040},
        "height_range": (0.025, 0.055),
        "flat_shade": False,
        "budget": PEBBLE_BUDGET,
        "decimate_target": 120,
        "mixed": True,
        "palette": ("7c4838", "9a5c48", "c48468", "d4a088"),
        "color_freq": 38.0,
        "flat_top": False,
    },
    {
        "name": "pebble_nub",
        "kind": "grain",
        "seed": 73,
        "sub": 3,
        "amp": 0.115,
        "freq": 1.15,
        "lobe": (0.35, 0.15, 0.85),
        "lobe_amount": 0.16,
        "smooth": 1,
        "smooth_factor": 0.22,
        "flatten": 0.16,
        "fit": {"mode": "box", "x": 0.130, "y": 0.108, "height": 0.058},
        "height_range": (0.04, 0.069),
        "flat_shade": False,
        "budget": PEBBLE_BUDGET,
        "decimate_target": 168,
        "mixed": True,
        "palette": ("6e463c", "9a5c48", "c88870", "e4b498"),
        "color_freq": 18.0,
        "flat_top": False,
    },
]


def build_object(spec):
    if spec["name"] not in ALLOWED:
        raise RuntimeError(f"refusing to build {spec['name']}")
    if spec["kind"] == "flake":
        bm = build_flake(spec)
    else:
        bm = build_grain(spec)
    obj = bm_to_object(spec["name"], bm)
    count = limit_density(obj, spec["budget"])
    if spec["kind"] == "grain":
        flatten_base(obj.data, spec["flatten"])
        target = spec["decimate_target"]
        count = decimate_to_range(obj, spec["budget"][0], spec["budget"][1], target)
        flatten_base(obj.data, spec["flatten"] * 0.85)
    fit_mesh(obj.data, spec)
    clamped = 0
    if spec["kind"] == "flake":
        indices = top_indices(obj.data)
        dome_top(obj.data, indices, spec.get("crown", 0.0))
        warp_top(obj.data, indices, spec["warp"], spec["warp_freq"], spec["seed"])
        bevel_rim(obj.data, indices, spec.get("bevel", 0.0))
        crack = spec.get("crack")
        if crack:
            carve_crack(obj.data, indices, crack["depth"], crack["width"], crack["outer"])
        clamped = enforce_plane(obj.data, indices, spec.get("plane_limit", 0.0054))
        clamp_height(obj.data, *spec["height_range"])
    seat(obj.data)
    boundary, weird = edge_report(obj.data)
    if boundary:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        cleanup(bm)
        bm.to_mesh(obj.data)
        bm.free()
        seat(obj.data)
        boundary, weird = edge_report(obj.data)
    count = tri_count_mesh(obj.data)
    paint(obj.data, spec)
    shade_mesh(obj.data, spec["flat_shade"])
    add_material(obj)
    means = color_means(obj.data)
    top_hex = hex_of(means["top"]) if means.get("top") else "-"
    rim_hex = hex_of(means["rim"]) if means.get("rim") else "-"
    print(
        f"built {spec['name']}: tris={count} boundary={boundary} nonmanifold={weird} "
        f"clamped={clamped} top={top_hex} rim={rim_hex}",
        flush=True,
    )
    return obj, {"boundary": boundary, "weird": weird, "top_hex": top_hex, "rim_hex": rim_hex}


def gltf_problems(gltf, spec):
    problems = []
    if len(gltf.get("meshes", [])) != 1:
        problems.append(f"meshes {len(gltf.get('meshes', []))}")
    mesh_nodes = [node for node in gltf.get("nodes", []) if "mesh" in node]
    if len(mesh_nodes) != 1:
        problems.append(f"mesh nodes {len(mesh_nodes)}")
    for node in mesh_nodes:
        for key in ("matrix", "translation", "rotation", "scale"):
            if key in node:
                problems.append(f"node has {key}")
    color = False
    for mesh in gltf.get("meshes", []):
        if len(mesh.get("primitives", [])) != 1:
            problems.append(f"primitives {len(mesh.get('primitives', []))}")
        for prim in mesh.get("primitives", []):
            if "COLOR_0" in prim.get("attributes", {}):
                color = True
    if not color:
        problems.append("missing COLOR_0")
    materials = gltf.get("materials") or []
    if len(materials) != 1:
        problems.append(f"materials {len(materials)}")
    for mat in materials:
        pbr = mat.get("pbrMetallicRoughness") or {}
        rough = pbr.get("roughnessFactor", 1.0)
        metal = pbr.get("metallicFactor", 1.0)
        if abs(rough - 0.92) > 0.02:
            problems.append(f"roughness {rough}")
        if metal > 0.001:
            problems.append(f"metallic {metal}")
        base = pbr.get("baseColorFactor")
        if base is not None and any(channel < 0.99 for channel in base[:3]):
            problems.append(f"baseColor {base}")
    return problems


def size_problems(name, size, mn):
    problems = []
    width, height, depth = size
    across = max(width, depth)
    minor = min(width, depth)
    if mn[1] < -0.02 or mn[1] > 0.01:
        problems.append(f"min Y {mn[1]:.4f}")
    expected = {
        "flag_a": (0.39, 0.46, None, None, 0.045, 0.085),
        "flag_b": (0.31, 0.37, None, None, 0.04, 0.08),
        "flag_c": (0.46, 0.54, 0.25, 0.32, 0.05, 0.09),
        "flag_d": (0.35, 0.42, None, None, 0.04, 0.075),
        "flag_e": (0.51, 0.59, None, None, 0.055, 0.095),
        "pebble_chip": (0.10, 0.125, None, None, 0.02, 0.049),
        "pebble_grit": (0.06, 0.085, None, None, 0.025, 0.055),
        "pebble_nub": (0.115, 0.15, None, None, 0.04, 0.069),
    }[name]
    lo, hi, minor_lo, minor_hi, h_lo, h_hi = expected
    if not (lo <= across <= hi):
        problems.append(f"across {across:.3f} outside {lo}-{hi}")
    if minor_lo is not None and not (minor_lo <= minor <= minor_hi):
        problems.append(f"minor {minor:.3f} outside {minor_lo}-{minor_hi}")
    if name == "flag_c" and not (width >= depth):
        problems.append("flag_c long axis should be X")
    if not (h_lo <= height <= h_hi):
        problems.append(f"height {height:.3f} outside {h_lo}-{h_hi}")
    return problems


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("io_scene_gltf2")
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    print(
        f"units {scene.unit_settings.system} scale_length {scene.unit_settings.scale_length}",
        flush=True,
    )
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    objects = []
    reports = []
    for spec in SPECS:
        obj, report = build_object(spec)
        path = OUT_DIR / f"{spec['name']}.glb"
        export_object(obj, path)
        objects.append(obj)
        reports.append(report)
        print(f"exported {path.name}", flush=True)

    rows = []
    problems = []
    domed = []
    for spec, obj, report in zip(SPECS, objects, reports):
        gltf = load_glb(OUT_DIR / f"{spec['name']}.glb")
        mn, _mx, size = world_bounds(gltf)
        tris = glb_tris(gltf)
        metrics = flatness(obj.data)
        low, high = spec["budget"]
        row_problems = []
        if not (low <= tris <= high):
            row_problems.append(f"tris {tris} outside {low}-{high}")
        if report["boundary"] or report["weird"]:
            row_problems.append(f"open {report['boundary']} nonmanifold {report['weird']}")
        row_problems.extend(gltf_problems(gltf, spec))
        row_problems.extend(size_problems(spec["name"], size, mn))
        if spec["name"].startswith("flag"):
            if metrics["warp"] > 0.014:
                row_problems.append(f"warp {metrics['warp'] * 1000:.2f} mm")
            if metrics["crown"] > 0.012:
                domed.append(spec["name"])
                row_problems.append(
                    f"domed crown {metrics['crown'] * 1000:.2f} mm warp {metrics['warp'] * 1000:.2f} mm"
                )
        elif spec["flat_top"] and metrics["warp"] > 0.006:
            row_problems.append(f"warp {metrics['warp'] * 1000:.2f} mm")
        radius = 0.5 * max(size[0], size[2])
        row = {
            "name": spec["name"],
            "tris": tris,
            "size": size,
            "min": mn,
            "radius": radius,
            "metrics": metrics,
            "report": report,
        }
        rows.append(row)
        if row_problems:
            problems.append((spec["name"], row_problems))

    flags = [obj for spec, obj in zip(SPECS, objects) if spec["name"].startswith("flag")]
    pebbles = [obj for spec, obj in zip(SPECS, objects) if spec["name"].startswith("pebble")]
    preview_ok = False
    try:
        render_lineup(flags, pebbles)
        preview_ok = PREVIEW_PATH.exists() and PREVIEW_PATH.stat().st_size > 0
    except Exception:
        print("PREVIEW FAILED")
        traceback.print_exc()

    print()
    print("sizes are glTF metres, Y up. radius = half of max(x, z)")
    print(f"{'name':<14} {'tris':>6} {'x':>8} {'y':>8} {'z':>8} {'radius':>8} {'minY':>9}")
    for row in rows:
        sx, sy, sz = row["size"]
        print(
            f"{row['name']:<14} {row['tris']:6d} {sx:8.3f} {sy:8.3f} {sz:8.3f} "
            f"{row['radius']:8.3f} {row['min'][1]:9.4f}"
        )
    print()
    print(f"{'name':<14} {'warp_mm':>8} {'crown_mm':>9} {'slope':>8} {'top':>9} {'rim':>9}")
    for row in rows:
        metrics = row["metrics"]
        report = row["report"]
        print(
            f"{row['name']:<14} {metrics['warp'] * 1000:8.2f} {metrics['crown'] * 1000:9.2f} "
            f"{metrics['slope']:8.2f} {report['top_hex']:>9} {report['rim_hex']:>9}"
        )
    print("TOO DOMED:", ", ".join(domed) if domed else "none")
    print("PREVIEW", "OK" if preview_ok else "FAILED", PREVIEW_PATH)
    if problems:
        print("SPEC PROBLEMS")
        for name, items in problems:
            print(f"  {name}: {', '.join(items)}")
        sys.exit(1)


if __name__ == "__main__":
    os.chdir(ROOT)
    main()
