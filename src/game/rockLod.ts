/**
 * Distance culling and level picking for instanced rocks. Instances are binned
 * into a flat XZ grid once, so a camera move only visits cells near the camera.
 */

export type LodGrid = {
  cell: number
  minX: number
  minZ: number
  cols: number
  rows: number
  /** Instance ids for cell c are order[start[c]] .. order[start[c + 1] - 1]. */
  start: Int32Array
  order: Int32Array
  xs: Float32Array
  ys: Float32Array
  zs: Float32Array
}

export function buildLodGrid(xs: Float32Array, ys: Float32Array, zs: Float32Array, cell: number): LodGrid {
  const count = xs.length
  let minX = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxZ = -Infinity
  for (let index = 0; index < count; index += 1) {
    minX = Math.min(minX, xs[index])
    maxX = Math.max(maxX, xs[index])
    minZ = Math.min(minZ, zs[index])
    maxZ = Math.max(maxZ, zs[index])
  }
  if (count === 0) {
    minX = 0
    minZ = 0
    maxX = 0
    maxZ = 0
  }
  const cols = Math.floor((maxX - minX) / cell) + 1
  const rows = Math.floor((maxZ - minZ) / cell) + 1
  const cellOf = new Int32Array(count)
  const start = new Int32Array(cols * rows + 1)
  for (let index = 0; index < count; index += 1) {
    const ix = Math.floor((xs[index] - minX) / cell)
    const iz = Math.floor((zs[index] - minZ) / cell)
    const id = iz * cols + ix
    cellOf[index] = id
    start[id + 1] += 1
  }
  for (let id = 0; id < cols * rows; id += 1) start[id + 1] += start[id]
  const fill = start.slice(0, cols * rows)
  const order = new Int32Array(count)
  for (let index = 0; index < count; index += 1) {
    order[fill[cellOf[index]]] = index
    fill[cellOf[index]] += 1
  }
  return { cell, minX, minZ, cols, rows, start, order, xs, ys, zs }
}

/**
 * Sorts every instance within `limits[last]` of the viewer into a level: the first
 * level whose limit covers it. `limits` ascend. Writes ids into `out[level]` and
 * returns how many went into each.
 */
export function bucketByDistance(
  grid: LodGrid,
  x: number,
  y: number,
  z: number,
  limits: readonly number[],
  out: readonly Int32Array[],
  counts: Int32Array,
): Int32Array {
  counts.fill(0)
  const levels = limits.length
  if (levels === 0) return counts
  const reach = limits[levels - 1]
  const squared = limits.map((limit) => limit * limit)
  const i0 = Math.max(0, Math.floor((x - reach - grid.minX) / grid.cell))
  const i1 = Math.min(grid.cols - 1, Math.floor((x + reach - grid.minX) / grid.cell))
  const k0 = Math.max(0, Math.floor((z - reach - grid.minZ) / grid.cell))
  const k1 = Math.min(grid.rows - 1, Math.floor((z + reach - grid.minZ) / grid.cell))
  const { start, order, xs, ys, zs } = grid
  for (let iz = k0; iz <= k1; iz += 1) {
    for (let ix = i0; ix <= i1; ix += 1) {
      const id = iz * grid.cols + ix
      for (let cursor = start[id]; cursor < start[id + 1]; cursor += 1) {
        const index = order[cursor]
        const dx = xs[index] - x
        const dy = ys[index] - y
        const dz = zs[index] - z
        const distance = dx * dx + dy * dy + dz * dz
        for (let level = 0; level < levels; level += 1) {
          if (distance > squared[level]) continue
          out[level][counts[level]] = index
          counts[level] += 1
          break
        }
      }
    }
  }
  return counts
}
