"""Generate low-crowned Jezero paver GLBs.

Run from anywhere:

  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate-pavers.py

The user's open scene is never touched. Blender starts from an empty factory file.
"""

import json
import math
import os
import struct
import sys
import traceback
from pathlib import Path

import addon_utils
import bmesh
import bpy
from mathutils import Vector, noise
from mathutils.geometry import delaunay_2d_cdt


ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "models" / "rocks"
PREVIEW_PATH = ROOT / "scripts" / "paver-preview.png"

TRI_MIN = 120
TRI_MAX = 400
WARP_LIMIT = 0.024


def srgb_hex(value):
    value = value.lstrip("#")
    channels = [int(value[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]

    def linear(channel):
        if channel <= 0.04045:
            return channel / 12.92
        return ((channel + 0.055) / 1.055) ** 2.4

    return tuple(linear(channel) for channel in channels)


TOP_A = srgb_hex("d4a080")
TOP_B = srgb_hex("e0b090")
TOP_C = srgb_hex("e8c0a0")
RIM_A = srgb_hex("9a6450")
RIM_B = srgb_hex("7a5044")
WARM = srgb_hex("d48458")
GREY = srgb_hex("c4a090")
GROUND = srgb_hex("d49464")
SKY = srgb_hex("e0b090")
TOPS = (TOP_A, TOP_B, TOP_C)
RIMS = (RIM_A, RIM_B)


def clamp(value, low=0.0, high=1.0):
    return max(low, min(high, value))


def mix(a, b, t):
    return tuple(a[i] * (1.0 - t) + b[i] * t for i in range(3))


def tint(color, warmth, amount=1.0):
    if warmth >= 0.0:
        return mix(color, WARM, min(0.24, warmth * 0.22) * amount)
    return mix(color, GREY, min(0.3, -warmth * 0.24) * amount)


def n3(x, y, z):
    return noise.noise(Vector((x, y, z)), noise_basis="PERLIN_ORIGINAL")


def signed_area(pts):
    area = 0.0
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]
        area += p.x * q.y - q.x * p.y
    return area * 0.5


def ensure_ccw(pts):
    if signed_area(pts) < 0.0:
        return list(reversed(pts))
    return list(pts)


def rotate_pts(pts, angle):
    c = math.cos(angle)
    s = math.sin(angle)
    return [Vector((p.x * c - p.y * s, p.x * s + p.y * c)) for p in pts]


def clean_outline(pts, min_dist=0.01):
    cleaned = []
    for point in pts:
        if not cleaned or (point - cleaned[-1]).length > min_dist:
            cleaned.append(point)
    if len(cleaned) > 2 and (cleaned[0] - cleaned[-1]).length <= min_dist:
        cleaned.pop()
    return cleaned


def point_in_poly(point, poly):
    inside = False
    j = len(poly) - 1
    for i, pi in enumerate(poly):
        pj = poly[j]
        if ((pi.y > point.y) != (pj.y > point.y)) and (
            point.x < (pj.x - pi.x) * (point.y - pi.y) / ((pj.y - pi.y) + 1e-15) + pi.x
        ):
            inside = not inside
        j = i
    return inside


def dist_point_seg(point, a, b):
    ab = b - a
    length_sq = ab.length_squared
    if length_sq < 1e-12:
        return (point - a).length
    t = clamp((point - a).dot(ab) / length_sq)
    closest = a + ab * t
    return (point - closest).length


def dist_to_edges(point, poly):
    best = 1e9
    for i, a in enumerate(poly):
        b = poly[(i + 1) % len(poly)]
        best = min(best, dist_point_seg(point, a, b))
    return best


def chip_corners(pts, which, amounts):
    pts = list(pts)
    for index, amount in sorted(zip(which, amounts), key=lambda item: -item[0]):
        count = len(pts)
        prev = pts[(index - 1) % count]
        cur = pts[index]
        nxt = pts[(index + 1) % count]
        to_prev = prev - cur
        to_next = nxt - cur
        if to_prev.length < 1e-5 or to_next.length < 1e-5:
            continue
        a = cur + to_prev.normalized() * min(amount, to_prev.length * 0.4)
        b = cur + to_next.normalized() * min(amount * 0.82, to_next.length * 0.4)
        pts[index : index + 1] = [a, b]
    return pts


def bite_edge(pts, index, samples):
    """Push one edge inward. samples are (t along edge, inward metres)."""
    pts = list(pts)
    a = pts[index]
    b = pts[(index + 1) % len(pts)]
    edge = b - a
    if edge.length < 1e-5:
        return pts
    inward = Vector((-edge.y, edge.x)).normalized()
    mid = (a + b) * 0.5
    if not point_in_poly(mid + inward * 0.02, pts):
        inward = -inward
    inserted = []
    for t, depth in samples:
        inserted.append(a + edge * t + inward * depth)
    for offset, point in enumerate(inserted):
        pts.insert(index + 1 + offset, point)
    return pts


def break_corner(pts, index, depth):
    """Replace one corner with a jagged set-back so the corner reads as missing."""
    pts = list(pts)
    count = len(pts)
    prev = pts[(index - 1) % count]
    cur = pts[index]
    nxt = pts[(index + 1) % count]
    bis = (prev - cur).normalized() + (nxt - cur).normalized()
    if bis.length < 1e-6:
        bis = Vector((1.0, 0.0))
    bis = bis.normalized()
    if not point_in_poly(cur + bis * 0.02, pts):
        bis = -bis
    d1 = min(depth * 0.92, (prev - cur).length * 0.48)
    d2 = min(depth * 0.78, (nxt - cur).length * 0.48)
    a = cur + (prev - cur).normalized() * d1
    b = cur + (nxt - cur).normalized() * d2
    chord = b - a
    p1 = a + chord * 0.26 + bis * depth * 0.20
    p2 = a + chord * 0.52 + bis * depth * 0.04
    p3 = a + chord * 0.76 + bis * depth * 0.15
    pts[index : index + 1] = [a, p1, p2, p3, b]
    return pts


def outline_simple(pts):
    count = len(pts)
    for i in range(count):
        a = pts[i]
        b = pts[(i + 1) % count]
        for j in range(i + 1, count):
            c = pts[j]
            d = pts[(j + 1) % count]
            if len({i, (i + 1) % count, j, (j + 1) % count}) < 4:
                continue

            def orient(p, q, r):
                return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)

            o1 = orient(a, b, c)
            o2 = orient(a, b, d)
            o3 = orient(c, d, a)
            o4 = orient(c, d, b)
            if o1 * o2 < 0.0 and o3 * o4 < 0.0:
                return False
    return True


