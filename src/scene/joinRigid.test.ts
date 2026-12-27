import { BoxGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { castJoined, heldObjects, joinRigid, shadowShapes } from './joinRigid.ts'
import { markCraftShadows } from './craftShadows.ts'

const paint = () => new MeshStandardMaterial({ side: DoubleSide })

function box(material: MeshStandardMaterial, x: number, parent: Object3D) {
  const mesh = new Mesh(new BoxGeometry(1, 2, 3), material)
  mesh.position.set(x, 0.5, 0)
  mesh.rotation.set(0.3, x, 0.1)
  mesh.scale.set(1, 1 + x / 10, 1)
  parent.add(mesh)
  return mesh
}

function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = []
  root.traverse((child) => {
    if (child instanceof Mesh) out.push(child)
  })
  return out
}

/** Every drawn corner in the world, with its normal, in an order that does not depend on the meshes. */
function corners(list: Mesh[]): string[] {
  const at = new Vector3()
  return list.flatMap((mesh) => {
    mesh.updateWorldMatrix(true, false)
    const { index } = mesh.geometry
    return Array.from({ length: index!.count }, (_, i) => {
      const vertex = index!.getX(i)
      const p = at.fromBufferAttribute(mesh.geometry.getAttribute('position'), vertex).applyMatrix4(mesh.matrixWorld)
      return p.toArray().map((v) => (Math.round(v * 1e4) / 1e4 + 0).toFixed(4)).join()
    })
  }).sort()
}

/** A body with an arm that moves, two paints, and glass. */
function model() {
  const root = new Group()
  root.position.set(5, 1, -3)
  root.rotation.y = 0.7
  const red = paint()
  const grey = paint()
  const glass = new MeshStandardMaterial({ side: DoubleSide, transparent: true, depthWrite: false })
  const holder = new Group()
  holder.rotation.z = 0.4
  root.add(holder)
  const arm = new Group()
  arm.position.set(0, 3, 0)
  root.add(arm)
  for (const x of [0, 1, 2]) {
    box(red, x, root)
    box(grey, x, holder)
    box(red, x, arm)
  }
  box(glass, 4, root)
  box(glass, 5, root)
  return { root, arm, red, grey, glass }
}

describe('joining rigid parts', () => {
  it('draws the same corners in fewer meshes, one per part and paint', () => {
    const { root, arm } = model()
    const before = corners(meshes(root))
    joinRigid(root, new Set([arm]))
    expect(corners(meshes(root))).toEqual(before)
    // Red and grey on the body, red on the arm, and the two panes.
    expect(meshes(root)).toHaveLength(5)
  })

  it('lets the parts the rig holds go on moving', () => {
    const { root, arm } = model()
    joinRigid(root, new Set([arm]))
    const plain = model()
    for (const each of [arm, plain.arm]) each.rotation.set(0.2, 1.1, 0)
    expect(corners(meshes(root))).toEqual(corners(meshes(plain.root)))
  })

  it('leaves held meshes, meshes with children and hidden parts alone', () => {
    const { root, red } = model()
    const lamp = box(red, 7, root)
    const carrier = box(red, 8, root)
    carrier.add(new Object3D())
    const rack = new Group()
    rack.visible = false
    root.add(rack)
    box(red, 1, rack)
    box(red, 2, rack)
    joinRigid(root, new Set([lamp]))
    expect(lamp.parent).toBe(root)
    expect(carrier.parent).toBe(root)
    expect(meshes(rack)).toHaveLength(1)
  })

  it('finds what a rig holds, however deep, without looking inside the model', () => {
    const { root, arm } = model()
    expect(heldObjects({ root, joints: [{ node: arm, angles: new Float32Array(4) }], none: null })).toEqual(new Set([root, arm]))
  })

  it('casts each part in one shape, seen only by the shadow map', () => {
    const { root, arm } = model()
    const held = new Set<Object3D>([arm])
    const solid = corners(meshes(root).filter((mesh) => !(mesh.material as MeshStandardMaterial).transparent))
    joinRigid(root, held)
    const shadows = shadowShapes(root, held)
    // As it is marked again whenever Percy mounts.
    for (let i = 0; i < 2; i += 1) {
      markCraftShadows(root, 7)
      castJoined(shadows, 8)
    }
    const casting = meshes(root).filter((mesh) => mesh.castShadow)
    // The arm is one mesh by now, and casts for itself.
    expect(casting).toHaveLength(2)
    expect(corners(casting)).toEqual(solid)
    expect(shadows.shapes.map((shape) => shape.layers.mask)).toEqual([1 << 8])
  })
})
