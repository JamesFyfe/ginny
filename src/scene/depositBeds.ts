import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { attribute, float, mix, positionGeometry, sin, smoothstep, texture, vertexColor } from 'three/tsl'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { depositDrawing, depositForm, depositLooks, storeTuning, type Deposit, type StoneKind } from '../config/deposits.ts'
import { terrainTuning } from '../config/tuning.ts'
import { groundColor } from '../game/groundColor.ts'
import { materialById } from '../game/materials.ts'
import { fbm, hash2 } from '../game/noise.ts'
import { terrainHeight, terrainNormal } from '../game/terrain.ts'
import { caveMaterial } from './basalt.ts'
import { wisps } from './dustNoise.ts'

const { beds: maxBeds, within, moved, columns, rows, rippleSpacing } = depositDrawing
const layerPoints = columns * rows
/** Over the ground, m, so the thin edge does not flicker against it. The polygon offset does the rest. */
const lift = 0.02

/** One deposit worked out: its layer's points and its stones, in world metres. */
type Bed = {
  deposit: Deposit
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  /** How thick the layer lies, 0 at its edge, how far it is rippled, metres across the ripples, and how much ground it hides. */
  lay: Float32Array
  kind: StoneKind
  stones: Float32Array
  tints: Float32Array
  /** Metres each stone sinks to be out of sight. */
  heights: Float32Array
}

/**
 * Every deposit near the camera: a thin layer of its sand or dust draped over the ground, and
 * stones lying in it. One mesh for the layers and one for each kind of stone, all made at the
 * start, since a new mesh costs a shader. A bed is worked out the first time it comes near, and
 * only the near ones are drawn.
 */
export class DepositBeds {
  readonly group = new Group()
  private readonly all: readonly Deposit[]
  private readonly made = new Map<string, Bed>()
  private readonly layers = { surface: createLayer(false), cave: createLayer(true) }
  private readonly stones: Record<StoneKind, InstancedMesh>
  private gone: ReadonlySet<string> = new Set()
  /** Beds just sampled, and the seconds since. */
  private readonly fading = new Map<string, number>()
  private readonly from = new Vector3(Infinity, 0, 0)
  private stale = true

