import { Suspense, useEffect, useMemo } from 'react'
import {
  BufferAttribute,
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearSRGBColorSpace,
  PlaneGeometry,
  RepeatWrapping,
} from 'three'
import { rangeMarkers, terrainTuning } from '../config/tuning.ts'
import { fbm, hash2 } from '../game/noise.ts'
import { terrainHeight } from '../game/terrain.ts'
import { Rocks } from './Rocks.tsx'

const pebbleResolution = 256
const sandCells = 32
const pebbleCount = 2048
const pebbleSeed = 81
const hazeHex = '#d3a078'
const edgeFade = 16

type TerrainChunkProps = {
  color: string
  lod?: number
  centerX?: number
  centerZ?: number
  size?: number
  /** Shadow maps stay off until a quality setting turns them on. */
  shadows?: boolean
}

export function Terrain({ color }: { color: string }) {
  return (
    <group>
      <TerrainChunk color={color} lod={0} shadows={false} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <ringGeometry args={[11.2, 14, 64]} />
        <meshStandardMaterial color="#e0b898" roughness={1} side={DoubleSide} />
      </mesh>
      <mesh position={[0, 0.05, -2.2]}>
        <boxGeometry args={[0.3, 0.02, 4.2]} />
        <meshStandardMaterial color="#7a5244" roughness={1} />
      </mesh>
      {rangeMarkers.map((marker) => {
        const ground = terrainHeight(0, marker.z, terrainTuning)
        return (
          <mesh key={marker.z} position={[0, ground + marker.height / 2, marker.z]}>
            <boxGeometry args={[0.45, marker.height, 0.45]} />
            <meshStandardMaterial color="#f0dcc8" roughness={1} />
          </mesh>
        )
      })}
    </group>
  )
}

function TerrainChunk({
  color,
  lod = 0,
  centerX = 0,
  centerZ = 0,
  size = terrainTuning.size,
  shadows = false,
}: TerrainChunkProps) {
  const geometry = useMemo(
    () => buildChunkGeometry(lod, centerX, centerZ, size),
    [lod, centerX, centerZ, size],
  )
  const grain = useMemo(() => createGrainTexture(), [])
  const bounds = useMemo(
    () => ({
      minX: centerX - size / 2,
      maxX: centerX + size / 2,
      minZ: centerZ - size / 2,
      maxZ: centerZ + size / 2,
    }),
    [centerX, centerZ, size],
  )

  useEffect(() => {
    return () => geometry.dispose()
  }, [geometry])

  useEffect(() => {
    return () => grain.dispose()
  }, [grain])

  return (
    <group>
      <mesh geometry={geometry} castShadow={shadows} receiveShadow={shadows}>
        <meshStandardMaterial
          map={grain}
          vertexColors
          roughness={0.98}
          metalness={0}
          color={color}
        />
      </mesh>
      <Suspense fallback={null}>
        <Rocks lod={lod} bounds={bounds} shadows={shadows} dustMap={grain} />
      </Suspense>
    </group>
  )
}

function chunkSegments(lod: number): number {
  // Higher lod halves the grid; that seam is where later chunks will meet.
  return Math.max(8, Math.floor(terrainTuning.segments / 2 ** lod))
}

function buildChunkGeometry(lod: number, centerX: number, centerZ: number, size: number): PlaneGeometry {
  const segments = chunkSegments(lod)
  const geometry = new PlaneGeometry(size, size, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(centerX, 0, centerZ)

  const position = geometry.attributes.position
  for (let index = 0; index < position.count; index += 1) {
    const height = terrainHeight(position.getX(index), position.getZ(index), terrainTuning)
    position.setY(index, height)
  }
  position.needsUpdate = true
  geometry.computeVertexNormals()

  const sand = new Color('#8f6848')
  const dust = new Color('#a07858')
  const pale = new Color('#b48c68')
  const deeper = new Color('#6e4e38')
  const soil = new Color('#624432')
  const haze = new Color(hazeHex)
  const vertex = new Color()
  const colors = new Float32Array(position.count * 3)
  const normal = geometry.attributes.normal
  const uv = geometry.attributes.uv
  const half = size / 2
  const slopeFull = (4 * Math.PI) / 180

  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index)
    const z = position.getZ(index)
    const mottling = fbm(x, z, 7, 3, terrainTuning.seed + 40) * 0.5 + 0.5
    const drift = fbm(x, z, 24, 3, terrainTuning.seed + 90) * 0.5 + 0.5
    const slope = Math.acos(Math.min(1, Math.max(-1, normal.getY(index))))
    const soilWeight = Math.min(1, slope / slopeFull) * 0.35
    const inset = half - Math.max(Math.abs(x - centerX), Math.abs(z - centerZ))
    const edge = Math.min(1, Math.max(0, (edgeFade - inset) / edgeFade))

    vertex.copy(sand)
    vertex.lerp(dust, mottling * 0.45)
    vertex.lerp(pale, drift * 0.4)
    vertex.lerp(deeper, (1 - drift) * 0.22)
    vertex.lerp(soil, soilWeight)
    vertex.lerp(haze, edge)
    colors[index * 3] = vertex.r
    colors[index * 3 + 1] = vertex.g
    colors[index * 3 + 2] = vertex.b
    uv.setXY(index, x / 3.5, z / 3.5)
  }

  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  uv.needsUpdate = true
  geometry.computeBoundingSphere()
  return geometry
}

