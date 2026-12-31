import { Fn, exp, float, max, mix, smoothstep, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { exposureTuning } from '../config/graphics.ts'

/**
 * Rolls highlights off toward white above `knee`, leaving everything darker as it
 * was painted. Hue is kept (the brightest channel sets the scale), and very bright
 * light such as the sun's disc fades to white.
 */
export const softShoulder = Fn(([color]: [Node<'vec3'>]) => {
  const { knee, whiteAt } = exposureTuning
  const exposed = color.mul(exposureTuning.exposure)
  const peak = max(exposed.x, max(exposed.y, exposed.z)).max(1e-5)
  const over = peak.sub(knee).max(0)
  const mapped = float(knee).add(float(1 - knee).mul(float(1).sub(exp(over.div(-(1 - knee))))))
  const scaled = exposed.mul(mapped.div(peak).min(1))
  return mix(scaled, vec3(mapped), smoothstep(1, whiteAt, peak))
})
