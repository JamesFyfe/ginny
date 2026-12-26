"""Model the rocks that belong to one kind of ground: lava, impact breccia and hot-spring silica.

Run from the repo root (names are optional):

  /Applications/Blender.app/Contents/MacOS/Blender -b -t 4 -P scripts/generate-geology-rocks.py -- lava_slab_a breccia_b

generate-weathered-rocks.py wears a sphere down, which cannot make stacked plates, clasts or
nodules. These are solids described by distance instead, joined and cut, then meshed on a grid.
The triangle budget, shading and vertex colour data are the other script's, so the same material
draws both.

What they follow:
  lava_slab   slabby pahoehoe: crust rafted, bent and stacked by the flow under it, ropes on top
  lava_block  a: a'a clinker, spiny and full of gas holes. b: a broken bundle of basalt columns
  breccia     Curiosity's breccia blocks on lower Mount Sharp, angular clasts proud of the matrix
  sinter      the silica nodules beside Home Plate (Spirit) and at El Tatio: thin knobbly crusts
              with a fingered edge
"""

import importlib.util
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("weathered", Path(__file__).with_name("generate-weathered-rocks.py"))
w = importlib.util.module_from_spec(spec)
spec.loader.exec_module(w)
noise, fbm, cells, smoothstep = w.noise, w.fbm, w.cells, w.smoothstep


def unit(v):
    v = np.array(v, float)
    return v / np.linalg.norm(v)


def turned(p, axis, angle):
    """Points turned about an axis through the origin."""
    k = unit(axis)
    c, s = math.cos(angle), math.sin(angle)
    return p * c + np.cross(np.broadcast_to(k, p.shape), p) * s + k * (p @ k)[:, None] * (1 - c)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def convex(p, planes, round_=0.0):
    """Distance to the solid inside every (direction, offset) plane."""
    d = np.full(len(p), -1e3)
    for n, off in planes:
        e = p @ unit(n) - off
        d = smax(d, e, round_) if round_ else np.maximum(d, e)
    return d


def random_planes(rng, count, radius, spread=(0.7, 1.0), squash=(1, 1, 1)):
    out = []
    for k in range(count):
        z = 1 - 2 * (k + 0.5) / count
        a = k * 2.39996 + rng.uniform(-0.6, 0.6)
        r = math.sqrt(1 - z * z)
        n = unit(np.array([r * math.cos(a), r * math.sin(a), z]) + rng.normal(0, 0.26, 3))
        reach = 1 / math.sqrt(sum((n[i] / squash[i]) ** 2 for i in range(3)))
        out.append((n, radius * reach * rng.uniform(*spread)))
    return out


def outline(q, rng, half, sides, jag, seed):
    """Distance to a broken plate's outline: straight fractures, each nibbled into smaller ones."""
    a0 = rng.uniform(0, math.tau)
    d = np.full(len(q), -1e3)
    _, _, bite = cells(np.stack([q[:, 0] * 4.2, q[:, 1] * 4.2, q[:, 0] * 0], 1), seed)
    for k in range(sides):
        a = a0 + (k + rng.uniform(-0.3, 0.3)) / sides * math.tau
        n = np.array([math.cos(a), math.sin(a)])
        reach = 1 / math.hypot(n[0] / half[0], n[1] / half[1])
        d = np.maximum(d, q[:, :2] @ n - reach * rng.uniform(0.78, 1.0))
    return d + jag * (bite - 0.3)


def ropes(u, v, seed, gap, lobe):
    """Pahoehoe ropes, 0 in the creases and 1 on the crests: bowed rows, tightest at the sides of each lobe."""
    flat = np.stack([u, v, u * 0], 1)
    v = v + 0.16 * fbm(flat * 1.7, seed, 2)
    row = np.floor(v / lobe)
    s = (v / lobe - row - 0.5) * 2
    shift = w.lattice(row.astype(np.int64), row.astype(np.int64) * 0, row.astype(np.int64) * 0 + 5, seed)
    phase = (u - lobe * 0.62 * s * s + shift * lobe + 0.05 * fbm(flat * 5, seed + 1, 2)) / gap
    rope = np.sqrt(np.abs(np.sin(math.pi * phase)))
    return rope * (1 - 0.75 * np.abs(s) ** 5)


