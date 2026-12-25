import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Group,
  LineSegments,
  MathUtils,
  Mesh,
  Vector2,
  Vector3,
  type Camera,
  type Euler,
} from 'three'
import { attribute, cameraProjectionMatrix, modelViewMatrix, positionLocal, smoothstep, texture, uniform, varying, vec2, vec4 } from 'three/tsl'
import { LineBasicNodeMaterial, MeshBasicNodeMaterial, type Node } from 'three/webgpu'
import { starChartTuning as tuning } from '../config/sky.ts'
import { planets } from '../config/skyBodies.ts'
import { timeTuning } from '../config/time.ts'
import constellations from '../content/constellations.json'
import starClusters from '../content/starClusters.json'
import starNames from '../content/starNames.json'
import { planetAt } from '../game/skyBodies.ts'
import { cloudOpacity } from './clouds.ts'
import { skyUniforms, viewDirection } from './skyNodes.ts'
import { starDirection } from './stars.ts'

type Label = {
  text: string
  at: Vector3
  size: number
  color: Color
  /** Beside its star, under its cluster, or centred on the spot. */
  place: 'beside' | 'under' | 'on'
  /** The cluster's own radius, radians, which the name keeps clear of. */
  radius?: number
}

/**
 * Names on the brightest stars, the best star clusters and the planets, and the constellations
 * drawn as lines with their names. Hidden by hills and clouds like the stars are, and the
 * same size on screen at any zoom. Three draw calls.
 */
export function createStarChart(radius: number) {
  const group = new Group()
  const half = uniform(new Vector2(640, 360))
  /** Pixels on screen for each radian near the middle of the view. */
  const focal = uniform(800)

  const lines = new LineSegments(lineGeometry(radius), new LineBasicNodeMaterial({ color: tuning.lineColor, ...look }))
  lines.material.opacityNode = shown().mul(tuning.lineBrightness)

  const writing = (labels: Label[]) => {
    const { geometry, map } = labelGeometry(labels, radius)
    const names = new Mesh(geometry, new MeshBasicNodeMaterial({ vertexColors: true, ...look }))
    // Each corner stands off the label's spot by a set number of pixels, and clear of its cluster.
    const corner = attribute('corner', 'vec3') as unknown as Node<'vec3'>
    const spot = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1))
    const off = vec2(corner.x, corner.y.sub(corner.z.mul(focal)))
    names.material.vertexNode = vec4(spot.xy.add(off.div(half).mul(spot.w)), spot.zw)
    names.material.opacityNode = texture(map).a.mul(varying(shown()))
    return { names, map }
  }
  const fixed = writing(starLabels())
  const moving = writing(planetLabels())
  const spots = moving.names.geometry.attributes.position

  // The planets wander among the stars, so their names do not turn with them.
  const turning = new Group()
  turning.add(lines, fixed.names)
  group.add(turning, moving.names)
  const parts = [lines, fixed.names, moving.names]
  for (const part of parts) {
    part.frustumCulled = false
    part.renderOrder = -1
  }
  return {
    group,
    /** `turn` is the stars' own, and `size` the view's in CSS pixels. */
    update(seconds: number, turn: Euler, size: { width: number; height: number }, camera: Camera) {
      turning.rotation.copy(turn)
      half.value.set(size.width / 2, size.height / 2)
      focal.value = (camera.projectionMatrix.elements[5] * size.height) / 2
      planets.forEach((def, i) => {
        const { x, y, z } = planetAt(def, seconds, timeTuning).direction
        for (let k = 0; k < 4; k += 1) spots.setXYZ(i * 4 + k, x * radius, y * radius, z * radius)
      })
      spots.needsUpdate = true
    },
    dispose() {
      fixed.map.dispose()
      moving.map.dispose()
      for (const part of parts) {
        part.geometry.dispose()
        part.material.dispose()
      }
    },
  }
}

const look = { fog: false, transparent: true, blending: AdditiveBlending, depthWrite: false } as const

/** 0..1: shown as far as the stars there are. */
function shown(): Node<'float'> {
  const direction = viewDirection()
  return smoothstep(0.02, 0.2, direction.y).mul(skyUniforms.stars).mul(cloudOpacity(direction).oneMinus())
}

