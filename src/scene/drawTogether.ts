import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DetachedBindMode,
  InstancedMesh,
  InterleavedBufferAttribute,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
  Vector4,
  type Material,
  type Side,
} from 'three'
import { attribute, uniformArray, varying } from 'three/tsl'
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { coatOf, coatPaint, type DustCoat } from './dustCoat.ts'

/**
 * Draws a craft's many small meshes in a few calls. Each call costs the page about the same however
 * small the mesh, and Ginny and Percy are some 200 of them, most of them drawn again for a shadow map.
 *
 * The meshes stay where they are in the scene, moved, hidden and broken off as before, but are not
 * drawn themselves. Their shapes are joined into one mesh per paint, and every part of it follows the
 * mesh it came from as a bone would. Paints that are only a colour, a roughness and a metalness share
 * one call, reading theirs from a list kept up with the real paints. One more shape casts the shadow.
 * A mesh whose paint or shape is changed goes back to drawing itself.
 */
export type DrawnTogether = {
  /** Each frame, once the craft has moved. */
  follow: () => void
  dispose: () => void
}

type Options = {
  /** The craft's own layer, and the one only its shadow map sees (shadowLayers). */
  layer: number
  shadowLayer: number
  /** Metres its parts may reach past where they are now, or null if they may go anywhere. */
  reach: number | null
}

/** Paints one call can hold, and the step in the number of parts: a new number of either is a new shader. */
const paletteSize = 32
const boneStep = 64

type Source = {
  mesh: Mesh
  material: Material
  geometry: BufferGeometry
  versions: number
  /** The places among the bones of what it follows: itself, or a skinned mesh's own bones in their order. */
  bones: number[]
  /** What to give back. */
  layers: number
  casts: boolean
  /** Whether it is drawn by a joined mesh, and not only its shadow. */
  drawn: boolean
}

/** Something a part of the joined shape follows, and what undoes where it was when they were joined. */
type Follow = { source: Source; node: Object3D; undo: Matrix4 }

/** Follows the meshes relative to the craft, since places on the map are too far out for the graphics card's precision. */
class PartSkeleton extends Skeleton {
  readonly root: Object3D
  readonly follows: readonly Follow[]
  readonly given = new Set<Source>()

  constructor(root: Object3D, follows: readonly Follow[]) {
    const size = Math.ceil(follows.length / boneStep) * boneStep
    super(new Array(size).fill(null), Array.from({ length: size }, () => new Matrix4()))
    this.root = root
    this.follows = follows
  }

  /** The renderer calls this as it draws, once everything is in its place. */
  update() {
    const { root, follows, given, boneMatrices } = this
    if (!boneMatrices) return
    toRoot.copy(root.matrixWorld).invert()
    follows.forEach(({ source, node, undo }, index) => {
      const at = index * 16
      if (given.has(source) || !shows(source.mesh, root)) {
        // All of it shrinks to a point.
        boneMatrices.fill(0, at, at + 16)
        boneMatrices[at + 15] = 1
      } else moved.multiplyMatrices(toRoot, node.matrixWorld).multiply(undo).toArray(boneMatrices, at)
    })
  }
}

const toRoot = new Matrix4()
const moved = new Matrix4()
const linear = new Color()

/** Whether it and all it hangs from are visible. What the whole craft hangs from hides the joined meshes too. */
function shows(mesh: Object3D, root: Object3D): boolean {
  for (let node: Object3D | null = mesh; node && node !== root; node = node.parent) if (!node.visible) return false
  return true
}

/** Goes up when any of the shape's numbers are written again. */
function versionsOf(geometry: BufferGeometry): number {
  let sum = geometry.index?.version ?? 0
  for (const name in geometry.attributes) {
    const from = geometry.attributes[name]
    sum += from instanceof InterleavedBufferAttribute ? from.data.version : from.version
  }
  return sum
}

/** A paint that is only its colour, roughness and metalness, on one or both sides. */
export function isPlain(material: Material): material is MeshStandardMaterial {
  if (material.type !== 'MeshStandardMaterial') return false
  const paint = material as MeshStandardMaterial
  for (const value of Object.values(paint)) if (value?.isTexture) return false
  const nodes = paint as unknown as { colorNode?: unknown; normalNode?: unknown; emissiveNode?: unknown; positionNode?: unknown }
  if (nodes.colorNode && !coatOf(paint)) return false
  // The glow that comes with the coat is put back with it (coatPaint).
  if (nodes.emissiveNode && nodes.emissiveNode !== coatOf(paint)?.glow) return false
  if (nodes.normalNode || nodes.positionNode) return false
  return !paint.transparent && !paint.vertexColors && !paint.flatShading && !paint.wireframe && !paint.polygonOffset
    && paint.depthWrite && paint.depthTest && paint.visible && paint.alphaTest === 0 && paint.opacity === 1 && paint.emissive.getHex() === 0
}

type Plain = { material: MeshStandardNodeMaterial; colours: Vector4[]; metals: Vector4[] }