def plate(p, rng, half, thick, seed, bend, rope=0.0, sides=7, gap=0.2):
    """A raft of crust: bent, broken round its edge, bubbly in bands, ropy or smooth on top."""
    u, v, z = p[:, 0], p[:, 1], p[:, 2]
    z = z - bend[0] * (u / half[0]) ** 2 - bend[1] * (v / half[1]) ** 2 - 0.03 * fbm(np.stack([u, v, u * 0], 1) * 1.4, seed + 3, 2)
    q = np.stack([u, v, z], 1)
    # The break is not square: it leans in and out, and steps where the bubble bands are weak.
    side = outline(q, rng, half, sides, 0.11, seed)
    band = np.sin(z / thick * 9 + 2 * fbm(q * 2, seed + 4, 2))
    side = side + 0.016 * band + 0.03 * fbm(q * 7, seed + 5, 3)
    flat = np.stack([u, v, u * 0], 1)
    top = z - thick / 2 - 0.012 * fbm(flat * 9, seed + 6, 3)
    if rope:
        patch = smoothstep(-0.45, 0.05, fbm(flat * 1.3 + 4, seed + 7, 2))
        top = top - rope * patch * (ropes(u, v, seed + 8, gap, 0.72) - 0.55)
    under = -z - thick / 2 - 0.035 * fbm(q * 4.5, seed + 9, 3)
    return smax(smax(top, under, 0.02), side, 0.035)


def lava_slab_a(p, rng, seed):
    lean = turned(p - [0.05, 0, 0.34], (0.12, 1, 0), math.radians(15))
    d = plate(lean, rng, (1.25, 0.9), 0.19, seed, (-0.1, -0.05), rope=0.055)
    # The pieces it rode up over.
    prop = turned(p - [-0.62, 0.22, 0.13], (0.4, 1, 0.2), math.radians(-9))
    d = np.minimum(d, plate(prop, rng, (0.55, 0.62), 0.17, seed + 40, (0.03, 0), sides=6))
    chip = turned(p - [-0.5, -0.55, 0.12], (1, 0.3, 0), math.radians(24))
    return np.minimum(d, plate(chip, rng, (0.36, 0.28), 0.15, seed + 80, (0, 0), sides=5)), None


def lava_slab_b(p, rng, seed):
    d = np.full(len(p), 1e3)
    for k, (at, half, tilt, lean) in enumerate([
        ((-0.3, 0.05, 0.07), (0.9, 0.78), 4, (0.3, 1, 0)),
        ((0.22, -0.1, 0.2), (0.85, 0.68), 8, (0.1, 1, 0)),
        ((0.5, 0.18, 0.36), (0.56, 0.5), 11, (-0.35, 1, 0)),
    ]):
        q = turned(p - np.array(at), lean, math.radians(tilt))
        d = np.minimum(d, plate(q, rng, half, 0.14, seed + 31 * k, (0.04 * (-1) ** k, -0.02), rope=0.03 if k else 0.0, sides=6 + k % 2, gap=0.17))
    return d, None


def lava_block_a(p, rng, seed):
    d = convex(p - [0, 0, 0.52], random_planes(rng, 11, 1.0, (0.62, 1.0), (0.96, 0.8, 0.66)))
    warp = np.stack([fbm(p * 1.9 + k * 9, seed + k, 2) for k in range(3)], 1)
    # Torn while half set: hollows between spines and fins.
    near, second, ident = cells(p * 2.6 + 0.7 * warp, seed + 10)
    d = d + 0.2 * np.clip(1 - near / 0.75, 0, 1) * smoothstep(0.2, 0.75, ident) - 0.05 * ident
    spine = 1 - np.minimum(1, np.abs(noise(p * 3.6 + 0.8 * warp, seed + 20)) / 0.42)
    d = d - 0.13 * spine * smoothstep(-0.35, 0.3, fbm(p * 1.6 + 7, seed + 21, 2)) - 0.05 * fbm(p * 8.5, seed + 24, 3)
    # Gas holes, in swarms.
    near, _, pick = cells(p * 5.4 + 0.2 * warp, seed + 30)
    swarm = smoothstep(-0.2, 0.25, fbm(p * 1.8 + 3, seed + 31, 2))
    hole = (0.46 * pick * swarm - near) / 5.4
    return smax(d, hole, 0.012), 0.12 * (ident - 0.5) - 0.3 * smoothstep(-0.02, 0.02, hole)


