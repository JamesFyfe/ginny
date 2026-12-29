import { BoxGeometry, BufferAttribute, DataTexture, DoubleSide, FrontSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, SkinnedMesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { markCraftShadows } from './craftShadows.ts'
import { drawTogether, isPlain } from './drawTogether.ts'

const layers = { layer: 7, shadowLayer: 8, reach: 1 }
const seen = 1 << layers.layer

function box(material: MeshStandardMaterial | MeshBasicMaterial, x: number, parent: Object3D) {
  const mesh = new Mesh(new BoxGeometry(1, 2, 3), material)
  mesh.position.set(x, 0.5, 0)
  mesh.rotation.set(0.3, x, 0.1)
  mesh.scale.set(1, 1 + x / 10, 1)
  parent.add(mesh)
  return mesh
}

function meshes(root: Object3D, mask: number): Mesh[] {
  const out: Mesh[] = []
  root.traverse((child) => {
    if (child instanceof Mesh && (child.layers.mask & mask) !== 0) out.push(child)
  })
  return out
}

const bone = new Matrix4()

/** Every corner that is drawn, in the world, whichever mesh draws it. */
function corners(list: Mesh[], scene: Object3D): string[] {
  scene.updateMatrixWorld(true)
  const at = new Vector3()
  return list.flatMap((mesh) => {
    if (mesh instanceof SkinnedMesh) mesh.skeleton.update()
    const { index, attributes } = mesh.geometry
    return Array.from({ length: index!.count }, (_, i) => {
      const vertex = index!.getX(i)
      const p = at.fromBufferAttribute(attributes.position as BufferAttribute, vertex)
      if (mesh instanceof SkinnedMesh) p.applyMatrix4(bone.fromArray(mesh.skeleton.boneMatrices!, attributes.skinIndex.getX(vertex) * 16))
      return p.applyMatrix4(mesh.matrixWorld).toArray().map((v) => (Math.round(v * 1e3) / 1e3 + 0).toFixed(3)).join()
    })
  }).sort()
}

/** A craft far out on the map with an arm that moves, three plain paints, a textured one and glass. */
function craft() {
  const scene = new Group()
  const root = new Group()
  root.position.set(1200, 1, -900)
  root.rotation.y = 0.7
  scene.add(root)
  const arm = new Group()
  arm.position.set(0, 3, 0)
  root.add(arm)
  const red = new MeshStandardMaterial({ side: DoubleSide, color: 'red' })
  const grey = new MeshStandardMaterial({ side: DoubleSide, color: 'grey', roughness: 0.3 })
  const front = new MeshStandardMaterial({ side: FrontSide, color: 'blue' })
  const printed = new MeshStandardMaterial({ side: DoubleSide, map: new DataTexture(new Uint8Array(4), 1, 1) })
  const glass = new MeshStandardMaterial({ side: DoubleSide, transparent: true, depthWrite: false })
  const parts = [red, grey, printed, front].flatMap((paint, i) => [box(paint, i, root), box(paint, i, arm)])
  const pane = box(glass, 5, root)
  scene.updateMatrixWorld(true)
  markCraftShadows(root, layers.layer)
  return { scene, root, arm, red, parts, pane }
}

/** The same craft drawn both ways, changed by `change`. */
function both(change: (made: ReturnType<typeof craft>) => void) {
  const plain = craft()
  const joined = craft()
  const drawn = drawTogether(joined.root, layers)
  for (const made of [plain, joined]) change(made)
  drawn.follow()
  const solid = (made: ReturnType<typeof craft>, mask: number) => {
    const list = meshes(made.scene, mask)
    made.scene.updateMatrixWorld(true)
    return list.filter((mesh) => {
      for (let node: Object3D | null = mesh; node; node = node.parent) if (!node.visible) return false
      return true
    })
  }
  return { plain, joined, drawn, solid }
}

/** What the hidden parts of a joined mesh shrink to. */
const away = (list: string[], root: Object3D) => {
  const nowhere = new Vector3().applyMatrix4(root.matrixWorld).toArray().map((v) => (Math.round(v * 1e3) / 1e3 + 0).toFixed(3)).join()
  return list.filter((corner) => corner !== nowhere)
}

describe('drawing a craft together', () => {
  it('draws the same corners in one call for each kind of paint', () => {
    const { plain, joined, solid } = both(() => {})
    expect(corners(solid(joined, seen), joined.scene)).toEqual(corners(solid(plain, seen), plain.scene))
    // The two-sided plain paints, the one-sided one and the printed one.
    expect(solid(joined, seen)).toHaveLength(3)
  })

  it('follows parts as they move, hide, and break off into the world', () => {
    const { plain, joined, solid } = both(({ scene, root, arm, parts }) => {
      arm.rotation.set(0.2, 1.1, 0)
      root.position.x += 40
      parts[0].visible = false
      scene.updateMatrixWorld(true)
      scene.attach(parts[4])
      parts[4].position.y += 9
    })
    expect(away(corners(solid(joined, seen), joined.scene), joined.root)).toEqual(corners(solid(plain, seen), plain.scene))
  })

  it('casts the shadow of all of it in one shape for each side of the paints', () => {
    const { plain, joined, solid } = both(({ arm }) => arm.rotation.set(0.5, 0, 0))
    const mask = seen | (1 << layers.shadowLayer)
    const casting = (made: ReturnType<typeof craft>) => solid(made, mask).filter((mesh) => mesh.castShadow)
    expect(corners(casting(joined), joined.scene)).toEqual(corners(casting(plain), plain.scene))
    expect(casting(joined)).toHaveLength(2)
    expect(casting(joined).every((mesh) => mesh.layers.mask === 1 << layers.shadowLayer)).toBe(true)
  })

  it('gives a mesh back once its paint or its shape is changed, and everything when it is taken apart', () => {
    const { plain, joined, drawn, solid } = both(({ parts }) => {
      parts[0].material = new MeshStandardMaterial({ color: 'white' })
      const position = parts[2].geometry.getAttribute('position') as BufferAttribute
      position.setX(0, 4)
      position.needsUpdate = true
    })
    for (const index of [0, 2]) {
      expect(joined.parts[index].layers.mask).toBe(seen)
      expect(joined.parts[index].castShadow).toBe(true)
    }
    expect(joined.parts[1].layers.mask).toBe(0)
    expect(away(corners(solid(joined, seen), joined.scene), joined.root)).toEqual(corners(solid(plain, seen), plain.scene))
    drawn.dispose()
    expect(meshes(joined.scene, ~0)).toHaveLength(9)
    expect(joined.parts.every((mesh) => mesh.layers.mask === seen && mesh.castShadow)).toBe(true)
  })

  it('shares a call only between paints with nothing else to them', () => {
    expect(isPlain(new MeshStandardMaterial())).toBe(true)
    expect(isPlain(new MeshStandardMaterial({ map: new DataTexture(new Uint8Array(4), 1, 1) }))).toBe(false)
    expect(isPlain(new MeshStandardMaterial({ emissive: 'red' }))).toBe(false)
    expect(isPlain(new MeshStandardMaterial({ vertexColors: true }))).toBe(false)
    expect(isPlain(new MeshBasicMaterial())).toBe(false)
  })
})
