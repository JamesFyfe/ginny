import { AdditiveBlending, type ColorRepresentation } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { materialOpacity, normalView, positionViewDirection } from 'three/tsl'

/** A glow for a small sphere round a lamp or an arc: bright in the middle, gone at the rim. `opacity` sets its strength. */
export function softGlow(color: ColorRepresentation): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false })
  material.toneMapped = false
  material.fog = false
  const facing = normalView.dot(positionViewDirection).clamp(0, 1)
  material.opacityNode = materialOpacity.mul(facing.mul(facing).mul(facing))
  return material
}