def lava_block_b(p, rng, seed):
    # Stumps of a few columns still locked together, leaning, parted at different joints.
    q = turned(p - [0, 0, 0.5], (0.35, 1, 0), math.radians(-17))
    q = q + 0.015 * np.stack([fbm(q * 2.4 + k * 5, seed + k, 2) for k in range(3)], 1)
    size = 0.33
    d = np.full(len(p), 1e3)
    tone = np.zeros(len(p))
    for k, (cx, cy, lo, hi) in enumerate([
        (0, 0, -0.8, 0.62), (1, 0, -0.8, 0.3), (0.5, 1, -0.8, 0.4), (-0.5, 1, -0.8, 0.02), (0.5, -1, -0.8, -0.06), (-0.5, -1, -0.8, 0.24),
    ]):
        c = np.array([cx * 2 * size, cy * math.sqrt(3) * size]) + rng.uniform(-0.012, 0.012, 2)
        r = q[:, :2] - c
        col = np.full(len(p), -1e3)
        turn = rng.uniform(-0.04, 0.04)
        for s in range(6):
            a = s * math.pi / 3 + turn + rng.uniform(-0.05, 0.05)
            col = smax(col, r @ np.array([math.cos(a), math.sin(a)]) - size * rng.uniform(0.95, 1.0), 0.02)
        # Chisel marks across the faces, and a cupped or domed end where it parted at a joint.
        z = q[:, 2]
        col = col + 0.004 * np.sin(z * 27 + k * 2 + 5 * fbm(q * 2, seed + 12, 2)) * smoothstep(-0.12, -0.02, col)
        rr = (r ** 2).sum(1) / size**2
        cup = rng.choice([-1, 1]) * 0.05
        slope = r @ rng.uniform(-0.2, 0.2, 2)
        col = smax(col, z - hi - cup * rr - slope - 0.03 * fbm(q * 4, seed + 20 + k, 3), 0.03)
        col = smax(col, lo - z - slope - 0.05 * fbm(q * 3, seed + 30 + k, 3), 0.03)
        tone = np.where(col < d, 0.16 * (rng.uniform() - 0.5), tone)
        d = np.minimum(d, col)
    # A corner knocked off across the columns.
    d = np.maximum(d, (p - [0, 0, 0.5]) @ unit((-0.8, 0.3, 0.55)) - 0.74 - 0.05 * fbm(p * 3, seed + 41, 3))
    near, _, pick = cells(p * 9, seed + 42)
    return d - 0.012 * fbm(p * 8, seed + 40, 4) + 0.03 * np.clip(1 - near / 0.34, 0, 1) * (pick > 0.6), tone


def studded(p, rng, seed, body, count, sizes, proud, matrix_cut):
    """Matrix with angular clasts standing out of it. Wind takes the matrix first."""
    d = body(p) + matrix_cut
    shape = d - 0.02 * fbm(p * 5, seed + 1, 3) - 0.012 * fbm(p * 15, seed + 2, 3)
    tone = np.full(len(p), -0.12)
    # Seat clasts on the matrix's own skin, evenly but not in rows, big ones first.
    skin = np.flatnonzero((np.abs(d) < 0.03) & (p[:, 2] > 0.02))
    spots = p[rng.permutation(skin)[:6000]]
    placed = []
    radii = np.sort(sizes[0] * (sizes[1] / sizes[0]) ** (rng.uniform(0, 1, count) ** 2.6))[::-1]
    for r in radii:
        for spot in spots[rng.integers(0, len(spots), 30)]:
            if all(np.linalg.norm(spot - c) > 0.95 * (r + s) for c, s in placed):
                placed.append((spot, r))
                break
    for c, r in placed:
        near = np.flatnonzero(np.abs(p - c).max(1) < r * 1.7)
        squash = rng.uniform(0.62, 1.1, 3)
        clast = convex(p[near] - c, random_planes(rng, int(rng.integers(7, 11)), r, (0.66, 1.0), squash), 0.012)
        # Clasts end near one level, as if the face broke across them.
        clast = np.maximum(clast, d[near] - matrix_cut - proud * r * rng.uniform(0.2, 1.15))
        join = smin(shape[near], clast, 0.012)
        tone[near] = np.where(clast < shape[near], 0.55 * (rng.uniform() - 0.42), tone[near])
        shape[near] = join
    return shape, tone