function fade01(t: number): number {
  return t * t * (3 - 2 * t)
}

function wrapIndex(index: number, period: number): number {
  const wrapped = index % period
  return wrapped < 0 ? wrapped + period : wrapped
}

function periodicValue(x: number, z: number, period: number, seed: number): number {
  const x0 = Math.floor(x)
  const z0 = Math.floor(z)
  const tx = fade01(x - x0)
  const tz = fade01(z - z0)
  const x0w = wrapIndex(x0, period)
  const z0w = wrapIndex(z0, period)
  const x1w = wrapIndex(x0 + 1, period)
  const z1w = wrapIndex(z0 + 1, period)
  const v00 = hash2(x0w, z0w, seed)
  const v10 = hash2(x1w, z0w, seed)
  const v01 = hash2(x0w, z1w, seed)
  const v11 = hash2(x1w, z1w, seed)
  const alongX0 = v00 + (v10 - v00) * tx
  const alongX1 = v01 + (v11 - v01) * tx
  return alongX0 + (alongX1 - alongX0) * tz
}

function clampByte(value: number): number {
  return Math.round(Math.min(255, Math.max(0, value)))
}

function detailByte(value: number): number {
  return Math.round(Math.min(250, Math.max(96, value)))
}

function ellipseDist(dx: number, dy: number, rx: number, ry: number, cos: number, sin: number): number {
  const localX = dx * cos + dy * sin
  const localY = -dx * sin + dy * cos
  return Math.hypot(localX / rx, localY / ry)
}

function edgeShifts(cx: number, cy: number, reach: number, size: number): Array<[number, number]> {
  const shifts: Array<[number, number]> = [[0, 0]]
  const left = cx - reach < 0
  const right = cx + reach >= size
  const up = cy - reach < 0
  const down = cy + reach >= size
  if (left) shifts.push([size, 0])
  if (right) shifts.push([-size, 0])
  if (up) shifts.push([0, size])
  if (down) shifts.push([0, -size])
  if (left && up) shifts.push([size, size])
  if (left && down) shifts.push([size, -size])
  if (right && up) shifts.push([-size, size])
  if (right && down) shifts.push([-size, -size])
  return shifts
}

function shadePixel(data: Uint8Array, size: number, x: number, y: number, amount: number) {
  if (amount <= 0) return
  const offset = (y * size + x) * 4
  const strength = Math.min(0.16, amount)
  data[offset] = Math.round(data[offset] * (1 - strength * 0.72))
  data[offset + 1] = Math.round(data[offset + 1] * (1 - strength))
  data[offset + 2] = Math.round(data[offset + 2] * (1 - strength * 1.08))
}

function blendPixel(
  data: Uint8Array,
  size: number,
  x: number,
  y: number,
  red: number,
  green: number,
  blue: number,
  coverage: number,
) {
  const mix = Math.min(1, Math.max(0, coverage))
  if (mix <= 0) return
  const offset = (y * size + x) * 4
  const keep = 1 - mix
  data[offset] = Math.round(data[offset] * keep + red * mix)
  data[offset + 1] = Math.round(data[offset + 1] * keep + green * mix)
  data[offset + 2] = Math.round(data[offset + 2] * keep + blue * mix)
}

function fillSand(data: Uint8Array, size: number) {
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * sandCells
      const v = (y / size) * sandCells
      let sum = 0
      let amplitude = 1
      let frequency = 1
      let amplitudeSum = 0
      for (let octave = 0; octave < 4; octave += 1) {
        const period = sandCells * frequency
        sum += periodicValue(u * frequency, v * frequency, period, 11 + octave * 17) * amplitude
        amplitudeSum += amplitude
        amplitude *= 0.5
        frequency *= 2
      }
      const mottling = sum / amplitudeSum
      const fine = periodicValue(u * 2, v * 2, sandCells * 2, 47)
      const warm = periodicValue(u * 0.5, v * 0.5, sandCells / 2, 53) - 0.5
      const lift = 176 + (mottling - 0.5) * 14 + (fine - 0.5) * 6
      const offset = (y * size + x) * 4
      data[offset] = clampByte(lift + 3 + warm * 2)
      data[offset + 1] = clampByte(lift + warm)
      data[offset + 2] = clampByte(lift - 2 - warm)
      data[offset + 3] = 255
    }
  }
}

