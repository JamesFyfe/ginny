import { BufferAttribute, BufferGeometry, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, ClampToEdgeWrapping, RGBAFormat, RepeatWrapping, Vector3 } from 'three'
import { Fn, If, atan, cameraPosition, dot, exp, float, length, max, mix, positionWorld, smoothstep, sqrt, texture, vec2, vec3, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { horizonTuning } from '../config/horizon.ts'
import { buildHorizon, type HorizonRelief } from '../game/horizon.ts'
import type { SkyGrade } from '../game/time.ts'
import { hazePatches } from './dustNodes.ts'
import { hazeShare, skyBase, skyUniforms, viewDirection } from './skyNodes.ts'
import { sharedUniform } from './sharedUniform.ts'

/**
 * The mountains on the horizon as shader code, shared by the ring that draws them
 * (Horizon.tsx) and the haze on the ground, so ground lost in the haze melts into the
 * mountains behind it instead of cutting a piece out of them.
 */
const u = {
  /** The middle of the ring. */
  centre: sharedUniform(new Vector3()),
  /** Sun and sky on the rock, as the renderer's lights give the terrain. */
  sun: sharedUniform(new Color()),
  sky: sharedUniform(new Color()),
  /** 0 when a storm hides them. */
  shown: sharedUniform(1),
  /** Metres off where hazed ground starts to give way to what is behind it, and where it is gone. */
  goneFrom: sharedUniform(horizonTuning.reach * horizonTuning.reachFrom),
  goneBy: sharedUniform(horizonTuning.reach),
}

const degrees = Math.PI / 180
const scratch = new Color()
const zenith = new Color()

/** Light the mountains by the terrain's own sun, sky and night light. `storm` is its haze, 0..1. */
export function paintMountains(grade: SkyGrade, storm: number, centre: { x: number; y: number; z: number }) {
  // The renderer's diffuse light is the albedo times the light over pi. The sky's is already averaged.
  u.sun.value.set(grade.sun).multiplyScalar(grade.sunIntensity / Math.PI)
  u.sky.value.set(grade.ambient).multiplyScalar(grade.ambientIntensity / Math.PI)
  scratch.set(grade.horizon).lerp(zenith.set(grade.zenith), 0.5).multiplyScalar(grade.skyLight)
  u.sky.value.add(scratch)
  u.shown.value = 1 - Math.min(1, Math.max(0, (storm - 0.2) / 0.4))
  u.centre.value.set(centre.x, centre.y, centre.z)
}

export function mountainsShown(): boolean {
  return u.shown.value > 0
}

/**
 * How far off ground still shows, metres, with the haze full at `fogFar`: past that as a silhouette
 * like the mountains, which goes when they do. Sets where the haze lets go of it to match.
 */
export function paintReach(fogFar: number): number {
  const { reach, reachFrom } = horizonTuning
  const far = fogFar + Math.max(0, reach - fogFar) * u.shown.value
  u.goneFrom.value = far * reachFrom
  u.goneBy.value = far
  return far
}

let relief: HorizonRelief | null = null
let picture: DataTexture | null = null

function reliefNow(): HorizonRelief {
  relief ??= buildHorizon(horizonTuning)
  return relief
}

/** One picture for every material that is hazed, kept for the whole visit. */
function reliefTexture(): DataTexture {
  if (picture) return picture
  const { columns, rows, texels } = reliefNow()
  const data = new Uint16Array(texels.length)
  for (let i = 0; i < texels.length; i += 1) data[i] = DataUtils.toHalfFloat(texels[i]!)
  picture = new DataTexture(data, columns, rows, RGBAFormat, HalfFloatType)
  picture.wrapS = RepeatWrapping
  picture.wrapT = ClampToEdgeWrapping
  picture.magFilter = picture.minFilter = LinearFilter
  picture.needsUpdate = true
  return picture
}

/** A band from under the horizon up to the crest, all the way round. */
export function mountainGeometry(): BufferGeometry {
  const { columns, crest } = reliefNow()
  const { radius, below } = horizonTuning
  const positions = new Float32Array(columns * 6)
  const indices = new Uint32Array(columns * 6)
  for (let i = 0; i < columns; i += 1) {
    const bearing = ((i + 0.5) / columns) * 2 * Math.PI
    for (const [level, elevation] of [-below, crest[i]!].entries()) {
      const flat = Math.cos(elevation * degrees) * radius
      positions.set([Math.sin(bearing) * flat, Math.sin(elevation * degrees) * radius, -Math.cos(bearing) * flat], (i * 2 + level) * 3)
    }
    const a = i * 2
    const c = ((i + 1) % columns) * 2
    // Wound to face the centre, where the camera is.
    indices.set([a, a + 1, c, a + 1, c + 1, c], i * 6)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  return geometry
}

/**
 * How much of the rock shows at `elevation` (a tangent), 0..1: dust pools in the low ground, and
 * under the horizon it all fades into plain haze.
 */
function aboveDust(elevation: Node<'float'>): Node<'float'> {
  const { mist, mistHeight, below } = horizonTuning
  const low = exp(max(elevation, 0).div(-mistHeight * degrees)).mul(mist)
  return low.oneMinus().mul(smoothstep(float(-below * degrees), 0, elevation)).mul(u.shown)
}

/** The mountains toward `dir` from the camera, hazed: their colour, and in w whether they reach that high, 0..1. */
export const mountains = Fn(([dir]: [Node<'vec3'>]) => {
  const { columns, rows, hazeNear, hazeFar } = horizonTuning
  // Where the view meets the ring. The camera is not quite in the middle of it.
  const from = cameraPosition.sub(u.centre)
  const along = dot(from, dir)
  const reach = sqrt(max(along.mul(along).sub(dot(from, from)).add(horizonTuning.radius ** 2), 0)).sub(along)
  const at = from.add(dir.mul(reach)).toVar()
  const elevation = at.y.div(length(at.xz)).toVar()
  const round = atan(at.x, at.z.negate()).div(2 * Math.PI)
  const crest = texture(reliefTexture(), vec2(round, 0.5)).level(float(0)).a.toVar()
  const seen = texture(reliefTexture(), vec2(round, elevation.div(crest).clamp(0.5 / rows, 1 - 0.5 / rows))).level(float(0))
  const flat = seen.rg
  const normal = vec3(flat.x, sqrt(max(float(1).sub(dot(flat, flat)), 0)), flat.y)
  const rock = new Color(horizonTuning.rock)
  const light = u.sun.mul(max(dot(normal, skyUniforms.sunDirection), 0)).add(u.sky.mul(normal.y.mul(0.5).add(0.5)))
  const lit = vec3(rock.r, rock.g, rock.b).mul(light)
  // Farther ridges are paler.
  const clear = mix(float(1 - hazeNear), float(1 - hazeFar), seen.b).mul(aboveDust(elevation))
  // About a third of a pixel at the widest view.
  const edge = (2 * Math.PI) / columns / 8
  return vec4(mix(skyBase(dir), lit, clear), smoothstep(crest.sub(edge), crest.add(edge), elevation).oneMinus())
})

/**
 * Fog for scene.fogNode: by distance, toward the shade of the mountains in each direction, however
 * high the ground stands, so a hazed volcano is one more of them and not a pale cut-out in front.
 * At the end of its reach it turns into what is behind it, mountains or sky.
 *
 * Every lit pixel of the ground, the rocks and the craft runs this, so near ones, clear of the
 * haze, skip its colour, and only the last of the ground looks up the mountains.
 */
export function skyFog() {
  const { groundHaze, rock, veilFrom, veilFull } = horizonTuning
  const distance = length(positionWorld.sub(cameraPosition)).toVar()
  const share = hazeShare(distance.mul(hazePatches())).toVar()
  const color = Fn(() => {
    const haze = vec3(0).toVar()
    If(share.greaterThan(0.0005), () => {
      const dir = viewDirection().toVar()
      const plain = skyBase(dir).toVar()
      const albedo = new Color(rock)
      const level = vec3(albedo.r, albedo.g, albedo.b).mul(u.sun.mul(max(skyUniforms.sunDirection.y, 0)).add(u.sky))
      const elevation = dir.y.div(max(length(dir.xz), 1e-4))
      const veil = aboveDust(elevation).mul(smoothstep(veilFrom, veilFull, share)).mul(1 - groundHaze)
      haze.assign(mix(plain, level, veil))
      If(distance.greaterThan(u.goneFrom), () => {
        const behind = mountains(dir).toVar()
        haze.assign(mix(haze, mix(plain, behind.rgb, behind.a), smoothstep(u.goneFrom, u.goneBy, distance)))
      })
    })
    return haze
  })()
  return { color, factor: share }
}