def breccia_a(p, rng, seed):
    planes = random_planes(rng, 10, 1.0, (0.74, 1.0), (0.95, 0.78, 0.7))

    def body(q):
        r = q - [0, 0, 0.46]
        # Rounded by the wind, undercut on one side.
        return convex(r, planes, 0.22) - 0.07 * fbm(q * 1.5, seed + 5, 3) + 0.16 * np.exp(-(((q[:, 2] - 0.2) / 0.16) ** 2)) * smoothstep(0, 0.7, q[:, 0])

    return studded(p, rng, seed, body, 210, (0.035, 0.24), 0.3, 0.03)


def breccia_b(p, rng, seed):
    planes = random_planes(rng, 8, 0.62, (0.66, 1.0), (1, 0.86, 0.66))

    def body(q):
        return convex(q - [0, 0, 0.27], planes, 0.05) - 0.03 * fbm(q * 2.6, seed + 5, 3)

    return studded(p, rng, seed, body, 130, (0.025, 0.15), 0.4, 0.02)


def grapes(p, seed, size, height):
    """Rounded knobs crowded together, as silica grows: how far each point is lifted."""
    near, second, pick = cells(p / size + 0.25 * noise(p / size * 0.8, seed + 1)[:, None], seed)
    dome = np.sqrt(np.clip(1 - (near / 0.78) ** 2, 0, 1))
    return height * (0.45 + 0.75 * pick) * dome


def scallop(angle, rng, count):
    """How far an edge bulges, 0..1: rounded lobes meeting at sharp notches."""
    edges = np.sort((np.arange(count) + rng.uniform(-0.42, 0.42, count)) / count * math.tau)
    a = np.mod(angle, math.tau)
    i = np.searchsorted(edges, a) % count
    lo, hi = edges[i - 1], edges[i]
    span = np.mod(hi - lo, math.tau)
    t = np.mod(a - lo, math.tau) / span
    return np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, 1))


def shelf(p, rng, half, level, seed, lobes, depth, at=(0, 0)):
    """One terrace: flat on top, a scalloped lip round it."""
    q = p[:, :2] - np.array(at)
    a = np.arctan2(q[:, 1] / half[1], q[:, 0] / half[0])
    r = np.hypot(q[:, 0] / half[0], q[:, 1] / half[1])
    flat = np.stack([p[:, 0], p[:, 1], p[:, 0] * 0], 1)
    rim = 0.86 + 0.24 * fbm(flat * 2.2 / max(half) * 0.5, seed, 2) + depth * (scallop(a, rng, lobes) - 0.6)
    side = (r - rim) * min(half)
    # The lip stands a little above the flat behind it.
    lip = 0.012 * np.exp(-((side + 0.025) / 0.02) ** 2)
    return smax(side - 0.25 * (level - p[:, 2]), p[:, 2] - level - lip, 0.022), side


def sinter_a(p, rng, seed):
    # A torn scrap of crust, knobbly all over but thicker in places, with a fingered edge.
    d, side = shelf(p, rng, (0.225, 0.17), 0.026, seed, 12, 0.2)
    side = side + 0.05 * fbm(p * [9, 9, 0], seed + 6, 2)
    d = np.maximum(d, side)
    swell = smoothstep(-0.4, 0.3, fbm(p * [11, 11, 0], seed + 7, 2) + 0.35 * smoothstep(-0.09, -0.02, side))
    d = d - grapes(p * [1, 1, 0.5], seed + 5, 0.052, 0.036) * (0.4 + 0.6 * swell)
    return d - 0.003 * fbm(p * 45, seed + 3, 2), 0.1 * fbm(p * 14, seed + 4, 2)