function lineGeometry(radius: number): BufferGeometry {
  const points: number[] = []
  const gap = MathUtils.degToRad(tuning.lineGap)
  for (const { lines } of constellations) {
    for (const line of lines) {
      const stars = line.map(([ra, dec]) => starDirection(ra, dec))
      for (let i = 1; i < stars.length; i += 1) {
        const [from, to] = [stars[i - 1], stars[i]]
        const share = Math.min(0.3, gap / Math.max(1e-3, from.angleTo(to)))
        for (const t of [share, 1 - share]) points.push(...from.clone().lerp(to, t).setLength(radius).toArray())
      }
    }
  }
  return withNormals(new BufferGeometry(), points)
}

/** Every pass wants normals (PostEffects.tsx); they face the camera in the middle of the sky. */
function withNormals(geometry: BufferGeometry, points: number[]): BufferGeometry {
  const at = new Vector3()
  const normals: number[] = []
  for (let i = 0; i < points.length; i += 3) normals.push(...at.fromArray(points, i).normalize().negate().toArray())
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  return geometry
}

const ink = (color: string, brightness: number) => new Color(color).multiplyScalar(brightness)

function starLabels(): Label[] {
  const star = { size: tuning.starSize, color: ink(tuning.starColor, tuning.starBrightness) }
  const constellation = { size: tuning.constellationSize, color: ink(tuning.constellationColor, tuning.constellationBrightness) }
  return [
    ...(starNames as [string, number, number][]).map(([text, ra, dec]): Label => ({ ...star, text, at: starDirection(ra, dec), place: 'beside' })),
    ...starClusters.map(({ name, at, radius }): Label => ({
      ...star, text: name, at: starDirection(at[0], at[1]), place: 'under', radius: MathUtils.degToRad(radius),
    })),
    ...constellations.map(({ name, at }): Label => ({ ...constellation, text: name.toUpperCase(), at: starDirection(at[0], at[1]), place: 'on' })),
  ]
}

/** In the order of `planets`; `update` puts them in their places. */
function planetLabels(): Label[] {
  const color = ink(tuning.planetColor, tuning.planetBrightness)
  return planets.map(({ name }) => ({ text: name, at: new Vector3(0, 1, 0), size: tuning.starSize, color, place: 'beside' }))
}

/** All the names written on one canvas, and a quad for each. */
function labelGeometry(labels: Label[], radius: number): { geometry: BufferGeometry; map: CanvasTexture } {
  // Drawn larger than it is shown, for sharp screens.
  const sharp = 3
  const width = 2048
  const row = 20 * sharp
  const pad = 4 * sharp
  const canvas = document.createElement('canvas')
  const pen = canvas.getContext('2d')!
  // The interface's font (.app in index.css).
  const family = getComputedStyle(document.querySelector('.app') ?? document.body).fontFamily
  const write = (label: Label) => {
    pen.font = `${label.place === 'on' ? 600 : 500} ${label.size * sharp}px ${family}`
    pen.letterSpacing = `${(label.place === 'on' ? 0.16 : 0.02) * label.size * sharp}px`
  }
  let x = 0
  let y = 0
  const placed = labels.map((label) => {
    write(label)
    const wide = Math.ceil(pen.measureText(label.text).width) + pad * 2
    if (x + wide > width) {
      x = 0
      y += row
    }
    const spot = { label, x, y, wide }
    x += wide
    return spot
  })
  canvas.width = width
  canvas.height = y + row
  pen.fillStyle = '#fff'
  pen.textBaseline = 'middle'

  const points: number[] = []
  const corners: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const index: number[] = []
  placed.forEach(({ label, x: left, y: top, wide }, i) => {
    write(label)
    pen.fillText(label.text, left + pad, top + row / 2)
    const at = label.at.clone().multiplyScalar(radius)
    const start = label.place === 'beside' ? tuning.gap - pad / sharp : -wide / sharp / 2
    const lift = label.place === 'under' ? -tuning.gap : 0
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      points.push(at.x, at.y, at.z)
      corners.push(start + (u * wide) / sharp, ((v - 0.5) * row) / sharp + lift, label.radius ?? 0)
      uvs.push((left + u * wide) / width, 1 - (top + (1 - v) * row) / canvas.height)
      colors.push(label.color.r, label.color.g, label.color.b)
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k))
  })
  const geometry = withNormals(new BufferGeometry(), points)
  geometry.setAttribute('corner', new Float32BufferAttribute(corners, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(index)
  return { geometry, map: new CanvasTexture(canvas) }
}
