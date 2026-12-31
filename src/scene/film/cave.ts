import { BufferAttribute, BufferGeometry, DodecahedronGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, Euler } from 'three'
import { uniform } from 'three/tsl'
import { fbm, hash2 } from '../../game/noise.ts'
import { flowColors, ventRock } from '../ventRock.ts'

/** How bright the cracks in the film's cave are. */
export const caveGlow = uniform(1)

export const cave = { length: 30, from: 4 } as const

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** The middle of the passage `d` metres in from where Ginny fell. */
export function caveMiddle(d: number): Vector3 {
  return new Vector3(
    2.1 * Math.sin(d * 0.21) * smooth(2, 9, d) * (1 - smooth(22, 29, d)),
    0,
    -d,
  )
}

const stoneCount = 520

/** The rough cave where Ginny lands, and the passage that leads on from it, ending at a smooth round doorway. */
export function buildCave(): Group {
  const group = new Group()
  const step = 0.14, corners = 120
  const rings = Math.round((cave.length + cave.from) / step) + 1
  const count = rings * corners
  const positions = new Float32Array(count * 3), colors = new Float32Array(count * 3), rock = new Float32Array(count * 4)
  const indices: number[] = []
  for (let i = 0; i < rings; i += 1) {
    const d = i * step - cave.from
    const middle = caveMiddle(Math.max(0, d))
    const wide = 1.55 + 2.6 * (1 - smooth(0.5, 6, d)) - 0.15 * smooth(24, 29, d)
    // Closed off behind.
    const shut = Math.sqrt(Math.max(0.0001, smooth(-cave.from, -cave.from + 2.4, d)))
    for (let k = 0; k < corners; k += 1) {
      const a = (k / corners) * Math.PI * 2
      const c = Math.cos(a), s = Math.sin(a)
      const x0 = middle.x + c * wide, y0 = 1.25 + s * wide, z = -d
      const smoothed = 1 - smooth(25, 28.5, d) * 0.92
      const rough = (0.34 * fbm(x0 + z * 0.7, y0 - z * 0.8, 2.6, 3, 9201) + 0.13 * fbm(x0 - z * 0.9, y0 + z * 0.6, 0.75, 3, 9202)) * smoothed
      const ridge = 0.12 * Math.abs(Math.sin(d * 2.1 + 3 * fbm(x0, z, 3, 2, 9203))) * smoothed
      const r = (wide * (1 + rough * 0.55) - ridge) * shut
      const x = middle.x + c * r
      let y = 1.25 + s * r * (s > 0 ? 0.92 : 1)
      const floor = 0.05 * fbm(x, z, 1.4, 3, 9204) + 0.03 * fbm(x, z, 0.3, 2, 9205)
      if (y < floor + 0.35) y = floor + 0.35 * smooth(0, 1, Math.max(0, (y - floor) / 0.35)) ** 2 * (y > floor ? 1 : 0)
      const v = i * corners + k
      positions.set([x, y, z], v * 3)
      const flow = flowColors[Math.floor(hash2(Math.floor(d / 1.7 + fbm(x, y, 2, 2, 9206) * 2), 4, 9207) * flowColors.length)]
      const shade = 0.75 + 0.45 * fbm(x + y, z - y, 1.2, 3, 9208)
      for (let j = 0; j < 3; j += 1) colors[v * 3 + j] = flow[j] * shade
      const veins = (0.25 + 0.75 * smooth(-0.2, 0.35, fbm(x + y * 0.7, z - y * 0.5, 4, 2, 9209))) * (0.45 + 0.55 * smooth(4, 24, d))
      rock.set([0.0015, 0, veins, 130 + d * 5], v * 4)
      if (i === rings - 1) continue
      const next = i * corners + ((k + 1) % corners)
      indices.push(v, next, v + corners, next, next + corners, v + corners)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.setAttribute('rock', new BufferAttribute(rock, 4))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = ventRock(null, caveGlow, 3.2)
  const walls = new Mesh(geometry, material)
  walls.receiveShadow = true
  group.add(walls)

  // Broken rock on the floor, thickest where Ginny came down.
  const stone = new DodecahedronGeometry(1, 1)
  const at = stone.getAttribute('position')
  for (let v = 0; v < at.count; v += 1) {
    const lump = 0.78 + 0.3 * hash2(Math.round(at.getX(v) * 50), Math.round(at.getY(v) * 50) + Math.round(at.getZ(v) * 50) * 7, 9210)
    at.setXYZ(v, at.getX(v) * lump, at.getY(v) * lump, at.getZ(v) * lump)
  }
  stone.computeVertexNormals()
  const each = at.count
  stone.setAttribute('color', new BufferAttribute(new Float32Array(each * 3).fill(0.15), 3))
  stone.setAttribute('rock', new BufferAttribute(Float32Array.from({ length: each * 4 }, (_, i) => [0.0015, 0, 0, 120][i % 4]), 4))
  const stones = new InstancedMesh(stone, material, stoneCount)
  const place = new Matrix4(), turn = new Quaternion(), where = new Vector3(), size = new Vector3()
  for (let i = 0; i < stoneCount; i += 1) {
    const d = -2 + 25 * hash2(i, 1, 9211) ** 2.2
    const middle = caveMiddle(Math.max(0, d))
    const reach = 0.9 + 2 * (1 - smooth(0.5, 6, d))
    let side = (hash2(i, 2, 9211) * 2 - 1) * reach
    // Not where Ginny lies. Only grit lies in front of the camera.
    if (d > -0.8 && d < 0.2 && Math.abs(side) < 0.6) side += side < 0 ? -0.7 : 0.7
    const close = d < 1.6 && Math.abs(side) < 0.5
    const big = (0.012 + 0.15 * hash2(i, 3, 9211) ** 3.5) * (close ? 0.45 : 1)
    where.set(middle.x + side, big * 0.35, -d)
    turn.setFromEuler(new Euler(hash2(i, 4, 9211) * 6, hash2(i, 5, 9211) * 6, hash2(i, 6, 9211) * 6))
    size.set(big, big * (0.55 + 0.4 * hash2(i, 7, 9211)), big * (0.7 + 0.5 * hash2(i, 8, 9211)))
    stones.setMatrixAt(i, place.compose(where, turn, size))
  }
  stones.castShadow = stones.receiveShadow = true
  group.add(stones)
  return group
}
