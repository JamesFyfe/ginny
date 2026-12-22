import { Color, Vector3 } from 'three'
import {
  Fn,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  interleavedGradientNoise,
  length,
  max,
  mix,
  normalize,
  positionWorld,
  screenCoordinate,
  sin,
  smoothstep,
  step,
  uniform,
  vec3,
} from 'three/tsl'
import type { Node } from 'three/webgpu'
import { skyLook } from '../config/graphics.ts'
import type { SkyGrade } from '../game/time.ts'

type Vec3Node = Node<'vec3'>
type FloatNode = Node<'float'>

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
  sunColor: uniform(new Color()),
  /** The ground as the environment light sees it from above: albedo times the light on it. */
  ground: uniform(new Color()),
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
  color.mulAssign(mix(float(1), float(1).sub(u.belowDarken), smoothstep(0, -0.08, dir.y)))
  return color
})

/** Fine dither, relative to brightness, so the gradients do not band after 8-bit output. */
const dither = Fn(([color]: [Vec3Node]) => {
  const noise = interleavedGradientNoise(screenCoordinate.xy).sub(0.5)
  return color.mul(noise.mul(skyLook.dither).add(1))
})

function hash(cell: Vec3Node, salt: [number, number, number]): FloatNode {
  return fract(sin(dot(cell, vec3(salt[0], salt[1], salt[2]))).mul(43758.5453))
}

/** Stars: one at a random spot in a few of the cells of a grid the dome passes through. */
const starField = Fn(([dir]: [Vec3Node]) => {
  const p = dir.mul(skyLook.starGrid)
  const cell = floor(p)
  const spot = cell.add(vec3(hash(cell, [12.99, 78.23, 37.72]), hash(cell, [39.35, 11.13, 83.15]), hash(cell, [73.15, 52.23, 9.15])).mul(0.7).add(0.15))
  const pick = hash(cell, [26.65, 91.37, 45.41])
  const present = step(skyLook.starRarity, pick)
  const brightness = hash(cell, [63.71, 17.29, 57.97]).pow(6).mul(skyLook.starBright).add(skyLook.starFaint)
  const disc = smoothstep(skyLook.starSize, 0, length(p.sub(spot)))
  const tint = mix(vec3(1, 0.82, 0.66), vec3(0.78, 0.86, 1), hash(cell, [5.13, 3.71, 7.77]))
  // Dust near the horizon hides them.
  const clear = smoothstep(0.02, 0.3, dir.y)
  return tint.mul(present.mul(brightness).mul(disc).mul(clear).mul(u.stars))
})

/** What the dome shows: the sky, the stars and the sun's disc. */
export const skyDome = Fn(([dir]: [Vec3Node]) => {
  const radius = skyLook.sunDiscRadius
  const mu = dot(dir, u.sunDirection)
  const disc = smoothstep(float(1 - (radius * 1.2) ** 2 / 2), float(1 - (radius * 0.8) ** 2 / 2), mu)
  const color = skyBase(dir).add(starField(dir)).add(u.sunColor.mul(disc.mul(u.sunDisc)))
  return dither(color)
})

/**
 * The haze colour toward `dir`: the sky just above the horizon in that bearing,
 * so distant ground fades into the sky behind it, blue toward a setting sun and
 * brown away from it.
 */
export const hazeColor = Fn(([dir]: [Vec3Node]) => {
  const level = normalize(vec3(dir.x, clamp(dir.y, 0, skyLook.hazeLift), dir.z))
  return skyBase(level)
})

/** World direction from the camera to the shaded point. */
export function viewDirection(): Vec3Node {
  return normalize(positionWorld.sub(cameraPosition))
}

/** Fog for scene.fogNode: the haze colour toward each point, by distance. */
export function skyFog() {
  const distance = length(positionWorld.sub(cameraPosition))
  const factor = smoothstep(u.fogNear, u.fogFar, distance).pow(skyLook.fogCurve)
  return { color: hazeColor(viewDirection()), factor }
}

/** The environment light's view: the sky above, the lit ground below, no stars or disc. */
export const skyEnvironment = Fn(([dir]: [Vec3Node]) => {
  const above = skyBase(normalize(vec3(dir.x, max(dir.y, 0.02), dir.z)))
  return mix(u.ground, above, smoothstep(-0.06, 0.04, dir.y))
})
