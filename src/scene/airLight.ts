import { Color, Vector3 } from 'three'
import { normalize, smoothstep } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { timeTuning } from '../config/time.ts'
import { skyAt, type SkyGrade } from '../game/time.ts'
import { sharedUniform } from './sharedUniform.ts'

/**
 * The light on dust in the air: rotor wash, puffs, and what a gust or a storm blows about.
 * None of it goes through the renderer's lights, so this works out the same sun, sky and night
 * glow the ground gets, and the landing light's beam. White is a clear noon.
 */
export const airLight = {
  /** The sun and the sky, written each frame by FlightWorld. */
  sky: sharedUniform(new Color(1, 1, 1)),
  /** How much of it a storm lets through to the puffs near Ginny. */
  puffs: sharedUniform(1),
  /** The landing light (LandingLight.tsx): where, which way, and its colour times its strength. Black when off. */
  lampAt: sharedUniform(new Vector3()),
  lampAim: sharedUniform(new Vector3(0, -1, 0)),
  lamp: sharedUniform(new Color(0, 0, 0)),
  /** Cosines of the beam's half-angle and of its bright middle. */
  lampEdge: sharedUniform(0.85),
  lampCore: sharedUniform(0.97),
}

/** Dust takes the sun from every side, so count most of it whatever its height, and the part of the sky it sees. */
const sunShare = 0.7 / Math.PI
const skyShare = 0.6
const part = new Color()
const zenith = new Color()

function sum(grade: SkyGrade, out: Color): Color {
  out.set(grade.sun).multiplyScalar(grade.sunIntensity * sunShare)
  out.add(part.set(grade.ambient).multiplyScalar(grade.ambientIntensity / Math.PI))
  const horizon = part.set(grade.horizon)
  out.add(horizon.lerp(zenith.set(grade.zenith), 0.5).multiplyScalar(grade.skyLight * skyShare))
  return out
}

const noon = sum(skyAt(timeTuning.solSeconds / 2, timeTuning), new Color())

/** The sun and the sky's light on dust, as a share of a clear noon's: warm at sunset, a few percent at night. */
export function skyOnDust(grade: SkyGrade, out: Color): Color {
  sum(grade, out)
  return out.setRGB(out.r / noon.r, out.g / noon.g, out.b / noon.b)
}

/** The landing light on dust at `world`: no brighter than noon, however near the lamp. */
export function lampOnDust(world: Node<'vec3'>): Node<'vec3'> {
  const u = airLight
  const from = world.sub(u.lampAt)
  const away = from.length()
  const inBeam = smoothstep(u.lampEdge, u.lampCore, normalize(from).dot(u.lampAim))
  return u.lamp.rgb.mul(inBeam).div(away.max(0.3).pow(1.4)).min(0.9)
}