  constructor(all: readonly Deposit[]) {
    this.all = all
    this.stones = {
      glass: createStones('glass', new MeshStandardMaterial({ roughness: 0.22 })),
      bead: createStones('bead', new MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 })),
      pebble: createStones('pebble', new MeshStandardMaterial({ roughness: 0.85 })),
      metal: createStones('metal', new MeshStandardMaterial({ roughness: 0.42, metalness: 0.55 })),
      shard: createStones('shard', new MeshStandardMaterial({ roughness: 0.85 })),
      ice: createStones('ice', Object.assign(caveMaterial(), { roughness: 0.4 })),
    }
    this.group.add(this.layers.surface, this.layers.cave, ...Object.values(this.stones))
  }

  /** Takes the `gone` beds away and puts back any that are not. `sampled` was used up just now, and goes slowly. */
  show(gone: ReadonlySet<string>, sampled: string | null) {
    if (sampled) this.fading.set(sampled, 0)
    for (const id of this.fading.keys()) if (!gone.has(id)) this.fading.delete(id)
    this.gone = gone
    this.stale = true
  }

  /** `dt` more real seconds have gone by, with the camera at `eye`. */
  update(eye: Vector3, dt: number) {
    for (const [id, age] of this.fading) {
      const next = age + dt
      if (next >= storeTuning.fadeDelaySeconds + storeTuning.fadeSeconds) this.fading.delete(id)
      else this.fading.set(id, next)
      if (next > storeTuning.fadeDelaySeconds) this.stale = true
    }
    if (!this.stale && Math.hypot(eye.x - this.from.x, eye.z - this.from.z) < moved) return
    this.stale = false
    this.from.copy(eye)
    this.draw(eye)
  }

  private draw(eye: Vector3) {
    const near = this.all
      .filter((deposit) => !this.gone.has(deposit.id) || this.fading.has(deposit.id))
      .map((deposit) => ({ deposit, metres: Math.hypot(deposit.x - eye.x, deposit.z - eye.z) }))
      .filter(({ metres }) => metres < within)
      .sort((a, b) => a.metres - b.metres)
      .slice(0, maxBeds)
    const used = { surface: 0, cave: 0 }
    const placed: Record<StoneKind, number> = { glass: 0, bead: 0, pebble: 0, metal: 0, shard: 0, ice: 0 }
    for (const { deposit } of near) {
      const bed = this.bed(deposit)
      const age = this.fading.get(deposit.id) ?? 0
      const left = Math.min(1, 1 - (age - storeTuning.fadeDelaySeconds) / storeTuning.fadeSeconds)
      const where = deposit.material === 'ice' ? 'cave' : 'surface'
      const at = used[where]++ * layerPoints
      const { geometry } = this.layers[where]
      write(geometry, 'position', bed.positions, at)
      write(geometry, 'normal', bed.normals, at)
      write(geometry, 'color', bed.colors, at)
      const lay = write(geometry, 'lay', bed.lay, at)
      if (left < 1) for (let i = 0; i < layerPoints; i += 1) lay[(at + i) * 4 + 3] *= left
      const mesh = this.stones[bed.kind]
      const first = placed[bed.kind]
      const matrices = mesh.instanceMatrix.array
      matrices.set(bed.stones, first * 16)
      if (left < 1) for (let i = 0; i < bed.heights.length; i += 1) matrices[(first + i) * 16 + 13] -= bed.heights[i] * (1 - left)
      mesh.instanceColor!.array.set(bed.tints, first * 3)
      placed[bed.kind] += bed.heights.length
    }
    for (const where of ['surface', 'cave'] as const) {
      const { geometry } = this.layers[where]
      // One is always drawn, though it is only a point, so its shader is ready before the first bed comes near.
      if (used[where] === 0) (geometry.getAttribute('position').array as Float32Array).fill(0, 0, layerPoints * 3)
      geometry.setDrawRange(0, Math.max(1, used[where]) * layerCorners)
      for (const name of ['position', 'normal', 'color', 'lay']) geometry.getAttribute(name).needsUpdate = true
    }
    for (const [kind, mesh] of Object.entries(this.stones)) {
      const count = placed[kind as StoneKind]
      if (count === 0) mesh.instanceMatrix.array.fill(0, 0, 16)
      mesh.count = Math.max(1, count)
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  }

  private bed(deposit: Deposit): Bed {
    let bed = this.made.get(deposit.id)
    if (!bed) this.made.set(deposit.id, (bed = makeBed(deposit)))
    return bed
  }

  dispose() {
    for (const mesh of [this.layers.surface, this.layers.cave, ...Object.values(this.stones)]) {
      mesh.geometry.dispose()
      ;(mesh.material as MeshStandardMaterial).dispose()
      if (mesh instanceof InstancedMesh) mesh.dispose()
    }
  }
}

function write(geometry: BufferGeometry, name: string, values: Float32Array, at: number): Float32Array {
  const to = geometry.getAttribute(name)
  ;(to.array as Float32Array).set(values, at * to.itemSize)
  return to.array as Float32Array
}

/** Corners of one layer's triangles. */
const layerCorners = (columns - 1) * (rows - 1) * 6

function createLayer(underground: boolean): Mesh<BufferGeometry> {
  const geometry = new BufferGeometry()
  const index = new Uint32Array(maxBeds * layerCorners)
  let at = 0
  for (let bed = 0; bed < maxBeds; bed += 1) {
    for (let i = 0; i < columns - 1; i += 1) {
      for (let j = 0; j < rows - 1; j += 1) {
        const v = bed * layerPoints + i * rows + j
        index.set([v, v + 1, v + rows, v + 1, v + rows + 1, v + rows], at)
        at += 6
      }
    }
  }
  geometry.setIndex(new BufferAttribute(index, 1))
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['lay', 4]] as const) {
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(maxBeds * layerPoints * size), size))
  }
  const mesh = new Mesh(geometry, layerMaterial(underground))
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.renderOrder = 0.4
  return mesh
}

/** Loose sand: it thins out at its edge in ragged wisps, so the ground shows through. */
function layerMaterial(underground: boolean): MeshStandardNodeMaterial {
  const material = underground ? caveMaterial() : new MeshStandardNodeMaterial()
  material.roughness = 1
  material.transparent = true
  material.depthWrite = false
  material.polygonOffset = true
  material.polygonOffsetFactor = -2
  material.polygonOffsetUnits = -2
  const lay = attribute<'vec4'>('lay', 'vec4')
  const spot = positionGeometry.xz
  const grain = texture(wisps, spot.div(3.1)).r
  const fine = texture(wisps, spot.div(0.47)).g
  const crest = sin(lay.z.mul((Math.PI * 2) / rippleSpacing).add(grain.sub(0.5).mul(5))).mul(0.5).add(0.5)
  const speck = grain.sub(0.5).mul(0.3).add(fine.sub(0.5).mul(0.5)).add(1)
  material.colorNode = vertexColor().rgb.mul(speck).mul(crest.sub(0.5).mul(lay.y.min(0.35)).add(1))
  const thick = lay.x.mul(2.1).sub(grain.mul(0.7)).sub(fine.mul(0.45))
  // Fully rippled, the dark grains lie on the crests alone.
  const rippled = mix(float(1), smoothstep(0.3, 0.72, crest), lay.y)
  material.opacityNode = smoothstep(0, 0.55, thick).mul(rippled).mul(lay.w)
  return material
}