def outline_hex():
    # Uneven hex with three corners knocked flat. Chips are short edges.
    return rotate_pts(
        [
            Vector((0.42, -0.16)),
            Vector((0.40, -0.02)),
            Vector((0.26, 0.20)),
            Vector((0.14, 0.30)),
            Vector((-0.16, 0.36)),
            Vector((-0.34, 0.18)),
            Vector((-0.42, 0.04)),
            Vector((-0.24, -0.28)),
            Vector((0.02, -0.40)),
            Vector((0.16, -0.32)),
        ],
        0.12,
    )


def outline_trap():
    pts = [
        Vector((-0.38, -0.20)),
        Vector((0.42, -0.17)),
        Vector((0.16, 0.22)),
        Vector((-0.28, 0.24)),
    ]
    pts = bite_edge(
        pts,
        1,
        (
            (0.16, 0.02),
            (0.30, 0.07),
            (0.44, 0.12),
            (0.58, 0.085),
            (0.72, 0.028),
        ),
    )
    return rotate_pts(pts, -0.16)


def outline_split():
    return [
        Vector((-0.52, -0.08)),
        Vector((-0.20, -0.40)),
        Vector((0.30, -0.34)),
        Vector((0.54, -0.04)),
        Vector((0.34, 0.30)),
        Vector((-0.10, 0.42)),
        Vector((-0.48, 0.20)),
    ]


def outline_wide():
    return [
        Vector((-0.74, -0.04)),
        Vector((-0.36, -0.40)),
        Vector((0.24, -0.46)),
        Vector((0.72, -0.14)),
        Vector((0.60, 0.24)),
        Vector((0.02, 0.40)),
        Vector((-0.52, 0.26)),
    ]


def outline_long():
    return [
        Vector((-0.62, -0.04)),
        Vector((-0.30, -0.24)),
        Vector((0.18, -0.22)),
        Vector((0.64, -0.02)),
        Vector((0.46, 0.18)),
        Vector((-0.02, 0.26)),
        Vector((-0.42, 0.14)),
        Vector((-0.60, 0.08)),
    ]


def outline_broken():
    # The upper-right corner is gone: the outline steps inward and jags.
    return [
        Vector((-0.16, -0.44)),
        Vector((0.32, -0.36)),
        Vector((0.52, -0.04)),
        Vector((0.22, 0.08)),
        Vector((0.38, 0.18)),
        Vector((0.10, 0.30)),
        Vector((-0.08, 0.46)),
        Vector((-0.42, 0.22)),
        Vector((-0.50, -0.12)),
    ]


def subdivide_outline(pts, max_len, bow, seed):
    out = []
    count = len(pts)
    for i in range(count):
        a = pts[i]
        b = pts[(i + 1) % count]
        out.append(a)
        dist = (b - a).length
        cuts = max(0, math.ceil(dist / max_len) - 1)
        if cuts <= 0 or dist < 1e-6:
            continue
        tangent = (b - a) / dist
        normal = Vector((-tangent.y, tangent.x))
        sign = 1.0 if ((i + seed) % 2 == 0) else -1.0
        mag = bow * (0.5 + 0.5 * math.sin(seed * 1.7 + i * 2.2))
        if dist < 0.16:
            mag *= 0.22
        for k in range(1, cuts + 1):
            t = k / (cuts + 1)
            amp = math.sin(t * math.pi) * mag * sign
            out.append(a + (b - a) * t + normal * amp)
    return out


def interior_points(poly, spacing):
    minx = min(p.x for p in poly)
    maxx = max(p.x for p in poly)
    miny = min(p.y for p in poly)
    maxy = max(p.y for p in poly)
    margin = spacing * 0.48
    points = []
    row = 0
    y = miny + spacing * 0.45
    while y < maxy:
        x = minx + spacing * 0.45 + (spacing * 0.5 if row % 2 else 0.0)
        while x < maxx:
            point = Vector((x, y))
            if point_in_poly(point, poly) and dist_to_edges(point, poly) > margin:
                points.append(point)
            x += spacing
        y += spacing * 0.86
        row += 1
    return points


