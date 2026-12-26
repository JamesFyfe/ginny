import { BufferAttribute, BufferGeometry, Float32BufferAttribute, type Mesh } from 'three'
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js'

/** Full detail first, then one geometry per ratio. Built once per source and kept. */
const cache = new WeakMap<Mesh, { full: BufferGeometry; levels?: Promise<BufferGeometry[]> }>()
const modifier = new SimplifyModifier()

/** The rock mesh in its scene frame, shared by every mount. */
export function rockFullGeometry(source: Mesh): BufferGeometry {
  const hit = cache.get(source)
  if (hit) return hit.full
  const full = source.geometry.clone()
  source.updateWorldMatrix(true, false)
  full.applyMatrix4(source.matrixWorld)
  full.computeBoundingSphere()
  cache.set(source, { full })
  return full
}

/**
 * Full mesh followed by simplified copies. A level that would not save triangles
 * reuses the one before it.
 */
export function rockLodGeometries(
  source: Mesh,
  ratios: readonly number[],
  minTriangles: number,
): Promise<BufferGeometry[]> {
  const full = rockFullGeometry(source)
  const entry = cache.get(source)!
  entry.levels ??= simplifyLevels(full, ratios, minTriangles)
  return entry.levels
}

export async function simplifyLevels(
  full: BufferGeometry,
  ratios: readonly number[],
  minTriangles: number,
): Promise<BufferGeometry[]> {
  const triangles = (full.index ? full.index.count : full.attributes.position.count) / 3
  const vertices = full.attributes.position.count
  // Corners split along creases, or on hard-edged rocks at every face. The simplifier takes a
  // split for the edge of a sheet and will not cross it, so those weld by position first.
  // Hard-edged rocks split again after for flat shading.
  const faceted = vertices >= triangles * 2
  const welded = vertices > triangles * 0.5 + 2 ? weldByPosition(full) : full
  const levels = [full]
  let previous = triangles
  for (const ratio of ratios) {
    const target = Math.max(minTriangles, Math.round(triangles * ratio))
    if (target >= previous) {
      levels.push(levels[levels.length - 1])
      continue
    }
    const base = welded.attributes.position.count
    let next = await modifier.modify(welded, Math.round(base * (1 - target / triangles)))
    if (faceted) {
      const split = next.toNonIndexed()
      next.dispose()
      next = split
    }
    if (welded !== full) next.computeVertexNormals()
    next.computeBoundingSphere()
    levels.push(next)
    previous = (next.index ? next.index.count : next.attributes.position.count) / 3
  }
  return levels
}

/** Indexed copy with one vertex per position. Colours average over the merged corners. */
function weldByPosition(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.attributes.position
  const color = geometry.getAttribute('color')
  const channels = color ? color.itemSize : 0
  const slots = new Map<string, number>()
  const remap = new Uint32Array(position.count)
  const points: number[] = []
  const tints: number[] = []
  const merged: number[] = []
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index)
    const y = position.getY(index)
    const z = position.getZ(index)
    const key = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`
    let slot = slots.get(key)
    if (slot === undefined) {
      slot = merged.length
      slots.set(key, slot)
      points.push(x, y, z)
      for (let k = 0; k < channels; k += 1) tints.push(0)
      merged.push(0)
    }
    remap[index] = slot
    for (let k = 0; k < channels; k += 1) tints[slot * channels + k] += color.getComponent(index, k)
    merged[slot] += 1
  }
  for (let slot = 0; slot < merged.length; slot += 1) {
    for (let k = 0; k < channels; k += 1) tints[slot * channels + k] /= merged[slot]
  }
  const welded = new BufferGeometry()
  welded.setAttribute('position', new Float32BufferAttribute(points, 3))
  if (color) welded.setAttribute('color', new Float32BufferAttribute(tints, channels))
  const source = geometry.index
  const indices = new Uint32Array(source ? source.count : position.count)
  for (let index = 0; index < indices.length; index += 1) {
    indices[index] = remap[source ? source.getX(index) : index]
  }
  welded.setIndex(new BufferAttribute(indices, 1))
  return welded
}
