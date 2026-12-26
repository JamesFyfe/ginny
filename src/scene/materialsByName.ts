import { Mesh, type Material, type Object3D } from 'three'

/** A model's materials by name, so parts of ours can wear the craft's own paint and metals. */
export function materialsByName(root: Object3D): Map<string, Material> {
  const found = new Map<string, Material>()
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const list = Array.isArray(child.material) ? child.material : [child.material]
    for (const material of list as Material[]) if (material.name && !found.has(material.name)) found.set(material.name, material)
  })
  return found
}