def sinter_b(p, rng, seed):
    d, lip = shelf(p, rng, (0.45, 0.35), 0.036, seed, 13, 0.24)
    knobs = np.clip(1 - np.abs(lip + 0.03) / 0.07, 0, 1)
    for k, (half, level, lobes, at) in enumerate((((0.32, 0.245), 0.08, 10, (-0.05, 0.03)), ((0.18, 0.145), 0.125, 7, (-0.09, 0.05)))):
        tier, lip = shelf(p, rng, half, level, seed + 1 + k, lobes, 0.24, at)
        d = smin(d, tier, 0.012)
        knobs = np.maximum(knobs, np.clip(1 - np.abs(lip + 0.03) / 0.07, 0, 1))
    # Thin beds show in each riser, and knobs crowd along each lip.
    d = d + 0.004 * np.sin(p[:, 2] * 300 + 3 * fbm(p * 6, seed + 9, 2))
    d = d - grapes(p * [1, 1, 0.6], seed + 5, 0.085, 0.036) * (0.22 + 0.78 * smoothstep(0.1, 0.7, knobs))
    return d - 0.004 * fbm(p * 30, seed + 3, 2), 0.12 * fbm(p * 8, seed + 4, 2)


# name: shape, half box (x, y) and height to search, grid step, size (x, y, z), triangles, seed.
# Blender z is up; glTF z is Blender -y.
ROCKS = {
    "lava_slab_a": (lava_slab_a, (1.55, 1.2, 1.15), 0.016, (2.4, 1.72, 0.78), 2400, 101),
    "lava_slab_b": (lava_slab_b, (1.5, 1.1, 0.75), 0.014, (2.2, 1.6, 0.46), 2200, 102),
    "lava_block_a": (lava_block_a, (1.3, 1.2, 1.5), 0.018, (1.9, 1.6, 1.25), 2400, 111),
    "lava_block_b": (lava_block_b, (1.4, 1.3, 1.6), 0.017, (1.95, 1.6, 1.2), 2000, 112),
    "breccia_a": (breccia_a, (1.3, 1.1, 1.4), 0.016, (1.9, 1.55, 1.2), 2600, 121),
    "breccia_b": (breccia_b, (0.85, 0.8, 0.9), 0.01, (1.15, 0.95, 0.68), 1500, 122),
    "sinter_a": (sinter_a, (0.32, 0.26, 0.1), 0.0036, (0.48, 0.38, 0.075), 520, 131),
    "sinter_b": (sinter_b, (0.56, 0.46, 0.2), 0.0056, (0.92, 0.74, 0.17), 1000, 132),
}


def surface(field, step, origin):
    """Surface nets: one vertex in each cell the surface crosses, joined across the edges it cuts."""
    solid = field < 0
    shape = np.array(field.shape)
    index = np.full(shape - 1, -1, np.int64)
    count = np.zeros(shape - 1, np.int8)
    corners = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    sl = lambda o, n: tuple(slice(o[k], o[k] + n[k]) for k in range(3))
    for c in corners:
        count += solid[sl(c, shape - 1)]
    crossed = np.argwhere((count > 0) & (count < 8))
    index[tuple(crossed.T)] = np.arange(len(crossed))
    total = np.zeros((len(crossed), 3))
    hits = np.zeros(len(crossed))
    for a in corners:
        for axis in range(3):
            if a[axis]:
                continue
            b = list(a)
            b[axis] = 1
            va = field[tuple((crossed + a).T)]
            vb = field[tuple((crossed + b).T)]
            cut = (va < 0) != (vb < 0)
            t = np.where(cut, va / np.where(cut, va - vb, 1), 0)
            at = crossed + np.array(a, float)
            at[:, axis] += t
            total += at * cut[:, None]
            hits += cut
    points = total / hits[:, None] * step + origin
    faces = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        one = np.zeros(3, int)
        one[axis] = 1
        a, b = solid[sl((0, 0, 0), shape - one)], solid[sl(one, shape - one)]
        e = np.argwhere(a != b)
        e = e[(e[:, u] > 0) & (e[:, v] > 0) & (e[:, u] < shape[u] - 1) & (e[:, v] < shape[v] - 1)]
        du, dv = np.zeros(3, int), np.zeros(3, int)
        du[u], dv[v] = 1, 1
        quad = np.stack([index[tuple((e - o).T)] for o in (du + dv, dv, du * 0, du)], 1)
        inward = ~a[tuple(e.T)]
        quad[inward] = quad[inward][:, ::-1]
        faces += [quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]]
    return points, np.concatenate(faces)


