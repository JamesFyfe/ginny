/**
 * Turns a scatter rock mesh into a ventifact: a flat facet cut on the windward
 * (north, local -z) side and flutes running along the long axis. Every change
 * moves vertices inward, so the rock still sits inside the convex hull the
 * collision world builds from the original mesh.
 */
import { BufferGeometry, Float32BufferAttribute } from 'three'

export type VentifactShape = {
  flutes: number
  fluteDepth: number
  facetTilt: number
  facetCut: number
  subdivisions: number
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Weights of corners a and b for the twelve new corners, in winding order:
 * a, ab, ca | ab, b, bc | ca, bc, c | ab, bc, ca.
 */
const corners: readonly (readonly [number, number])[] = [
  [1, 0], [0.5, 0.5], [0.5, 0],
  [0.5, 0.5], [0, 1], [0, 0.5],
  [0.5, 0], [0, 0.5], [0, 0],
  [0.5, 0.5], [0, 0.5], [0.5, 0],
]

/** Splits every triangle into four, interpolating each attribute except normals. */
function subdivide(source: BufferGeometry): BufferGeometry {
  const flat = source.index ? source.toNonIndexed() : source
  const names = Object.keys(flat.attributes).filter((name) => name !== 'normal')
  const out = new BufferGeometry()
  const vertexCount = flat.attributes.position.count
  for (const name of names) {
    const attribute = flat.getAttribute(name)
    const size = attribute.itemSize
    const values = new Float32Array(vertexCount * 4 * size)
    const read = (vertex: number, component: number) => attribute.getComponent(vertex, component)
    let o = 0
    const put = (a: number, b: number, c: number, wa: number, wb: number) => {
      // Point at weights (wa, wb, 1 - wa - wb) of corners a, b, c.
      for (let k = 0; k < size; k += 1) {
        values[o + k] = read(a, k) * wa + read(b, k) * wb + read(c, k) * (1 - wa - wb)
      }
      o += size
    }
    for (let t = 0; t < vertexCount; t += 3) {
      const a = t
      const b = t + 1
      const c = t + 2
      for (const [wa, wb] of corners) put(a, b, c, wa, wb)
    }
    out.setAttribute(name, new Float32BufferAttribute(values, size))
  }
  if (flat !== source) flat.dispose()
  return out
}

/** A new geometry; the source is left alone. */
export function ventifactGeometry(source: BufferGeometry, shape: VentifactShape): BufferGeometry {
  let geometry = source.clone()
  for (let step = 0; step < shape.subdivisions; step += 1) {
    const next = subdivide(geometry)
    geometry.dispose()
    geometry = next
  }
  const position = geometry.getAttribute('position')
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  const top = Math.max(1e-3, box.max.y)
  const axisY = top * 0.3

  // Windward facet: faces north and tilts up, cutting the outer part of the rock.
  const nY = Math.sin(shape.facetTilt)
  const nZ = -Math.cos(shape.facetTilt)
  let dMin = Infinity
  let dMax = -Infinity
  for (let v = 0; v < position.count; v += 1) {
    const d = position.getY(v) * nY + position.getZ(v) * nZ
    dMin = Math.min(dMin, d)
    dMax = Math.max(dMax, d)
  }
  const plane = dMax - (dMax - dMin) * shape.facetCut

  for (let v = 0; v < position.count; v += 1) {
    let x = position.getX(v)
    let y = position.getY(v)
    let z = position.getZ(v)
    const d = y * nY + z * nZ
    if (d > plane) {
      y -= nY * (d - plane)
      z -= nZ * (d - plane)
    }
    // Flutes: grooves at fixed angles round the long axis, wandering a little along it.
    const theta = Math.atan2(y - axisY, x)
    const wobble = 1.2 * Math.sin(z * 9 + theta * 2)
    const groove = Math.pow(0.5 + 0.5 * Math.cos(shape.flutes * theta + wobble), 4)
    const lift = smoothstep(top * 0.08, top * 0.35, y)
    const depth = shape.fluteDepth * groove * lift
    x -= Math.cos(theta) * depth
    y -= Math.sin(theta) * depth
    position.setXYZ(v, x, y, z)
  }
  position.needsUpdate = true
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
