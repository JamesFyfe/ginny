import { AdditiveBlending, Mesh, MeshBasicMaterial, type Material, type Object3D } from 'three'

/** Dust overlays, rotor blur, lasers and LED glows: they should not stamp a shadow. */
function skipsShadow(material: Material): boolean {
  if (material instanceof MeshBasicMaterial) return true
  if (material.transparent && material.depthWrite === false) return true
  if (material.blending === AdditiveBlending) return true
  return false
}

/** Ginny and Percy cast onto the ground, rocks, and each other, and take shadows on their own bodies. */
export function markCraftShadows(root: Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const materials = (Array.isArray(child.material) ? child.material : [child.material]) as Material[]
    const fx = materials.some(skipsShadow)
    child.castShadow = !fx
    child.receiveShadow = !fx
  })
}