def rebuilt(points, faces, step):
    """The same surface with no edge shared by more than two faces, and its triangles evened out.
    The reducer leaves spikes and fans where either is wrong."""
    mesh = bpy.data.meshes.new("rough")
    mesh.from_pydata(points.tolist(), [], faces.tolist())
    obj = bpy.data.objects.new("rough", mesh)
    bpy.context.scene.collection.objects.link(obj)
    again = obj.modifiers.new("Remesh", "REMESH")
    again.mode = "VOXEL"
    again.voxel_size = step
    result = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    p = np.array([v.co[:] for v in result.vertices])
    result.calc_loop_triangles()
    faces = np.array([t.vertices[:] for t in result.loop_triangles])
    bpy.data.objects.remove(obj)
    edges = edges_of(faces)
    for _ in range(4):
        # Slide each point toward the middle of its neighbours, along the surface only.
        n = w.normals_of(p, faces)
        shift = w.blur(p, edges, len(p), 1) - p
        p = p + shift - 0.85 * n * (shift * n).sum(1, keepdims=True)
    return p, faces


def edges_of(faces):
    return np.unique(np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1), axis=0)


def largest(points, faces):
    """Drops crumbs that touch nothing."""
    label = np.arange(len(points))
    while True:
        low = label[faces].min(1)
        new = label.copy()
        for k in range(3):
            np.minimum.at(new, faces[:, k], low)
        new = new[new]
        if (new == label).all():
            break
        label = new
    keep = label == np.bincount(label).argmax()
    index = np.cumsum(keep) - 1
    return points[keep], index[faces[keep[faces[:, 0]]]]


def model(name):
    shape, box, step, size, triangles, seed = ROCKS[name]
    xs, ys, zs = np.arange(-box[0], box[0], step), np.arange(-box[1], box[1], step), np.arange(-3 * step, box[2], step)
    grid = np.stack(np.meshgrid(xs, ys, zs, indexing="ij"), -1).reshape(-1, 3)
    d, tint = shape(grid, np.random.default_rng(seed), seed)
    d = np.maximum(d, -grid[:, 2])  # Sits on a level base.
    dims = (len(xs), len(ys), len(zs))
    points, faces = surface(d.reshape(dims), step, np.array([xs[0], ys[0], zs[0]]))
    points, faces = largest(*rebuilt(*largest(points, faces), step))
    points[:, 2] = np.maximum(points[:, 2], 0)
    edges = edges_of(faces)

    if tint is None:
        tint = np.zeros(len(points))
    else:
        cell = np.clip(np.round((points - [xs[0], ys[0], zs[0]]) / step).astype(int), 0, np.array(dims) - 1)
        tint = tint.reshape(dims)[tuple(cell.T)]
    lo, hi = points.min(0), points.max(0)
    grown = (hi - lo).round(3)
    p = (points - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) * (np.array(size) / (hi - lo))

    big = max(size)
    n = w.normals_of(p, faces)
    # How many smoothing steps reach a given share of the rock's size.
    reach = lambda share: max(2, int((share * big / step) ** 2))
    fine = ((p - w.blur(p, edges, len(p), min(20, reach(0.02)))) * n).sum(1) / big
    broad = ((p - w.blur(p, edges, len(p), min(160, reach(0.06)))) * n).sum(1) / big
    crease = np.clip(-fine / 0.003, 0, 1) * 0.5 + np.clip(-broad / 0.014, 0, 1) * 0.6
    under = np.clip(-n[:, 2], 0, 1) * 0.35 + 0.3 * np.exp(-p[:, 2] / (0.1 * size[2])) * np.clip(1 - n[:, 2], 0, 1)
    openness = np.clip(1 - crease - under, 0.05, 1)
    wear = np.clip(fine / 0.003, 0, 1) * 0.55 + np.clip(broad / 0.014, 0, 1) * 0.6
    u = p / big
    tone = 0.5 + tint + 0.16 * fbm(u * 5 + seed % 7, seed + 3) + 0.08 * fbm(u * 19, seed + 4)
    data = np.stack([openness, np.clip(tone, 0, 1), np.clip(wear, 0, 1)], 1)
    print("SCULPT", name, "natural size", grown.tolist(), len(p), "points")
    return w.finish(name, p, faces, data, triangles)


def main():
    names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in names or ROCKS:
        obj = model(name)
        w.export(obj, w.OUT / f"{name}.glb")
        print("ROCK", name, len(obj.data.polygons), "tris", [round(v, 3) for v in obj.dimensions])


if __name__ == "__main__":
    main()