function createStones(kind: StoneKind, material: MeshStandardMaterial | MeshStandardNodeMaterial): InstancedMesh {
  const most = Math.max(...Object.values(depositLooks).filter(({ stones }) => stones.kind === kind).map(({ stones }) => stones.count))
  const mesh = new InstancedMesh(stoneGeometry(kind), material as MeshStandardMaterial, most * maxBeds)
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(most * maxBeds * 3), 3)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  return mesh
}

/** A stone about a metre in half width. Turned every way, one shape does for all of a kind. */
function stoneGeometry(kind: StoneKind): BufferGeometry {
  const round = kind === 'glass' || kind === 'bead'
  const broken = kind === 'shard' || kind === 'ice'
  const geometry: BufferGeometry = new IcosahedronGeometry(1, broken ? 1 : 2)
  if (round) return geometry
  geometry.deleteAttribute('uv')
  const place = geometry.getAttribute('position')
  const at = new Vector3()
  for (let i = 0; i < place.count; i += 1) {
    at.fromBufferAttribute(place, i)
    const [x, y, z] = [at.x, at.y, at.z]
    let reach = 1
    if (kind === 'pebble') reach += 0.14 * Math.sin(2.1 * x + 1.3) * Math.cos(1.7 * z - 0.6) + 0.07 * Math.sin(3.3 * y + 2 * x)
    // Thumbprints melted into iron as it fell.
    else if (kind === 'metal') reach += 0.16 * Math.sin(3.4 * x + 1) * Math.sin(3.9 * z + 2) * Math.cos(3.1 * y) - 0.12 * Math.abs(Math.sin(4.7 * x - 3.3 * y + 2.9 * z))
    else {
      // Cut by a few planes, as rock breaks.
      for (const [nx, ny, nz, d] of cuts) {
        const toward = x * nx + y * ny + z * nz
        if (toward > 0) reach = Math.min(reach, d / toward)
      }
      reach *= 1 + 0.05 * Math.sin(7 * x + 5 * y + 9 * z)
    }
    place.setXYZ(i, x * reach, y * reach, z * reach)
  }
  if (broken) {
    geometry.computeVertexNormals()
    return geometry
  }
  geometry.deleteAttribute('normal')
  const smooth = mergeVertices(geometry, 1e-3)
  smooth.computeVertexNormals()
  geometry.dispose()
  return smooth
}

const cuts = ([[0.9, 0.3, 0.3, 0.62], [-0.6, 0.7, 0.4, 0.66], [0.1, -0.9, 0.4, 0.58], [-0.5, -0.2, -0.85, 0.7], [0.4, 0.6, -0.7, 0.72], [-0.8, -0.5, 0.35, 0.78]] as const)
  .map(([x, y, z, d]) => {
    const size = Math.hypot(x, y, z)
    return [x / size, y / size, z / size, d] as const
  })

/** River gravel comes from many rocks upstream. */
const gravel = ['#c9b59e', '#a98a70', '#8b8583', '#d8c6a6', '#a4664b', '#77706d'].map((hex) => new Color(hex))

const dummy = new Object3D()
const matrix = new Matrix4()
const upright = new Vector3(0, 1, 0)

