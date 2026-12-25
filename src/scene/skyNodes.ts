import { Color, Vector2, Vector3 } from 'three'
import {
  Fn,
  cameraPosition,
  dot,
  exp,
  float,
  interleavedGradientNoise,
  length,
  max,
  min,
  mix,
  normalize,
  positionWorld,
  screenCoordinate,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl'
import type { Node } from 'three/webgpu'
import { skyLook } from '../config/graphics.ts'
import { skyBodyLook } from '../config/skyBodies.ts'
import { stormLook } from '../config/storm.ts'
import type { SkyGrade } from '../game/time.ts'
import { cloudOpacity, dustChurn } from './clouds.ts'
import { dustUniforms, hazePatches } from './dustNodes.ts'

type Vec3Node = Node<'vec3'>

/**
 * The sky as shader code, shared by the dome, the haze on distant ground, the
 * horizon ring and the environment light, so all of them agree on the colour in
 * any direction. One set of uniforms, written once a frame by `paintSky`.
 */
export const skyUniforms = {
  sunDirection: uniform(new Vector3(0, 1, 0)),
  horizon: uniform(new Color()),
  zenith: uniform(new Color()),
  aureole: uniform(new Color()),
  aureoleStrength: uniform(0),
  aureoleTight: uniform(0.5),
  horizonGlow: uniform(0),
  antiSun: uniform(0),
  belowDarken: uniform(0.2),
  stars: uniform(0),
  /** HDR brightness of the sun's disc; 0 once it has set. */
  sunDisc: uniform(0),
  /** 0..1: how far a moon is over the disc (skyBodies.ts). */
  sunCovered: uniform(0),
  sunColor: uniform(new Color()),
  /** The ground as the environment light sees it from above: albedo times the light on it. */
  ground: uniform(new Color()),
  /** 0..1 inside a dust storm: the sky churns with dust and hides the clouds and the sun. */
  storm: uniform(0),
  /** How far the dust overhead has blown. */
  stormDrift: uniform(new Vector2()),
  fogNear: uniform(300),
  fogFar: uniform(1250),
}

const scratch = new Color()
const skyGlow = new Color()
const zenithScratch = new Color()

/** Copy a sky grade into the uniforms. Cheap: no shader rebuild. */
export function paintSky(grade: SkyGrade, fogNear: number, fogFar: number) {
  const u = skyUniforms
  u.sunDirection.value.set(grade.direction.x, grade.direction.y, grade.direction.z).normalize()
  u.horizon.value.set(grade.horizon)
  u.zenith.value.set(grade.zenith)
  u.aureole.value.set(grade.aureole)
  u.aureoleStrength.value = grade.aureoleStrength
  u.aureoleTight.value = grade.aureoleTight
  u.horizonGlow.value = grade.horizonGlow
  u.antiSun.value = grade.antiSun
  u.belowDarken.value = grade.belowDarken
  u.stars.value = grade.stars
  u.sunColor.value.set(grade.sun)
  u.sunDisc.value = skyLook.sunDiscBrightness * Math.min(1, grade.sunIntensity / skyLook.sunDiscFullAt)
  // Light reaching the ground: sun on a level surface plus the sky's own light.
  const sunUp = Math.max(0, grade.direction.y) * grade.sunIntensity
  scratch.set(grade.sun).multiplyScalar(sunUp)
  skyGlow.set(grade.horizon).lerp(zenithScratch.set(grade.zenith), 0.5).multiplyScalar(grade.skyLight)
  scratch.add(skyGlow)
  u.ground.value.set(skyLook.groundAlbedo).multiply(scratch)
  u.fogNear.value = fogNear
  u.fogFar.value = fogFar
}

const u = skyUniforms

/** Sky radiance in direction `dir` (unit, world space): gradient, dusk shading and the dust glow round the sun. */
export const skyBase = Fn(([dir]: [Vec3Node]) => {
  const h = max(dir.y, 0)
  const sun = u.sunDirection
  const base = mix(u.horizon, u.zenith, smoothstep(0, 1, h.pow(skyLook.gradientPower))).toVar()
  const mu = dot(dir, sun)
  // Away from a low sun the sky goes brown-grey.
  const side = mu.mul(0.5).add(0.5)
  base.mulAssign(mix(float(1), side.mul(0.72).add(0.28), u.antiSun))
  // Forward scattering by dust: a broad lobe brightens the sky's own colour toward the
  // sun, and a tight halo of the aureole colour (blue near sunset) sits round the disc.
  const tight = exp(mu.sub(1).mul(skyLook.tightLobe))
  const broad = exp(mu.sub(1).mul(skyLook.broadLobe))
  base.mulAssign(broad.mul(u.aureoleStrength).mul(float(1).sub(u.aureoleTight)).mul(skyLook.broadGain).add(1))
  // The halo spreads sideways along the horizon under a low sun.
  const flatDir = normalize(vec3(dir.x, 0, dir.z).add(vec3(0.0001, 0, 0)))
  const flatSun = normalize(vec3(sun.x, 0, sun.z).add(vec3(0.0001, 0, 0)))
  const along = exp(dot(flatDir, flatSun).sub(1).mul(skyLook.horizonSpread))
  const band = exp(h.mul(-skyLook.horizonBand))
  const glow = tight.mul(u.aureoleTight).add(along.mul(band).mul(u.horizonGlow)).mul(u.aureoleStrength)
  const color = base.add(u.aureole.mul(glow)).toVar()
  // Below the horizon only the haze is seen; darken it so the lower dome is not a bright disc.
  color.mulAssign(mix(float(1), float(1).sub(u.belowDarken), smoothstep(0, 0.08, dir.y.negate())))
  return color
})

/** Fine dither, relative to brightness, so the gradients do not band after 8-bit output. */
const dither = Fn(([color]: [Vec3Node]) => {
  const noise = interleavedGradientNoise(screenCoordinate.xy).sub(0.5)
  return color.mul(noise.mul(skyLook.dither).add(1))
})

/** The sky and the sun’s disc. */
export const skyDome = Fn(([dir]: [Vec3Node]) => {
  const radius = skyLook.sunDiscRadius
  const mu = dot(dir, u.sunDirection)
  const disc = smoothstep(float(1 - (radius * 1.2) ** 2 / 2), float(1 - (radius * 0.8) ** 2 / 2), mu)
  // The disc is so bright that a trace of it would still show: it is gone well before the dust is at its thickest.
  const shown = smoothstep(0, 0.6, u.storm).oneMinus()
  // With Phobos across it the disc is dimmed, so the dark shape is not lost in the glare.
  const bright = mix(u.sunDisc, min(u.sunDisc, float(skyBodyLook.coveredDisc)), u.sunCovered)
  const color = skyBase(dir).add(u.sunColor.mul(disc.mul(bright).mul(shown)))
  // High ice still catches sunlight briefly after sunset, especially toward the sun.
  const lit = smoothstep(-0.17, 0.04, u.sunDirection.y)
  const forward = smoothstep(0.3, 1, mu)
  const ice = mix(vec3(0.98, 0.9, 0.85), u.aureole, forward.mul(0.55))
  const light = lit.mul(forward.mul(0.7).add(0.72)).add(0.009)
  const churned = color.mul(mix(float(1), dustChurn(dir, u.stormDrift), u.storm))
  return dither(mix(churned, ice.mul(light), cloudOpacity(dir).mul(u.storm.oneMinus())))
})

/**
 * Limit how high haze samples the sky. Below the horizon, keep the actual
 * direction so fully fogged chunks match the darker dome behind their edges.
 */
export const hazeColor = Fn(([dir]: [Vec3Node]) => {
  const level = normalize(vec3(dir.x, min(dir.y, skyLook.hazeLift), dir.z))
  return skyBase(level)
})

/** World direction from the camera to the shaded point. */
export function viewDirection(): Vec3Node {
  return normalize(positionWorld.sub(cameraPosition))
}

/** 0..1: how much of a thing `distance` metres off the haze hides. */
export function hazeShare(distance: Node<'float'>): Node<'float'> {
  const clear = smoothstep(u.fogNear, u.fogFar, distance).pow(skyLook.fogCurve)
  // In a storm the dust starts at arm's length and thickens evenly.
  const storm = float(1).sub(exp(distance.div(-stormLook.hazePath))).mul(u.storm)
  // A gust hangs a thin veil of dust in the air.
  const gust = float(1).sub(exp(distance.div(-stormLook.gustPath))).mul(dustUniforms.gust).mul(stormLook.gustVeil)
  return max(clear, max(storm, gust))
}

/** Fog for scene.fogNode: the haze colour toward each point, by distance. */
export function skyFog() {
  const distance = length(positionWorld.sub(cameraPosition)).mul(hazePatches())
  return { color: hazeColor(viewDirection()), factor: hazeShare(distance) }
}

/** The environment light's view: the sky above, the lit ground below, no stars or disc. */
export const skyEnvironment = Fn(([dir]: [Vec3Node]) => {
  const above = skyBase(normalize(vec3(dir.x, max(dir.y, 0.02), dir.z)))
  return mix(u.ground, above, smoothstep(-0.06, 0.04, dir.y))
})