/** One for each coat of dust and side, kept: fitting an upgrade joins Ginny up again, and a new one would be a new shader. */
const plains = new WeakMap<object, Map<string, Plain>>()
const noCoat = {}

function plainFor(coat: DustCoat | undefined, side: Side, layer: number): Plain {
  const known = plains.get(coat ?? noCoat) ?? new Map<string, Plain>()
  plains.set(coat ?? noCoat, known)
  const key = `${side} ${layer}`
  const found = known.get(key)
  if (found) return found
  const colours = Array.from({ length: paletteSize }, () => new Vector4())
  const metals = Array.from({ length: paletteSize }, () => new Vector4())
  const index = attribute<'float'>('paint', 'float').add(0.5).toInt()
  const colour = varying(uniformArray<'vec4'>(colours, 'vec4').element(index)) as unknown as Node<'vec4'>
  const metal = varying(uniformArray<'vec4'>(metals, 'vec4').element(index)) as unknown as Node<'vec4'>
  const material = new MeshStandardNodeMaterial({ side })
  material.name = 'plain_paints'
  if (coat) coatPaint(material, coat, colour.rgb, colour.a, metal.x)
  else {
    material.colorNode = colour.rgb
    material.roughnessNode = colour.a
    material.metalnessNode = metal.x
  }
  const plain = { material, colours, metals }
  known.set(key, plain)
  return plain
}

/** Shadow maps draw the far side of a one-sided paint and both of a two-sided one, going by the paint's own side. */
const castMaterials = new Map<Side, MeshBasicMaterial>()

function castMaterial(side: Side): MeshBasicMaterial {
  const known = castMaterials.get(side)
  if (known) return known
  const made = new MeshBasicMaterial({ side })
  castMaterials.set(side, made)
  return made
}

/** Its shape in the craft's frame as it is now, each corner on its bone. */
function shapeOf(source: Source, places: readonly Matrix4[], names: readonly string[], paint: number | null): BufferGeometry {
  const from = source.geometry
  const count = from.getAttribute('position').count
  const boneAt = source.mesh instanceof SkinnedMesh ? from.getAttribute('skinIndex') : null
  const normal = new Matrix3()
  const shape = new BufferGeometry()
  const boneOf = (i: number) => source.bones[boneAt ? boneAt.getX(i) : 0]
  for (const name of names) {
    // The files pack theirs together as small whole numbers.
    const packed = from.getAttribute(name)
    const { itemSize } = packed
    const values = new Float32Array(count * itemSize)
    let last = -1
    for (let i = 0; i < count; i += 1) {
      for (let k = 0; k < itemSize; k += 1) values[i * itemSize + k] = packed.getComponent(i, k)
      if (name !== 'position' && name !== 'normal') continue
      const bone = boneOf(i)
      point.fromArray(values, i * 3)
      if (name === 'position') point.applyMatrix4(places[bone])
      else {
        if (bone !== last) normal.getNormalMatrix(places[bone])
        last = bone
        point.applyMatrix3(normal).normalize()
      }
      point.toArray(values, i * 3)
    }
    shape.setAttribute(name, new BufferAttribute(values, itemSize))
  }
  shape.setIndex(from.index ? Array.from(from.index.array) : Array.from({ length: count }, (_, i) => i))
  const bones = new Uint16Array(count * 4)
  const weights = new Float32Array(count * 4)
  for (let i = 0; i < count; i += 1) {
    bones[i * 4] = boneOf(i)
    weights[i * 4] = 1
  }
  shape.setAttribute('skinIndex', new BufferAttribute(bones, 4))
  shape.setAttribute('skinWeight', new BufferAttribute(weights, 4))
  if (paint !== null) shape.setAttribute('paint', new BufferAttribute(new Float32Array(count).fill(paint), 1))
  return shape
}

const point = new Vector3()

/** Whether every corner of a skinned mesh follows a single bone, as Percy's running gear does (roverChassis.ts). */
function oneBoneEach(geometry: BufferGeometry): boolean {
  const weight = geometry.getAttribute('skinWeight')
  for (let i = 0; i < weight.count; i += 1) if (weight.getX(i) !== 1) return false
  return true
}