def triangulate_polygon(boundary, interior):
    coords = [(p.x, p.y) for p in boundary] + [(p.x, p.y) for p in interior]
    face = [list(range(len(boundary)))]
    verts, _edges, faces, _ov, _oe, _of = delaunay_2d_cdt(coords, [], face, 1, 1e-6, False)
    tris = []
    for tri in faces:
        if len(tri) != 3:
            continue
        a, b, c = (Vector(verts[i]) for i in tri)
        area = abs((b - a).x * (c - a).y - (b - a).y * (c - a).x) * 0.5
        if area < 1e-8:
            continue
        tris.append((Vector(verts[tri[0]]), Vector(verts[tri[1]]), Vector(verts[tri[2]])))
    if not tris:
        raise RuntimeError("CDT produced no triangles")
    poly_area = abs(signed_area(boundary))
    tri_area = 0.0
    for a, b, c in tris:
        tri_area += abs((b - a).x * (c - a).y - (b - a).y * (c - a).x) * 0.5
    if poly_area > 1e-6 and abs(tri_area - poly_area) / poly_area > 0.12:
        raise RuntimeError(
            f"CDT area {tri_area:.4f} does not match polygon {poly_area:.4f}"
        )
    return tris


def boundary_loops(tris):
    """Walk the outer edges of a triangle list. Each tri is 3 Vectors."""
    # Re-index unique vertices first so loops refer to stable ids.
    key_of = {}
    verts = []

    def vid(point):
        key = (round(point.x, 6), round(point.y, 6))
        if key not in key_of:
            key_of[key] = len(verts)
            verts.append(point)
        return key_of[key]

    indexed = []
    for tri in tris:
        indexed.append(tuple(vid(p) for p in tri))

    count = {}
    for tri in indexed:
        for i in range(3):
            a = tri[i]
            b = tri[(i + 1) % 3]
            key = (a, b) if a < b else (b, a)
            count[key] = count.get(key, 0) + 1
    neighbors = {}
    for (a, b), used in count.items():
        if used != 1:
            continue
        neighbors.setdefault(a, []).append(b)
        neighbors.setdefault(b, []).append(a)

    seen = set()
    loops = []
    for start in neighbors:
        if start in seen:
            continue
        loop = [start]
        seen.add(start)
        prev = None
        cur = start
        guard = 0
        while guard < 10000:
            guard += 1
            nxt = None
            for candidate in neighbors[cur]:
                if candidate != prev:
                    nxt = candidate
                    break
            if nxt is None or nxt == start:
                break
            if nxt in seen:
                break
            loop.append(nxt)
            seen.add(nxt)
            prev, cur = cur, nxt
        if len(loop) >= 3:
            loops.append(loop)
    return verts, indexed, loops


def tri_count_mesh(mesh):
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def measure_mesh(mesh):
    xs = [v.co.x for v in mesh.vertices]
    ys = [v.co.y for v in mesh.vertices]
    zs = [v.co.z for v in mesh.vertices]
    return min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)


def adjacency(mesh):
    adj = [[] for _ in mesh.vertices]
    for edge in mesh.edges:
        a, b = edge.vertices
        adj[a].append(b)
        adj[b].append(a)
    return adj


def build_prism(tris, height, taper, bulge, seed):
    verts, indexed, loops = boundary_loops(tris)
    if not loops:
        raise RuntimeError("paver triangulation has no boundary")
    bm = bmesh.new()
    cx = sum(p.x for p in verts) / len(verts)
    cy = sum(p.y for p in verts) / len(verts)

    top = [bm.verts.new((p.x, p.y, height)) for p in verts]
    bot = []
    for p in verts:
        bot.append(bm.verts.new((cx + (p.x - cx) * taper, cy + (p.y - cy) * taper, 0.0)))
    bm.verts.ensure_lookup_table()

    for tri in indexed:
        try:
            bm.faces.new((top[tri[0]], top[tri[1]], top[tri[2]]))
        except ValueError:
            pass
        try:
            bm.faces.new((bot[tri[2]], bot[tri[1]], bot[tri[0]]))
        except ValueError:
            pass

    for loop in loops:
        xy = [verts[i] for i in loop]
        area = signed_area(xy)
        if area < 0.0:
            loop = list(reversed(loop))
            xy = [verts[i] for i in loop]
        mids = []
        count = len(loop)
        for i, index in enumerate(loop):
            prev_xy = xy[(i - 1) % count]
            cur_xy = xy[i]
            next_xy = xy[(i + 1) % count]
            d1 = cur_xy - prev_xy
            d2 = next_xy - cur_xy
            if d1.length < 1e-8 or d2.length < 1e-8:
                outward = Vector((1.0, 0.0))
                turn = 1.0
            else:
                d1n = d1.normalized()
                d2n = d2.normalized()
                n1 = Vector((d1n.y, -d1n.x))
                n2 = Vector((d2n.y, -d2n.x))
                outward = n1 + n2
                if outward.length < 1e-6:
                    outward = n1
                else:
                    outward = outward.normalized()
                turn = d1n.x * d2n.y - d1n.y * d2n.x
            wobble = n3(cur_xy.x * 4.0, cur_xy.y * 4.0, seed * 0.17)
            amount = bulge * (0.45 + 0.55 * abs(wobble))
            if turn < 0.0:
                amount *= 0.2
            z_mid = height * (0.36 + 0.08 * wobble)
            z_mid = clamp(z_mid, height * 0.22, height * 0.62)
            top_co = top[index].co
            bot_co = bot[index].co
            mids.append(
                bm.verts.new(
                    (
                        (top_co.x + bot_co.x) * 0.5 + outward.x * amount,
                        (top_co.y + bot_co.y) * 0.5 + outward.y * amount,
                        z_mid,
                    )
                )
            )
        for i in range(count):
            j = (i + 1) % count
            ti, tj = top[loop[i]], top[loop[j]]
            mi, mj = mids[i], mids[j]
            bi, bj = bot[loop[i]], bot[loop[j]]
            try:
                bm.faces.new((ti, tj, mj, mi))
            except ValueError:
                pass
            try:
                bm.faces.new((mi, mj, bj, bi))
            except ValueError:
                pass

    if bm.verts:
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    if bm.edges:
        bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=list(bm.edges))
    if bm.faces:
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
    open_edges = [edge for edge in bm.edges if edge.is_boundary]
    if open_edges:
        bmesh.ops.holes_fill(bm, edges=open_edges, sides=0)
        if bm.faces:
            bmesh.ops.triangulate(bm, faces=list(bm.faces))
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if signed_volume(bm) < 0.0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    return bm


