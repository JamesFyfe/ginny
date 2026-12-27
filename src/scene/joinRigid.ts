import { BufferGeometry, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Object3D, SkinnedMesh, type Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Percy's model is some 250 small meshes, and each one costs the page a draw call for the view
 * and another for its shadow map, which is most of a frame's work. Nearly all of them never move
 * against each other, so they are joined once the rig is set up: one mesh per paint for each part that
 * moves, and one plain shape per moving part to cast its shadow.
 */

const relative = new Matrix4()

/** Every object a rig keeps hold of: what it may move, hide or repaint. Anything else is rigid. */
export function heldObjects(rig: object): Set<Object3D> {
  const held = new Set<Object3D>()
  const seen = new Set<object>()
  const look = (value: unknown) => {
    if (typeof value !== 'object' || value === null || seen.has(value)) return
    seen.add(value)
    if (value instanceof Object3D) held.add(value)
    else if (ArrayBuffer.isView(value)) return
    else for (const inner of Object.values(value)) look(inner)
  }
  look(rig)
  return held
}

/** Calls `found` with each mesh under `root` and the moving part it rides on. Whatever is hidden or held counts as a part of its own. */
function eachMesh(root: Object3D, held: ReadonlySet<Object3D>, found: (mesh: Mesh, part: Object3D) => void) {
  const walk = (node: Object3D, above: Object3D) => {
    const part = node === root || held.has(node) || !node.visible ? node : above
    if (node instanceof Mesh && !(node instanceof SkinnedMesh)) found(node, part)
    for (const child of node.children) walk(child, part)
  }
  walk(root, root)
}

/** The mesh's shape in its part's frame, with only these attributes, or null if they are not all there. */
function shapeIn(part: Object3D, mesh: Mesh, names: readonly string[]): BufferGeometry | null {
  const source = mesh.geometry as BufferGeometry
  if (!source.index || names.some((name) => !source.hasAttribute(name))) return null
  relative.copy(part.matrixWorld).invert().multiply(mesh.matrixWorld)
  // A mirrored part would come out inside out.
  if (relative.determinant() <= 0) return null
  const shape = new BufferGeometry()
  for (const name of names) shape.setAttribute(name, source.getAttribute(name).clone())
  shape.setIndex(source.index)
  return shape.applyMatrix4(relative)
}

function group<K, V>(groups: Map<K, V[]>, key: K, value: V) {
  const list = groups.get(key)
  if (list) list.push(value)
  else groups.set(key, [value])
}

/**
 * Joins the meshes that share a part and a paint. See-through ones stay as they are, since they
 * are drawn in order of distance, and so do meshes that carry others.
 */
export function joinRigid(root: Object3D, held: ReadonlySet<Object3D>): void {
  root.updateMatrixWorld(true)
  const parts = new Map<Object3D, Map<string, Mesh[]>>()
  eachMesh(root, held, (mesh, part) => {
    if (mesh === part || mesh.children.length > 0 || Array.isArray(mesh.material) || mesh.material.transparent) return
    const paints = parts.get(part) ?? new Map<string, Mesh[]>()
    parts.set(part, paints)
    group(paints, `${(mesh.material as Material).uuid} ${mesh.geometry.hasAttribute('uv')}`, mesh)
  })
  for (const [part, paints] of parts) {
    for (const meshes of paints.values()) {
      if (meshes.length < 2) continue
      const names = meshes[0].geometry.hasAttribute('uv') ? ['position', 'normal', 'uv'] : ['position', 'normal']
      const shapes = meshes.map((mesh) => shapeIn(part, mesh, names))
      if (shapes.includes(null)) continue
      const joined = new Mesh(mergeGeometries(shapes as BufferGeometry[]), meshes[0].material)
      joined.name = `${part.name}_joined`
      for (const mesh of meshes) mesh.removeFromParent()
      part.add(joined)
      joined.updateMatrixWorld(true)
    }
  }
}

/** Shapes that only cast shadows, and the meshes they cast for. */
export type ShadowShapes = { shapes: Mesh[]; covered: Mesh[] }

/** The shadow maps draw both sides of these, as they do the model's own paints. */
const castMaterial = new MeshBasicMaterial({ side: DoubleSide })

/** One shape for the shadow of each part, for `castJoined`. A lone mesh casts its own. */
export function shadowShapes(root: Object3D, held: ReadonlySet<Object3D>): ShadowShapes {
  root.updateMatrixWorld(true)
  const parts = new Map<Object3D, Mesh[]>()
  eachMesh(root, held, (mesh, part) => {
    const material = mesh.material as Material | Material[]
    if (Array.isArray(material) || material.transparent || material instanceof MeshBasicMaterial || material.side !== DoubleSide) return
    group(parts, part, mesh)
  })
  const out: ShadowShapes = { shapes: [], covered: [] }
  for (const [part, meshes] of parts) {
    if (meshes.length < 2) continue
    const shapes = meshes.map((mesh) => shapeIn(part, mesh, ['position']))
    if (shapes.includes(null)) continue
    const shape = new Mesh(mergeGeometries(shapes as BufferGeometry[]), castMaterial)
    shape.name = `${part.name}_shadow`
    part.add(shape)
    shape.updateMatrixWorld(true)
    out.shapes.push(shape)
    out.covered.push(...meshes)
  }
  return out
}

/** After markCraftShadows: the shapes cast instead of the meshes they stand for. Only a camera that sees `layer` draws them. */
export function castJoined({ shapes, covered }: ShadowShapes, layer: number): void {
  for (const mesh of covered) mesh.castShadow = false
  for (const shape of shapes) {
    shape.castShadow = true
    shape.receiveShadow = false
    shape.layers.set(layer)
  }
}
