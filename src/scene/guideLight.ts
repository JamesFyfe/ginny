import { Group, SpotLight, Vector3 } from 'three'
import { Fn, float, positionWorld, smoothstep, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { guideLightTuning as tuning } from '../config/guideLight.ts'
import { roverPadTuning } from '../config/rover.ts'
import { guideShine } from '../game/guideLight.ts'
import { approach } from '../game/motion.ts'
import { fromRoverFrame, type RoverBody } from '../game/roverPad.ts'
import { quatRotate } from '../game/quat.ts'
import { airLight } from './airLight.ts'
import { roverLive } from './roverRig.ts'
import { sharedUniform } from './sharedUniform.ts'

/** The light's own point: above her feet, where the cone narrows to nothing. Its light starts under her body. */
const apex = tuning.footprint / tuning.spread
/** The cone runs a little past the circle, so its own soft edge stays clear of the rim. */
const margin = 1.1

const at = sharedUniform(new Vector3())
const padAt = sharedUniform(new Vector3())
const padUp = sharedUniform(new Vector3(0, 1, 0))
/** 0 while the pad is not there to throw a shadow. */
const padRadius = sharedUniform(0)

/** The circle's pattern where the light lands. The light casts no shadow map, so the pad's shadow is worked out here. */
const pattern = Fn((): Node<'vec3'> => {
  const from = positionWorld.sub(at)
  const down = from.y.negate().max(0.01)
  const out = from.xz.length().div(down.mul(tuning.spread))
  const edge = (radius: number) => smoothstep(radius - tuning.soft, radius + tuning.soft, out)
  const inside = float(1).sub(edge(1 - tuning.soft))
  const dot = float(1).sub(edge(tuning.dot))
  const circle = edge(tuning.rim).max(dot).mul(1 - tuning.fill).add(tuning.fill).mul(inside)
  // Nothing above her feet: the lamps are under her.
  const below = smoothstep(apex - 0.1, apex - 0.04, down)
  // Under the open pad, whatever the ray to it crossed the cloth.
  const over = at.sub(padAt).dot(padUp)
  const under = positionWorld.sub(padAt).dot(padUp)
  const crossing = at.add(from.mul(over.div(over.sub(under).max(0.01)))).sub(padAt).length()
  const shaded = over.greaterThan(0).and(under.lessThan(-0.05)).and(crossing.lessThan(padRadius))
  return vec3(circle.mul(below).mul(shaded.select(float(0), float(1))))
})

export type GuideCraft = { position: { x: number; y: number; z: number }; airborne: boolean; crashed: boolean; agl: number; speed: number }

/**
 * Ginny's guide light (guideLightTuning): a real light, so the circle lies over the pad, Percy, rocks
 * and slopes as they are. Always fitted; the landing light on L is the upgrade.
 */
export function createGuideLight() {
  const light = new SpotLight(tuning.color, 0, tuning.reach, Math.atan(tuning.spread * margin), 0.02, 0)
  // The pattern runs from right under her feet.
  light.shadow.camera.near = 0.05
  // The renderer reads this on spot lights; the types do not list it.
  ;(light as SpotLight & { colorNode: typeof pattern }).colorNode = pattern
  // It stays in the scene at zero when off: adding and removing a light recompiles every material.
  const group = new Group()
  group.add(light, light.target)
  let shine = 0

  return {
    group,
    /** Each frame, after Ginny and Percy are placed. `shown` is false while her own camera has the view: it would be in the pictures. */
    update(craft: GuideCraft, rover: RoverBody | null, shown: boolean, dt: number) {
      const goal = shown ? guideShine(craft) : 0
      shine = shown ? shine + (goal - shine) * approach(tuning.ease, dt) : 0
      if (goal === 0 && shine < 0.004) shine = 0
      const daylight = Math.min(1, airLight.sky.value.g)
      light.intensity = shine * (tuning.night + (tuning.day - tuning.night) * daylight)
      if (shine === 0) return
      const { x, y, z } = craft.position
      light.position.set(x, y + apex, z)
      light.target.position.set(x, y, z)
      at.value.copy(light.position)
      const open = rover != null && roverLive.padShare >= 1
      padRadius.value = open ? roverPadTuning.clothRadius : 0
      if (!open) return
      padAt.value.copy(fromRoverFrame(rover, roverPadTuning))
      padUp.value.copy(quatRotate(rover.orientation, { x: 0, y: 1, z: 0 }))
    },
    dispose() {
      light.dispose()
    },
  }
}
