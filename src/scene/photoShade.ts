import { clamp, float, length, mix, screenSize, screenUV, vec2 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { nightPhotoTuning, type PhotoExposure } from './photo.ts'
import { sharedUniform } from './sharedUniform.ts'

const dark = sharedUniform(0)
const lit = sharedUniform(0)

/**
 * The night exposure of the frame being kept as a photo (PhotoCapture.tsx), or null for a
 * frame that is only seen. It darkens the ground and all on it (PostEffects.tsx), but what
 * is in the sky is lifted by as much, so the stars, planets and moons come out as seen.
 */
export function shadePhoto(exposure: PhotoExposure | null) {
  dark.value = exposure ? 1 - exposure.level : 0
  lit.value = exposure?.lit ? 1 : 0
}

/** What is left of the light at this pixel: the same picture as `darken` in photo.ts, which works on finished colours. */
export function photoLevel(): Node<'float'> {
  const { poolX, poolY, poolInner, poolOuter } = nightPhotoTuning
  const off = screenUV.sub(vec2(poolX, poolY)).mul(vec2(1, screenSize.y.div(screenSize.x)))
  const outside = clamp(length(off).sub(poolInner).div(poolOuter - poolInner), 0, 1)
  return float(1).sub(dark.mul(mix(float(1), outside, lit))).pow(2.2)
}

/** For the colour of anything in the sky: undoes photoLevel. */
export function skyLift(): Node<'float'> {
  return float(1).div(photoLevel())
}
