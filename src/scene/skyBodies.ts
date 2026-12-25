import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  Object3D,
  PlaneGeometry,
  Vector3,
  type BufferGeometry,
} from 'three'
import { clamp, dot, float, length, max, mix, normalWorld, smoothstep, uniform, uv, vec3, vertexColor } from 'three/tsl'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { skyLook } from '../config/graphics.ts'
import { starLook } from '../config/sky.ts'
import { moons, planets, skyBodyLook, type MoonDef, type PlanetDef } from '../config/skyBodies.ts'
import { timeTuning } from '../config/time.ts'
import { hash2 } from '../game/noise.ts'
import { moonAt, planetAt } from '../game/skyBodies.ts'
import { sunAt } from '../game/time.ts'
import { cloudOpacity } from './clouds.ts'
import { skyLift } from './photoShade.ts'
import { skyBase, skyUniforms, viewDirection } from './skyNodes.ts'
import { starDisc, starLight, starZoom } from './stars.ts'

/** A lump of rock with craters. Its long axis is z, which `lookAt` turns to Mars. Colours hold a little shade per crater. */
export function moonGeometry(def: MoonDef, seed: number): BufferGeometry {
  const craters = Array.from({ length: def.craters.count }, (_, i) => {
    const up = 2 * hash2(i, seed, 11) - 1
    const turn = 2 * Math.PI * hash2(i, seed, 12)
    const flat = Math.sqrt(1 - up * up)
    return {
      // The biggest one faces a little off Mars, where it can be seen from the ground, like Stickney.
      at: i === 0 ? new Vector3(0.62, 0.12, 0.78).normalize() : new Vector3(flat * Math.cos(turn), up, flat * Math.sin(turn)),
      radius: def.craters.largest * (i === 0 ? 1 : 0.32 + 0.36 * hash2(i, seed, 13) ** 2),
    }
  })
  const [toMars, along, up] = def.shape
  const ends = craters.map(({ at, radius }) => ({ at, radius, cos: Math.cos(radius * 1.5) }))
  /** How far a direction's surface is pushed in or out, as a share of the radius. */
  const relief = (d: Vector3) => {
    let push = 0
    for (const { at, radius, cos } of ends) {
      const near = d.dot(at)
      if (near < cos) continue
      const r = Math.acos(Math.min(1, near)) / radius
      push += radius * (r < 1 ? -0.3 + 0.38 * r * r : 0.08 * (1 - (r - 1) / 0.5) ** 2)
    }
    return push
  }
  const surface = (d: Vector3, out: Vector3) => {
    const size = 1 + relief(d) + 0.05 * Math.sin(3.1 * d.x + seed) * Math.cos(2.7 * d.y - seed) + 0.03 * Math.sin(5.3 * d.z + 2 * d.x)
    return out.set(d.x * along * size, d.y * up * size, d.z * toMars * size)
  }

  const geometry = new IcosahedronGeometry(1, 26)
  const position = geometry.attributes.position
  const normal = geometry.attributes.normal
  const colors = new Float32Array(position.count * 3)
  const [d, a, b, p, pa, pb] = Array.from({ length: 6 }, () => new Vector3())
  for (let i = 0; i < position.count; i += 1) {
    d.fromBufferAttribute(position, i).normalize()
    // The slope from two small steps along the ground.
    a.set(-d.z, 0, d.x)
    if (a.lengthSq() < 1e-4) a.set(1, 0, 0)
    a.normalize()
    b.crossVectors(d, a)
    surface(d, p)
    surface(pa.copy(d).addScaledVector(a, 0.012).normalize(), pa)
    surface(pb.copy(d).addScaledVector(b, 0.012).normalize(), pb)
    position.setXYZ(i, p.x, p.y, p.z)
    pa.sub(p)
    pb.sub(p)
    pa.cross(pb).normalize()
    if (pa.dot(d) < 0) pa.negate()
    normal.setXYZ(i, pa.x, pa.y, pa.z)
    colors.fill(1 + Math.max(-0.25, Math.min(0.2, relief(d) * 2.2)), i * 3, i * 3 + 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.deleteAttribute('uv')
  return geometry
}

/** Smooth 0 to 1 going in from `outer` to `inner` sun radii off the middle of the sun, for the pixel looked at. */
function nearSun(outer: number, inner: number) {
  const edge = (radii: number) => float(1 - (skyLook.sunDiscRadius * radii) ** 2 / 2)
  return smoothstep(edge(outer), edge(inner), dot(viewDirection(), skyUniforms.sunDirection))
}

export type SkyBodies = { group: Group; update(absSeconds: number): void; dispose(): void }

/**
 * Phobos and Deimos as small lit rocks, and the planets as bright points, on the sky dome.
 * Both are added to the sky's own light, as anything seen through the dust is, so a moon's dark
 * side vanishes by day and its phases come out by themselves. In front of the sun a second copy
 * of the moon covers the disc: added light cannot darken it.
 */
export function createSkyBodies(radius: number): SkyBodies {
  const group = new Group()
  const seen = () => {
    const clear = smoothstep(0.02, 0.24, viewDirection().y)
    return clear.mul(cloudOpacity(viewDirection()).oneMinus()).mul(smoothstep(0, 0.6, skyUniforms.storm).oneMinus())
  }

  const rocks = moons.map((def, index) => {
    const sunlight = uniform(1)
    const material = new MeshBasicNodeMaterial({ fog: false, transparent: true, blending: AdditiveBlending, depthWrite: false })
    // No air on a moon: a hard edge between day and night. Bare dust stays bright right up to it.
    const lit = max(dot(normalWorld, skyUniforms.sunDirection), 0).pow(0.8)
    const dark = smoothstep(-0.14, 0.05, skyUniforms.sunDirection.y).oneMinus()
    const light = mix(float(skyBodyLook.moonDay), float(skyBodyLook.moonNight), dark)
    const tint = new Color(def.color)
    material.colorNode = vec3(tint.r, tint.g, tint.b).mul(vertexColor().r).mul(lit).mul(light).mul(sunlight).mul(skyLift())
    material.opacityNode = seen()
    const mesh = new Mesh(moonGeometry(def, index + 3), material)
    mesh.name = def.id
    mesh.frustumCulled = false
    mesh.renderOrder = -1
    group.add(mesh)
    // Dark over the disc, fading to the sky's own colour just off it, where the moon cannot be told from the sky.
    const shade = new MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false })
    shade.colorNode = skyBase(viewDirection()).mul(mix(float(1), float(skyBodyLook.silhouette), nearSun(1.35, 1.05))).mul(skyLift())
    shade.opacityNode = nearSun(1.8, 1.35).mul(seen())
    const silhouette = new Mesh(mesh.geometry, shade)
    silhouette.name = `${def.id}-silhouette`
    silhouette.frustumCulled = false
    // After the sky, before the lit side.
    silhouette.renderOrder = -1.5
    silhouette.visible = false
    group.add(silhouette)
    return { def, mesh, sunlight, silhouette, shade }
  })

  // Earth's Moon rides in the last slot.
  const material = new MeshBasicNodeMaterial({ fog: false, transparent: true, blending: AdditiveBlending, depthWrite: false })
  material.colorNode = vec3(skyLift())
  // The halo draws in with the disc as the camera zooms (starDisc), and is gone by the square's edge.
  const off = clamp(length(uv().sub(0.5)).mul(2).mul(starZoom.pow(starLook.zoomShrink)), 0, 1)
  const halo = off.oneMinus().pow(5).mul(skyBodyLook.haloLight)
  material.opacityNode = max(starDisc(skyBodyLook.haloSize), halo).mul(seen()).mul(skyUniforms.stars)
  const points = new InstancedMesh(new PlaneGeometry(), material, planets.length + 1)
  points.name = 'planets'
  points.frustumCulled = false
  points.renderOrder = -1
  const brightness = (magnitude: number) => Math.max(skyBodyLook.planetLeast, skyBodyLook.planetGain * starLight(magnitude))
  const brightest = Math.min(...planets.map((def) => def.magnitude))
  const sizeOf = (def: PlanetDef) => skyBodyLook.planetSize * (1 - skyBodyLook.planetShrink) ** (def.magnitude - brightest)
  planets.forEach((def, i) => points.setColorAt(i, new Color(def.color).multiplyScalar(brightness(def.magnitude))))
  points.setColorAt(planets.length, new Color('#e8e2da').multiplyScalar(brightness(planets[0].magnitude) * skyBodyLook.lunaLight))
  group.add(points)

  const plane = new Object3D()
  const matrix = new Matrix4()
  const facing = new Vector3()
  const centre = new Vector3()
  const north = new Vector3(0, 0, -1)
  const put = (index: number, x: number, y: number, z: number, size: number) => {
    plane.position.set(x, y, z).normalize().multiplyScalar(radius)
    plane.lookAt(0, 0, 0)
    plane.scale.setScalar(radius * size * skyBodyLook.haloSize)
    plane.updateMatrix()
    points.setMatrixAt(index, matrix.copy(plane.matrix))
  }

  return {
    group,
    update(absSeconds) {
      const sun = sunAt(absSeconds, timeTuning).direction
      let covered = 0
      for (const { def, mesh, sunlight, silhouette } of rocks) {
        const moon = moonAt(def, absSeconds, timeTuning)
        sunlight.value = moon.sunlight
        mesh.visible = moon.direction.y > -0.05 && moon.sunlight > 0
        mesh.position.set(moon.direction.x, moon.direction.y, moon.direction.z).multiplyScalar(radius)
        mesh.scale.setScalar(radius * moon.radius)
        // One face always toward Mars. lookAt takes a point in the world, but the dome moves with the camera: set it by hand.
        matrix.lookAt(facing.set(moon.toMars.x, moon.toMars.y, moon.toMars.z), centre, north)
        mesh.quaternion.setFromRotationMatrix(matrix)
        const { x, y, z } = moon.direction
        const over = skyLook.sunDiscRadius + moon.radius - Math.acos(Math.min(1, x * sun.x + y * sun.y + z * sun.z))
        silhouette.visible = mesh.visible && over > 0
        if (!silhouette.visible) continue
        silhouette.position.copy(mesh.position)
        silhouette.scale.copy(mesh.scale)
        silhouette.quaternion.copy(mesh.quaternion)
        covered = Math.max(covered, Math.min(1, over / moon.radius))
      }
      skyUniforms.sunCovered.value = covered
      points.visible = skyUniforms.stars.value > 0
      if (!points.visible) return
      planets.forEach((def, i) => {
        const { direction } = planetAt(def, absSeconds, timeTuning)
        put(i, direction.x, direction.y, direction.z, sizeOf(def))
        // The Moon swings round the Earth in 27 days: across and a little up, as its orbit is seen nearly edge on.
        if (def.id !== 'earth') return
        const turn = (absSeconds / 86400 / 27.32) * 2 * Math.PI + 0.9
        const offset = skyBodyLook.lunaOffset
        put(planets.length, direction.x, direction.y + offset * Math.cos(turn), direction.z + offset * 0.5 * Math.sin(turn), skyBodyLook.planetSize * 0.5)
      })
      points.instanceMatrix.needsUpdate = true
    },
    dispose() {
      for (const { mesh, shade } of rocks) {
        mesh.geometry.dispose()
        shade.dispose()
        ;(mesh.material as MeshBasicNodeMaterial).dispose()
      }
      points.geometry.dispose()
      material.dispose()
      points.dispose()
    },
  }
}
