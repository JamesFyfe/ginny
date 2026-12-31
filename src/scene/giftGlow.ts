import { materialEmissive, normalView, positionViewDirection, positionWorld, sin, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { sharedUniform } from './sharedUniform.ts'

/** How strongly Ginny glows green in the game: nothing until the gift (config/gift.ts). Drone.tsx sets it. */
export const giftGlow = sharedUniform(0)

const green = vec3(0.07, 1, 0.38)

/**
 * The green in Ginny's paint: faint face on, bright along the edges, with slow bands climbing
 * through it, by `height` in metres. Added to whatever a paint gives off already.
 */
export function glowing(amount: Node<'float'>, time: Node<'float'>, height: Node<'float'> = positionWorld.y): Node<'vec3'> {
  const edge = normalView.dot(positionViewDirection).clamp().oneMinus()
  const bands = sin(height.mul(26).sub(time.mul(2.1))).mul(0.5).add(0.5).pow(4)
  const strength = edge.pow(2.4).mul(1.7).add(0.16).add(bands.mul(0.16))
  return (materialEmissive as Node<'vec3'>).add(green.mul(strength).mul(amount))
}