/** Works a bed out. Seeded from its position, so the others stay put when the list changes. */
function makeBed(deposit: Deposit): Bed {
  const { layer, stones } = depositLooks[depositForm(deposit.material)]
  const colour = new Color(materialById(deposit.material)?.colour ?? '#777777')
  // It leans toward the ground it lies on, so a bed is there to find without shining.
  const around = new Float32Array(3)
  groundColor(deposit.x, deposit.z, terrainNormal(deposit.x, deposit.z, terrainTuning), terrainTuning, around, 0, terrainHeight(deposit.x, deposit.z, terrainTuning))
  const ground = new Color().fromArray(around)
  const base = colour.clone().lerp(ground, storeTuning.groundBlends[deposit.material] ?? storeTuning.groundBlend)
  const seed = Math.round(37 * deposit.x + 53 * deposit.z)
  const yaw = hash2(0, 0, seed) * Math.PI
  const cos = Math.cos(yaw)
  const sine = Math.sin(yaw)
  const place = (along: number, across: number) => [deposit.x + along * cos + across * sine, deposit.z - along * sine + across * cos] as const
  /** How far a seam of a vein wanders, metres across, `along` it. */
  const seam = (along: number, side: number) => side * (0.22 + 0.09 * along) + 0.3 * fbm(along + seed, side * 7, 1.6, 2, 31)

  const positions = new Float32Array(layerPoints * 3)
  const normals = new Float32Array(layerPoints * 3)
  const colors = new Float32Array(layerPoints * 3)
  const lay = new Float32Array(layerPoints * 4)
  for (let i = 0; i < columns; i += 1) {
    const u = (i / (columns - 1)) * 2 - 1
    for (let j = 0; j < rows; j += 1) {
      const v = (j / (rows - 1)) * 2 - 1
      const along = u * deposit.radius * 1.1
      let across = v * deposit.radius * 1.1 * layer.wide
      let thick: number
      if (layer.vein) {
        const side = Math.sign(v)
        // Half the rows to each seam; the middle one joins them with nothing.
        const share = side === 0 ? 1 : (Math.abs(v) * 2 - 1)
        across = side === 0 ? 0 : seam(along, side) + share * 0.2
        thick = Math.max(0, 1 - Math.abs(share)) * Math.min(1, (1 - Math.abs(u)) * 3) * (0.75 + 0.5 * fbm(along * 2 + seed, side, 1.1, 2, 37))
      } else {
        const [x, z] = place(along, across)
        thick = Math.max(0, 1 - Math.hypot(u, v) * (1 + 0.45 * fbm(x, z, 2.4, 2, 517)))
        if (Math.max(Math.abs(u), Math.abs(v)) === 1) thick = 0
      }
      const [x, z] = place(along, across)
      const n = i * rows + j
      positions.set([x, terrainHeight(x, z, terrainTuning) + lift + layer.depth * Math.min(1, thick * 1.6) ** 1.3, z], n * 3)
      const normal = terrainNormal(x, z, terrainTuning)
      normals.set([normal.x, normal.y, normal.z], n * 3)
      base.toArray(colors, n * 3)
      lay.set([thick, layer.ripple, along, layer.cover], n * 4)
    }
  }

  const matrices = new Float32Array(stones.count * 16)
  const tints = new Float32Array(stones.count * 3)
  const heights = new Float32Array(stones.count)
  const normal = new Vector3()
  const slope = new Quaternion()
  const tint = new Color()
  for (let k = 0; k < stones.count; k += 1) {
    // Thick in the middle and straggling out, with many small ones for every large one.
    const r = deposit.radius * 0.95 * hash2(k, 1, seed) ** 0.8
    const angle = hash2(k, 2, seed) * Math.PI * 2
    const size = stones.min + (stones.max - stones.min) * hash2(k, 3, seed) ** 3.2
    const along = Math.cos(angle) * r
    const across = layer.vein ? seam(along, k % 2 ? 1 : -1) + (hash2(k, 8, seed) - 0.5) * 0.5 : Math.sin(angle) * r * layer.wide
    const [x, z] = place(along, across)
    const height = size * stones.flat
    const wide = size * (0.8 + 0.5 * hash2(k, 4, seed))
    dummy.rotation.set((hash2(k, 5, seed) - 0.5) * 0.7, hash2(k, 6, seed) * Math.PI * 2, (hash2(k, 7, seed) - 0.5) * 0.7)
    normal.copy(terrainNormal(x, z, terrainTuning))
    dummy.quaternion.premultiply(slope.setFromUnitVectors(upright, normal))
    const round = stones.kind === 'glass' || stones.kind === 'bead'
    dummy.scale.set(round ? size : wide, height, size)
    dummy.position.set(x, terrainHeight(x, z, terrainTuning) + height * (1 - 2 * stones.sunk), z)
    matrix.compose(dummy.position, dummy.quaternion, dummy.scale).toArray(matrices, k * 16)
    heights[k] = 2 * Math.max(height, size)
    tint.copy(base)
    if (deposit.material === 'river-pebbles') tint.lerp(gravel[Math.floor(hash2(k, 9, seed) * gravel.length)], 0.75).lerp(ground, 0.25)
    tint.multiplyScalar(0.75 + 0.45 * hash2(k, 10, seed)).toArray(tints, k * 3)
  }
  return { deposit, positions, normals, colors, lay, kind: stones.kind, stones: matrices, tints, heights }
}