function pebbleShape(index: number): { radius: number; pass: number } {
  const roll = hash2(index, 5, pebbleSeed)
  const jitter = hash2(index, 9, pebbleSeed)
  if (roll < 0.84) return { radius: 0.9 + jitter * 0.7, pass: 0 }
  if (roll < 0.96) return { radius: 1.7 + jitter * 0.8, pass: 1 }
  return { radius: 2.6 + jitter * 1.1, pass: 2 }
}

function pebbleChannels(index: number): [number, number, number] {
  const roll = hash2(index, 21, pebbleSeed)
  const jitter = (hash2(index, 23, pebbleSeed) - 0.5) * 14
  if (roll < 0.62) return [198 + jitter, 186 + jitter * 0.8, 168 + jitter * 0.65]
  if (roll < 0.86) return [220 + jitter * 0.35, 210 + jitter * 0.35, 194 + jitter * 0.3]
  return [132 + jitter * 0.4, 114 + jitter * 0.35, 98 + jitter * 0.25]
}

function paintPebble(data: Uint8Array, size: number, index: number, radius: number) {
  const cx = hash2(index, 3, pebbleSeed) * size
  const cy = hash2(index, 17, pebbleSeed) * size
  const aspect = 0.75 + hash2(index, 11, pebbleSeed) * 0.5
  let rx = radius
  let ry = radius * aspect
  const major = Math.max(rx, ry)
  if (major > 6) {
    const scale = 6 / major
    rx *= scale
    ry *= scale
  }
  const rotation = hash2(index, 13, pebbleSeed) * Math.PI
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const angle = 0.62 + (hash2(index, 29, pebbleSeed) - 0.5) * 0.8
  const shadowOffset = Math.min(1, 0.62 + radius * 0.16)
  const shadowDx = Math.cos(angle) * shadowOffset
  const shadowDy = Math.sin(angle) * shadowOffset
  const lightX = -Math.cos(angle)
  const lightY = -Math.sin(angle)
  const [red, green, blue] = pebbleChannels(index)
  const reach = Math.ceil(Math.max(rx, ry) + 2)
  const meanRadius = (rx + ry) * 0.5
  const shifts = edgeShifts(cx, cy, reach, size)

  for (let shiftIndex = 0; shiftIndex < shifts.length; shiftIndex += 1) {
    const shift = shifts[shiftIndex]
    const originX = cx + shift[0]
    const originY = cy + shift[1]
    const minX = Math.max(0, Math.floor(originX - reach))
    const maxX = Math.min(size - 1, Math.ceil(originX + reach))
    const minY = Math.max(0, Math.floor(originY - reach))
    const maxY = Math.min(size - 1, Math.ceil(originY + reach))
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x + 0.5 - originX
        const dy = y + 0.5 - originY
        const body = ellipseDist(dx, dy, rx, ry, cos, sin)
        const shadow = ellipseDist(dx - shadowDx, dy - shadowDy, rx, ry, cos, sin)
        if (body > 1 && shadow <= 1) {
          const softness = Math.min(1, (1 - shadow) * meanRadius * 2.2)
          shadePixel(data, size, x, y, softness * 0.12)
        }
        if (body < 1.12) {
          const coverage = body <= 0.84 ? 1 : (1.12 - body) / 0.28
          const light = (dx * lightX + dy * lightY) / meanRadius
          const shade = (0.28 - Math.min(body, 1)) * 7 + light * 6
          blendPixel(
            data,
            size,
            x,
            y,
            detailByte(red + shade),
            detailByte(green + shade * 0.9),
            detailByte(blue + shade * 0.7),
            coverage,
          )
        }
      }
    }
  }
}

function createGrainTexture(): DataTexture {
  const size = pebbleResolution
  const data = new Uint8Array(size * size * 4)
  fillSand(data, size)
  for (let pass = 2; pass >= 0; pass -= 1) {
    for (let index = 0; index < pebbleCount; index += 1) {
      const pebble = pebbleShape(index)
      if (pebble.pass !== pass) continue
      paintPebble(data, size, index, pebble.radius)
    }
  }
  const texture = new DataTexture(data, size, size)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.colorSpace = LinearSRGBColorSpace
  texture.needsUpdate = true
  return texture
}
