import { AdditiveBlending, Color, Euler, InstancedMesh, MathUtils, Object3D, PlaneGeometry, Vector3 } from 'three'
import { length, smoothstep, uv } from 'three/tsl'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { timeTuning } from '../config/time.ts'
import stars from '../content/stars.json'
import { marsPlace, starsTurn } from '../game/skyBodies.ts'
import { cloudOpacity } from './clouds.ts'
import { skyUniforms, viewDirection } from './skyNodes.ts'

/** A star of the chart (degrees) as seen from Mars' equator before any turn. East is +X and north is -Z. */
export function starDirection(ra: number, dec: number) {
  const { ascension, declination } = marsPlace(ra, dec)
  const flat = Math.cos(declination)
  return new Vector3(Math.sin(ascension) * flat, Math.cos(ascension) * flat, -Math.sin(declination))
}

/** Turns the stars with Mars, at the sun's latitude, so the sun, moons, planets and stars share one sky. */
export function starRotation(seconds: number, rotation: Euler) {
  return rotation.set(timeTuning.latitude, 0, starsTurn(seconds, timeTuning), 'XYZ')
}

/** One draw call for the HYG catalog. Each tiny plane faces the centre of the dome. */
export function createStars(radius: number) {
  const material = new MeshBasicNodeMaterial({
    fog: false, transparent: true, blending: AdditiveBlending, depthWrite: false,
  })
  const disc = smoothstep(0.11, 0.45, length(uv().sub(0.5))).oneMinus()
  const clear = smoothstep(0.02, 0.3, viewDirection().y)
  material.opacityNode = disc.mul(clear).mul(skyUniforms.stars).mul(cloudOpacity(viewDirection()).oneMinus())

  const mesh = new InstancedMesh(new PlaneGeometry(), material, stars.length)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  const plane = new Object3D()
  const blue = new Color(0.7, 0.82, 1)
  const warm = new Color(1, 0.62, 0.36)
  const color = new Color()
  stars.forEach(([ra, dec, magnitude, bv], i) => {
    plane.position.copy(starDirection(ra, dec)).multiplyScalar(radius)
    plane.lookAt(0, 0, 0)
    // Compress the brightness range so fainter constellation members remain visible.
    const prominence = MathUtils.clamp((6 - magnitude) / 6, 0, 1)
    plane.scale.setScalar(radius * (0.0028 + 0.0036 * prominence))
    plane.updateMatrix()
    mesh.setMatrixAt(i, plane.matrix)
    color.lerpColors(blue, warm, MathUtils.clamp((bv + 0.2) / 2, 0, 1))
    mesh.setColorAt(i, color.multiplyScalar(0.1 * 2 ** ((6 - magnitude) * 0.85)))
  })
  return mesh
}