/** After markCraftShadows, which says what is drawn where. */
export function drawTogether(root: Object3D, { layer, shadowLayer, reach }: Options): DrawnTogether {
  root.updateWorldMatrix(true, true)
  const mask = 1 << layer
  const sources: Source[] = []
  const follows: Follow[] = []
  /** For each bone, from its mesh's corners to the craft's frame as they are now. */
  const places: Matrix4[] = []
  const inverse = new Matrix4().copy(root.matrixWorld).invert()
  root.traverse((child) => {
    if (!(child instanceof Mesh) || child instanceof InstancedMesh) return
    const material = child.material as Material | Material[]
    const geometry = child.geometry as BufferGeometry
    if (child.layers.mask !== mask || Array.isArray(material) || material.transparent || child.renderOrder !== 0) return
    if (!child.receiveShadow || !child.castShadow) return
    if (!geometry.hasAttribute('normal') || Object.keys(geometry.morphAttributes).length > 0) return
    const skinned = child instanceof SkinnedMesh ? child : null
    if (skinned && !oneBoneEach(geometry)) return
    const nodes: Object3D[] = skinned ? skinned.skeleton.bones : [child]
    const here = nodes.map((node) => new Matrix4().multiplyMatrices(inverse, node.matrixWorld))
    // A mirrored one would come out inside out, and one scaled away to nothing has no way back.
    if (here.some((place) => !(place.determinant() > 1e-15))) return
    const source: Source = { mesh: child, material, geometry, versions: versionsOf(geometry), bones: [], layers: mask, casts: true, drawn: false }
    here.forEach((place, i) => {
      source.bones.push(follows.length)
      follows.push({ source, node: nodes[i], undo: place.clone().invert() })
      places.push(skinned ? place.multiply(skinned.skeleton.boneInverses[i]).multiply(skinned.bindMatrix) : place)
    })
    sources.push(source)
  })

  const skeleton = new PartSkeleton(root, follows)
  const sphere = new Sphere()
  const joined: SkinnedMesh[] = []
  const add = (shapes: BufferGeometry[], material: Material, name: string) => {
    const geometry = mergeGeometries(shapes)
    for (const shape of shapes) shape.dispose()
    const mesh = new SkinnedMesh(geometry, material)
    mesh.name = name
    mesh.bindMode = DetachedBindMode
    mesh.bind(skeleton, new Matrix4())
    mesh.frustumCulled = reach !== null
    mesh.boundingSphere = sphere
    root.add(mesh)
    joined.push(mesh)
    return mesh
  }

  // One group for each paint, or for the plain ones that take the same dust.
  type Joined = { material: Material; plain: Plain | null; paints: MeshStandardMaterial[]; members: Source[]; names: string[] }
  const groups = new Map<string, Joined>()
  for (const source of sources) {
    const { material, geometry } = source
    let key: string
    let plain: Plain | null = null
    const names = ['position', 'normal']
    if (isPlain(material)) {
      const coat = coatOf(material)
      plain = plainFor(coat, material.side, layer)
      key = plain.material.uuid
      const full = groups.get(key)
      if (full && !full.paints.includes(material) && full.paints.length >= paletteSize) continue
    } else {
      for (const name in geometry.attributes) if (!names.includes(name) && !name.startsWith('skin')) names.push(name)
      names.sort()
      key = `${material.uuid} ${names.join()}`
    }
    const group = groups.get(key) ?? { material: plain?.material ?? material, plain, paints: [], members: [], names }
    groups.set(key, group)
    if (plain && !group.paints.includes(material as MeshStandardMaterial)) group.paints.push(material as MeshStandardMaterial)
    group.members.push(source)
  }
  for (const group of groups.values()) {
    if (group.members.length < 2) continue
    const shapes = group.members.map((source) =>
      shapeOf(source, places, group.names, group.plain ? group.paints.indexOf(source.material as MeshStandardMaterial) : null),
    )
    const mesh = add(shapes, group.material, `together_${group.material.name}`)
    mesh.layers.set(layer)
    mesh.receiveShadow = true
    for (const source of group.members) source.drawn = true
  }

  const casters = new Map<Side, Source[]>()
  for (const source of sources) casters.set(source.material.side, [...(casters.get(source.material.side) ?? []), source])
  for (const [side, members] of casters) {
    const mesh = add(members.map((source) => shapeOf(source, places, ['position'], null)), castMaterial(side), 'together_shadow')
    mesh.layers.set(shadowLayer)
    mesh.castShadow = true
  }

  if (reach !== null && joined.length > 0) {
    for (const mesh of joined) {
      mesh.geometry.computeBoundingSphere()
      sphere.union(mesh.geometry.boundingSphere!)
    }
    sphere.radius += reach
  }
  for (const source of sources) {
    source.mesh.castShadow = false
    if (source.drawn) source.mesh.layers.disableAll()
  }

  const giveBack = (source: Source) => {
    skeleton.given.add(source)
    source.mesh.layers.mask = source.layers
    source.mesh.castShadow = source.casts
  }
  const repaint = () => {
    for (const { plain, paints } of groups.values()) {
      if (!plain) continue
      paints.forEach((paint, index) => {
        linear.copy(paint.color)
        plain.colours[index].set(linear.r, linear.g, linear.b, paint.roughness)
        plain.metals[index].x = paint.metalness
      })
    }
  }
  repaint()

  return {
    follow() {
      repaint()
      for (const source of sources) {
        const { mesh, geometry } = source
        if (skeleton.given.has(source)) continue
        if (mesh.material !== source.material || mesh.geometry !== geometry || versionsOf(geometry) !== source.versions) giveBack(source)
      }
    },
    dispose() {
      for (const source of sources) giveBack(source)
      for (const mesh of joined) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
      }
    },
  }
}
