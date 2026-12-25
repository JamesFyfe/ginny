import { AdditiveBlending, Color, Euler, InstancedMesh, MathUtils, Object3D, PlaneGeometry, Vector3 } from 'three'
import { dFdx, dFdy, float, length, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl'
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import { starLook } from '../config/sky.ts'
import { timeTuning } from '../config/time.ts'
import stars from '../content/stars.json'
import { marsPlace, starsTurn } from '../game/skyBodies.ts'
import { cloudOpacity } from './clouds.ts'
import { skyLift } from './photoShade.ts'
import { skyUniforms, viewDirection } from './skyNodes.ts'

/** A star of the chart (degrees) as seen from Mars' equator before any turn. East is +X and north is -Z. */
export function starDirection(ra: number, dec: number) {
  const { ascension, declination } = marsPlace(ra, dec)
  const flat = Math.cos(declination)
  return new Vector3(Math.sin(ascension) * flat, Math.cos(ascension) * flat, -Math.sin(declination))
}

/** Turns the stars with Mars, at the sun's latitude, round the same pole as the sun, moons and planets. */
export function starRotation(seconds: number, rotation: Euler) {
  return rotation.set(timeTuning.latitude, 0, starsTurn(seconds), 'XYZ')
}

/** The onboard camera's zoom. Stars are points: they grow far less than the picture does. */
export const starZoom = uniform(1)

/** 0..1 inside a star's or a planet's disc, sharp to about a pixel at any size. `across`: how many times wider than usual its square is. */
export function starDisc(across = 1): Node<'float'> {
  const off = length(uv().sub(0.5))
  const pixel = length(vec2(dFdx(uv().y), dFdy(uv().y)))
  const radius = float(starLook.disc / across).div(starZoom.pow(starLook.zoomShrink))
  return smoothstep(radius.sub(pixel.mul(0.6)), radius.add(pixel.mul(0.6)), off).oneMinus()
}

/** How bright to draw a star of this magnitude: 1 and up is as bright as the screen goes. */
export function starLight(magnitude: number): number {
  return starLook.faintest * 2 ** ((6 - magnitude) * starLook.step)
}

/** One draw call for the HYG catalog. Each tiny plane faces the centre of the dome. */
export function createStars(radius: number) {
  const material = new MeshBasicNodeMaterial({
    fog: false, transparent: true, blending: AdditiveBlending, depthWrite: false,
  })
  const clear = smoothstep(0.02, 0.3, viewDirection().y)
  material.colorNode = vec3(skyLift())
  material.opacityNode = starDisc().mul(clear).mul(skyUniforms.stars).mul(cloudOpacity(viewDirection()).oneMinus())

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
    const prominence = MathUtils.clamp((6 - magnitude) / 6, 0, 1)
    plane.scale.setScalar(radius * (starLook.size + starLook.sizeByLight * prominence))
    plane.updateMatrix()
    mesh.setMatrixAt(i, plane.matrix)
    color.lerpColors(blue, warm, MathUtils.clamp((bv + 0.2) / 2, 0, 1))
    mesh.setColorAt(i, color.multiplyScalar(starLight(magnitude)))
  })
  return mesh
}