def signed_volume(bm):
    volume = 0.0
    for face in bm.faces:
        vs = face.verts
        if len(vs) < 3:
            continue
        p0 = vs[0].co
        for i in range(1, len(vs) - 1):
            volume += p0.dot(vs[i].co.cross(vs[i + 1].co))
    return volume / 6.0


def bm_to_object(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.validate(clean_customdata=False)
    mesh.update()
    return obj


def discard_object(obj):
    mesh = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    if mesh.users == 0:
        bpy.data.meshes.remove(mesh)


def fit_mesh(mesh, height, across=None, size_x=None, size_y=None):
    minx, maxx, miny, maxy, minz, maxz = measure_mesh(mesh)
    if across is not None:
        horiz = max(maxx - minx, maxy - miny, 1e-8)
        sx = sy = across / horiz
    else:
        sx = size_x / max(maxx - minx, 1e-8)
        sy = size_y / max(maxy - miny, 1e-8)
    sz = height / max(maxz - minz, 1e-8)
    cx = (minx + maxx) * 0.5
    cy = (miny + maxy) * 0.5
    for vert in mesh.vertices:
        vert.co.x = (vert.co.x - cx) * sx
        vert.co.y = (vert.co.y - cy) * sy
        vert.co.z = (vert.co.z - minz) * sz
    mesh.update()


def top_vertex_ids(mesh, height):
    top = []
    for vert in mesh.vertices:
        if vert.co.z > height * 0.72:
            top.append(vert.index)
    return top


def boundary_ids(mesh, top_ids, height):
    adj = adjacency(mesh)
    top = set(top_ids)
    boundary = []
    for index in top_ids:
        for neighbor in adj[index]:
            if mesh.vertices[neighbor].co.z < height * 0.72:
                boundary.append(index)
                break
    return boundary


def crack_y(x, bounds, spec):
    minx, maxx, miny, maxy = bounds
    span_x = max(maxx - minx, 1e-6)
    span_y = max(maxy - miny, 1e-6)
    t = clamp((x - minx) / span_x)
    amp = span_y * spec["crack_amp"]
    y = (miny + maxy) * 0.5 + spec["crack_shift"]
    y += math.sin(t * math.pi * 2.15 + spec["seed"] * 0.4) * amp
    y += math.sin(t * math.pi * 5.4 + 1.3) * amp * 0.32
    y += (t - 0.42) * span_y * 0.07
    return y


def crack_mouth_ids(mesh, rim_ids, bounds, spec):
    """Rim vertices on the boundary edges the crack crosses, so the joint opens at the edge."""
    rim = set(rim_ids)
    neighbors = adjacency(mesh)
    mouth = set()
    for index in rim_ids:
        side = mesh.vertices[index].co.y - crack_y(mesh.vertices[index].co.x, bounds, spec)
        for neighbor in neighbors[index]:
            if neighbor not in rim or neighbor < index:
                continue
            other = mesh.vertices[neighbor]
            side2 = other.co.y - crack_y(other.co.x, bounds, spec)
            if side * side2 < 0.0:
                mouth.add(index)
                mouth.add(neighbor)
    return mouth


def finish_surface(mesh, spec):
    """Crown the top by about two centimetres, then clamp. Displacements are in metres."""
    height = spec["height"]
    top_ids = top_vertex_ids(mesh, height)
    if len(top_ids) < 3:
        raise RuntimeError(f"{spec['name']} has no top")
    rim_ids = boundary_ids(mesh, top_ids, height)
    seed = spec["seed"]

    xs = [mesh.vertices[i].co.x for i in top_ids]
    ys = [mesh.vertices[i].co.y for i in top_ids]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    reach = 1e-4
    for index in top_ids:
        vert = mesh.vertices[index]
        reach = max(reach, math.hypot(vert.co.x - cx, vert.co.y - cy))
    # Low-frequency dome (~1.8 cm) plus a few millimetres of unevenness, before the clamp.
    crown = 0.018
    for index in top_ids:
        vert = mesh.vertices[index]
        radial = math.hypot(vert.co.x - cx, vert.co.y - cy) / reach
        dome = crown * max(0.0, 1.0 - radial * radial) ** 1.2
        uneven = n3(vert.co.x * 2.3 + seed * 0.17, vert.co.y * 2.1, 1.4 + seed) * 0.0035
        rim_drop = 0.0
        if radial > 0.88:
            rim_drop = 0.0025 * ((radial - 0.88) / 0.12) ** 1.35
        vert.co.z += dome + uneven - rim_drop

    if spec.get("crack"):
        minx, maxx, miny, maxy, _minz, _maxz = measure_mesh(mesh)
        bounds = (minx, maxx, miny, maxy)
        half = 0.02
        for index in top_ids:
            vert = mesh.vertices[index]
            side = vert.co.y - crack_y(vert.co.x, bounds, spec)
            if side > 0.0:
                vert.co.z -= 0.0016
            dist = abs(side)
            if dist < half:
                vert.co.z -= 0.0054 * (1.0 - dist / half) ** 1.2
        for index in crack_mouth_ids(mesh, rim_ids, bounds, spec):
            vert = mesh.vertices[index]
            dist = abs(vert.co.y - crack_y(vert.co.x, bounds, spec))
            vert.co.z -= 0.0038 * clamp(1.0 - dist / 0.09)

    zs = [mesh.vertices[i].co.z for i in top_ids]
    hi = max(zs)
    floor = hi - WARP_LIMIT
    for index in top_ids:
        vert = mesh.vertices[index]
        if vert.co.z < floor:
            vert.co.z = floor
        if vert.co.z > hi:
            vert.co.z = hi

    # A little dust-bed wobble on the sole, pinned so the lowest point stays at 0.
    bottom = [v for v in mesh.vertices if v.co.z < height * 0.12]
    for vert in bottom:
        wobble = 0.5 + 0.5 * n3(vert.co.x * 5.0 + seed, vert.co.y * 5.0, seed + 8.0)
        vert.co.z = wobble * 0.0022
    if bottom:
        anchor = min(bottom, key=lambda vert: vert.co.x * vert.co.x + vert.co.y * vert.co.y)
        anchor.co.z = 0.0
    for vert in mesh.vertices:
        if vert.co.z < 0.0:
            vert.co.z = 0.0
    mesh.update()
    return top_warp(mesh)


def top_warp(mesh):
    mesh.update()
    zs = []
    for poly in mesh.polygons:
        if poly.normal.z > 0.55:
            for index in poly.vertices:
                zs.append(mesh.vertices[index].co.z)
    if not zs:
        return 1.0
    return max(zs) - min(zs)


def sharpen_seams(mesh):
    mesh.update()
    key_to_index = {tuple(sorted(edge.vertices)): edge.index for edge in mesh.edges}
    edge_polys = [[] for _ in mesh.edges]
    for poly in mesh.polygons:
        for key in poly.edge_keys:
            edge_polys[key_to_index[key]].append(poly.index)
    for edge in mesh.edges:
        polys = edge_polys[edge.index]
        if len(polys) < 2:
            edge.use_edge_sharp = True
            continue
        n1 = mesh.polygons[polys[0]].normal
        n2 = mesh.polygons[polys[1]].normal
        sharp = n1.dot(n2) < 0.8
        if not sharp:
            v1 = mesh.vertices[edge.vertices[0]].co
            v2 = mesh.vertices[edge.vertices[1]].co
            dz = abs(v1.z - v2.z)
            dxy = math.hypot(v1.x - v2.x, v1.y - v2.y)
            if dz > 0.002 and dxy < 0.06 and min(v1.z, v2.z) > 0.05:
                sharp = True
        edge.use_edge_sharp = sharp


def manifold_issues(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    boundary = sum(1 for edge in bm.edges if edge.is_boundary)
    weird = sum(1 for edge in bm.edges if len(edge.link_faces) > 2)
    bm.free()
    return boundary, weird


def paint(mesh, spec):
    mesh.update()
    height = max(spec["height"], 1e-6)
    while len(mesh.color_attributes):
        mesh.color_attributes.remove(mesh.color_attributes[0])
    layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    mesh.color_attributes.active_color_index = 0
    try:
        mesh.color_attributes.render_color_index = 0
    except AttributeError:
        pass
    try:
        mesh.color_attributes.active_color = layer
    except (AttributeError, TypeError):
        pass

    top_ids = set(top_vertex_ids(mesh, height))
    rim_ids = set(boundary_ids(mesh, list(top_ids), height))
    rim_co = [Vector((mesh.vertices[i].co.x, mesh.vertices[i].co.y)) for i in rim_ids]
    bounds = None
    mouth = set()
    if spec.get("crack"):
        minx, maxx, miny, maxy, _minz, _maxz = measure_mesh(mesh)
        bounds = (minx, maxx, miny, maxy)
        mouth = crack_mouth_ids(mesh, rim_ids, bounds, spec)

    warmth = spec["warmth"]
    bias = spec["bias"]
    seed = spec["seed"]
    samples = []
    for poly in mesh.polygons:
        up = poly.normal.z
        for loop_index in poly.loop_indices:
            vi = mesh.loops[loop_index].vertex_index
            vert = mesh.vertices[vi]
            blotch = n3(vert.co.x * 2.4 + seed, vert.co.y * 2.4, seed * 0.2)
            fine = n3(vert.co.x * 11.0, vert.co.y * 11.0 + 3.0, seed + 1.4)
            weights = [
                max(0.03, bias[0] + blotch * 0.4),
                max(0.03, bias[1] + fine * 0.22),
                max(0.03, bias[2] - blotch * 0.36),
            ]
            total = sum(weights)
            color = tuple(
                sum(TOPS[i][channel] * weights[i] for i in range(3)) / total for channel in range(3)
            )
            color = tint(color, warmth, 0.85)

            if up > 0.62:
                if rim_co and vi in top_ids:
                    dist = min((Vector((vert.co.x, vert.co.y)) - rim).length for rim in rim_co)
                    rim_t = clamp(1.0 - dist / 0.05) ** 1.15
                else:
                    rim_t = 0.0
                crack_t = 0.0
                side = 0.0
                if bounds is not None:
                    side = vert.co.y - crack_y(vert.co.x, bounds, spec)
                    crack_t = clamp(1.0 - abs(side) / 0.034)
                    if vi in mouth:
                        crack_t = max(crack_t, 0.82)
                if crack_t > 0.04:
                    color = mix(color, RIM_B, clamp(crack_t ** 0.72))
                    if crack_t < 0.4 and side > 0.03:
                        color = mix(color, TOP_C, 0.18)
                    elif crack_t < 0.4 and side < -0.03:
                        color = mix(color, TOP_A, 0.16)
                elif rim_t > 0.04:
                    color = mix(color, mix(RIM_A, RIM_B, 0.42), rim_t * 0.94)
                    value = clamp(0.97 + fine * 0.04, 0.9, 1.04)
                    color = tuple(clamp(channel * value) for channel in color)
                else:
                    value = clamp(1.0 + fine * 0.06 + blotch * 0.045, 0.9, 1.08)
                    color = tuple(clamp(channel * value) for channel in color)
            elif up < -0.4:
                color = tint(RIM_B, warmth, 0.3)
                color = tuple(clamp(channel * (0.78 + fine * 0.06)) for channel in color)
            else:
                along = clamp(vert.co.z / height)
                side_color = mix(tint(RIM_B, warmth, 0.35), tint(RIM_A, warmth, 0.4), 0.3 + along * 0.55)
                side_color = mix(side_color, tint(TOP_A, warmth, 0.5), 0.06 + along * 0.08)
                if fine < -0.15:
                    side_color = mix(side_color, tint(RIM_B, warmth, 0.2), 0.35)
                color = tuple(clamp(channel * (0.9 + blotch * 0.08)) for channel in side_color)

            layer.data[loop_index].color = (color[0], color[1], color[2], 1.0)
            samples.append(color)

    mean = tuple(sum(sample[i] for sample in samples) / len(samples) for i in range(3))
    variance = sum(sum((sample[i] - mean[i]) ** 2 for i in range(3)) for sample in samples) / len(samples)
    return mean, variance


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


def print_export_enums():
    rna = bpy.ops.export_scene.gltf.get_rna_type()
    print("glTF export properties:")
    for prop in rna.properties:
        if prop.identifier in {"rna_type"}:
            continue
        if getattr(prop, "enum_items", None):
            try:
                items = [item.identifier for item in prop.enum_items]
            except Exception:
                items = []
            if items:
                print(f"  {prop.identifier} = {items}")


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
    except TypeError as exc:
        print("glTF export failed:", exc)
        print_export_enums()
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
            total += gltf["accessors"][prim["indices"]]["count"] // 3
    return total


def look_at(obj, target):
    direction = target - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_lineup(objects):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    eevee = getattr(scene, "eevee", None)
    if eevee is not None:
        if hasattr(eevee, "taa_render_samples"):
            eevee.taa_render_samples = 32
        if hasattr(eevee, "use_shadows"):
            eevee.use_shadows = True

    bpy.context.view_layer.update()
    corners = []
    xs = []
    for obj in objects:
        xs.append(obj.location.x)
        for corner in obj.bound_box:
            corners.append(obj.matrix_world @ Vector(corner))
    center_x = sum(xs) / len(xs)

    ground_bm = bmesh.new()
    half_x = (max(xs) - min(xs)) * 0.5 + 2.4
    half_y = 3.2
    coords = [
        (center_x - half_x, -half_y, -0.004),
        (center_x + half_x, -half_y, -0.004),
        (center_x + half_x, half_y, -0.004),
        (center_x - half_x, half_y, -0.004),
    ]
    ground_bm.faces.new([ground_bm.verts.new(co) for co in coords])
    ground_mesh = bpy.data.meshes.new("ground")
    ground_bm.to_mesh(ground_mesh)
    ground_bm.free()
    ground = bpy.data.objects.new("ground", ground_mesh)
    scene.collection.objects.link(ground)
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
    background.inputs[1].default_value = 0.85

    look = Vector((center_x, 0.0, 0.05))
    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = 4.2
    sun_data.color = (1.0, 0.78, 0.58)
    if hasattr(sun_data, "angle"):
        sun_data.angle = math.radians(6.0)
    sun = bpy.data.objects.new("sun", sun_data)
    scene.collection.objects.link(sun)

    fill_data = bpy.data.lights.new("fill", "SUN")
    fill_data.energy = 0.35
    fill_data.color = (0.95, 0.88, 0.78)
    fill = bpy.data.objects.new("fill", fill_data)
    scene.collection.objects.link(fill)

    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 7.2
    cam_data.clip_start = 0.01
    cam_data.clip_end = 200.0
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    from bpy_extras.object_utils import world_to_camera_view

    try:
        scene.view_settings.view_transform = "Standard"
    except TypeError:
        pass

    back = 2.5
    lift = 3.6
    side = 0.85

    def framed(scale):
        cam_data.ortho_scale = scale
        cam.location = Vector((center_x + side, -back, lift))
        look_at(cam, look)
        bpy.context.view_layer.update()
        projected = [world_to_camera_view(scene, cam, corner) for corner in corners]
        px = [p.x for p in projected]
        py = [p.y for p in projected]
        pz = [p.z for p in projected]
        return (
            min(pz) > 0.02
            and min(px) > 0.035
            and max(px) < 0.965
            and min(py) > 0.07
            and max(py) < 0.93
        )

    scale = 6.0
    for _ in range(18):
        if framed(scale):
            tighter = scale * 0.96
            if framed(tighter):
                scale = tighter
                continue
            framed(scale)
            break
        scale *= 1.08
    else:
        framed(scale)

    sun.location = look + Vector((-2.8, -1.6, 4.4))
    look_at(sun, look)
    fill.location = look + Vector((2.4, -0.8, 3.2))
    look_at(fill, look)
    print(f"preview ortho scale={cam_data.ortho_scale:.2f} at {tuple(round(v, 2) for v in cam.location)}")

    scene.render.resolution_x = 2400
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(PREVIEW_PATH)
    bpy.ops.render.render(write_still=True)


PAVERS = [
    {
        "name": "paver_hex",
        "outline": outline_hex,
        "across": 0.85,
        "height": 0.110,
        "spacing": 0.125,
        "bow": 0.007,
        "bulge": 0.011,
        "seed": 4,
        "bias": (0.34, 0.28, 0.38),
        "warmth": 0.55,
        "crack": False,
    },
    {
        "name": "paver_trap",
        "outline": outline_trap,
        "across": 0.70,
        "height": 0.100,
        "spacing": 0.105,
        "bow": 0.005,
        "bulge": 0.010,
        "seed": 11,
        "bias": (0.42, 0.36, 0.22),
        "warmth": -0.75,
        "crack": False,
    },
    {
        "name": "paver_split",
        "outline": outline_split,
        "across": 1.05,
        "height": 0.120,
        "spacing": 0.125,
        "bow": 0.008,
        "bulge": 0.011,
        "seed": 19,
        "bias": (0.2, 0.34, 0.46),
        "warmth": 0.4,
        "crack": True,
        "crack_amp": 0.085,
        "crack_shift": 0.07,
    },
    {
        "name": "paver_wide",
        "outline": outline_wide,
        "across": 1.35,
        "height": 0.096,
        "spacing": 0.15,
        "bow": 0.008,
        "bulge": 0.008,
        "seed": 27,
        "bias": (0.12, 0.28, 0.6),
        "warmth": 0.05,
        "crack": False,
    },
    {
        "name": "paver_long",
        "outline": outline_long,
        "size": (1.15, 0.55),
        "height": 0.088,
        "spacing": 0.100,
        "bow": 0.006,
        "bulge": 0.010,
        "seed": 33,
        "bias": (0.52, 0.28, 0.2),
        "warmth": 0.7,
        "crack": False,
    },
    {
        "name": "paver_broken",
        "outline": outline_broken,
        "across": 0.95,
        "height": 0.112,
        "spacing": 0.115,
        "bow": 0.004,
        "bulge": 0.012,
        "seed": 41,
        "bias": (0.38, 0.4, 0.22),
        "warmth": -0.4,
        "crack": False,
    },
]


def build_paver(spec, spacing):
    outline = ensure_ccw(clean_outline(spec["outline"]()))
    if not outline_simple(outline):
        raise RuntimeError(f"{spec['name']} outline self-intersects")
    outline = subdivide_outline(outline, max(spacing * 1.05, 0.07), spec["bow"], spec["seed"])
    outline = ensure_ccw(clean_outline(outline, 0.008))
    if not outline_simple(outline):
        raise RuntimeError(f"{spec['name']} subdivided outline self-intersects")
    interior = interior_points(outline, spacing)
    tris = triangulate_polygon(outline, interior)
    bm = build_prism(tris, spec["height"], 0.965, spec["bulge"], spec["seed"])
    obj = bm_to_object(spec["name"], bm)
    if "size" in spec:
        fit_mesh(obj.data, spec["height"], size_x=spec["size"][0], size_y=spec["size"][1])
    else:
        fit_mesh(obj.data, spec["height"], across=spec["across"])
    warp = finish_surface(obj.data, spec)
    boundary, weird = manifold_issues(obj.data)
    if boundary or weird:
        raise RuntimeError(f"{spec['name']} open={boundary} nonmanifold={weird}")
    sharpen_seams(obj.data)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.shade_smooth()
    mean, variance = paint(obj.data, spec)
    add_material(obj)
    count = tri_count_mesh(obj.data)
    print(
        f"built {spec['name']}: spacing={spacing:.3f} tris={count} "
        f"warp={warp * 1000:.2f}mm interior={len(interior)} "
        f"color_var={variance:.5f}",
        flush=True,
    )
    return obj, count, warp


def build_until_budget(spec):
    spacing = spec["spacing"]
    last_error = None
    for _attempt in range(8):
        try:
            obj, count, warp = build_paver(spec, spacing)
        except RuntimeError as exc:
            last_error = exc
            print(f"  retry {spec['name']}: {exc}")
            spacing *= 1.08
            continue
        if TRI_MIN <= count <= TRI_MAX and warp <= WARP_LIMIT + 1e-6:
            return obj, count, warp
        print(f"  retune {spec['name']}: tris={count} warp={warp * 1000:.2f}mm spacing={spacing:.3f}")
        discard_object(obj)
        if count > TRI_MAX:
            spacing *= 1.1
        elif count < TRI_MIN:
            spacing *= 0.9
        else:
            break
    if last_error:
        raise last_error
    raise RuntimeError(f"{spec['name']} could not hit the triangle budget")


def validate(spec, row):
    problems = []
    if not (TRI_MIN <= row["tris"] <= TRI_MAX):
        problems.append(f"tris {row['tris']}")
    if row["warp"] > 0.028:
        problems.append(f"warp {row['warp']:.4f}")
    if row["min"][1] < -0.02 or row["min"][1] >= 0.01:
        problems.append(f"min Y {row['min'][1]:.4f}")
    center_x = row["min"][0] + row["size"][0] * 0.5
    center_z = row["min"][2] + row["size"][2] * 0.5
    if abs(center_x) > 0.02 or abs(center_z) > 0.02:
        problems.append(f"origin offset {(center_x, center_z)}")
    height = row["size"][1]
    horiz = max(row["size"][0], row["size"][2])
    if spec["name"] == "paver_long":
        longs = sorted((row["size"][0], row["size"][2]))
        if not (1.05 <= longs[1] <= 1.25 and 0.48 <= longs[0] <= 0.63):
            problems.append(f"long size {longs}")
        if not (0.07 <= height <= 0.14):
            problems.append(f"height {height:.3f}")
    else:
        targets = {
            "paver_hex": (0.85, 0.09, 0.16),
            "paver_trap": (0.70, 0.08, 0.15),
            "paver_split": (1.05, 0.10, 0.17),
            "paver_wide": (1.35, 0.08, 0.15),
            "paver_broken": (0.95, 0.09, 0.17),
        }
        across, h0, h1 = targets[spec["name"]]
        if abs(horiz - across) > 0.04:
            problems.append(f"across {horiz:.3f} vs {across:.3f}")
        if not (h0 <= height <= h1):
            problems.append(f"height {height:.3f}")
    if abs(row["radius"] - horiz * 0.5) > 1e-4:
        problems.append("radius")
    if row["meshes"] != 1:
        problems.append(f"meshes {row['meshes']}")
    if not row["color"]:
        problems.append("missing COLOR_0")
    if row["materials"] != 1:
        problems.append(f"materials {row['materials']}")
    rough = row["roughness"]
    metal = row["metal"]
    if rough is None or abs(rough - 0.92) > 0.03:
        problems.append(f"roughness {rough}")
    if metal is None or metal > 0.01:
        problems.append(f"metal {metal}")
    base = row["base"]
    if base is not None and any(abs(channel - 1.0) > 0.02 for channel in base[:3]):
        problems.append(f"base {base}")
    return problems


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("io_scene_gltf2")
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    objects = []
    built = []
    for spec in PAVERS:
        obj, count, warp = build_until_budget(spec)
        export_object(obj, OUT_DIR / f"{spec['name']}.glb")
        objects.append(obj)
        built.append((count, warp))
        print(f"exported {spec['name']}.glb", flush=True)

    rows = []
    problems = []
    for spec, obj, (count, warp) in zip(PAVERS, objects, built):
        gltf = load_glb(OUT_DIR / f"{spec['name']}.glb")
        mn, _mx, size = world_bounds(gltf)
        tris = glb_tris(gltf)
        horiz = max(size[0], size[2])
        color = False
        for mesh in gltf.get("meshes", []):
            for prim in mesh["primitives"]:
                if "COLOR_0" in prim["attributes"]:
                    color = True
        materials = gltf.get("materials") or []
        rough = metal = None
        base = None
        if materials:
            pbr = materials[0].get("pbrMetallicRoughness", {})
            rough = pbr.get("roughnessFactor", 1.0)
            metal = pbr.get("metallicFactor", 1.0)
            base = pbr.get("baseColorFactor", [1, 1, 1, 1])
        row = {
            "name": spec["name"],
            "tris": tris,
            "size": size,
            "min": mn,
            "radius": horiz * 0.5,
            "meshes": len(gltf.get("meshes", [])),
            "color": color,
            "materials": len(materials),
            "roughness": rough,
            "metal": metal,
            "base": base,
            "warp": warp,
            "obj": obj,
            "blender_tris": count,
        }
        row_problems = validate(spec, row)
        if row_problems:
            problems.append((spec["name"], row_problems))
        rows.append(row)

    cursor = 0.0
    spots = []
    widths = []
    for row in rows:
        minx, maxx, _miny, _maxy, _minz, _maxz = measure_mesh(row["obj"].data)
        width = maxx - minx
        widths.append(width)
        cursor += width * 0.5
        spots.append(cursor)
        cursor += width * 0.5 + 0.12
    span_mid = (spots[0] - widths[0] * 0.5 + spots[-1] + widths[-1] * 0.5) * 0.5
    for row, spot in zip(rows, spots):
        row["obj"].location = (spot - span_mid, 0.0, 0.0)
        row["obj"].rotation_euler = (0.0, 0.0, 0.0)
        row["obj"].scale = (1.0, 1.0, 1.0)

    preview_ok = False
    try:
        render_lineup([row["obj"] for row in rows])
        preview_ok = PREVIEW_PATH.exists() and PREVIEW_PATH.stat().st_size > 0
    except Exception:
        print("PREVIEW FAILED")
        traceback.print_exc()

    print()
    print(f"{'name':<16} {'tris':>6} {'x':>8} {'y':>8} {'z':>8} {'radius':>8} {'minY':>8} {'warp_mm':>8}")
    for row in rows:
        sx, sy, sz = row["size"]
        print(
            f"{row['name']:<16} {row['tris']:6d} {sx:8.3f} {sy:8.3f} {sz:8.3f} "
            f"{row['radius']:8.3f} {row['min'][1]:8.4f} {row['warp'] * 1000:8.2f}"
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
