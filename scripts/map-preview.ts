/**
 * Render the map layout to docs/map.svg: the blocked-out terrain from
 * src/game/map.ts, hillshaded and coloured by height, with Percy's route, the
 * stops, the climb, the ledges and the labels from src/config/map.ts.
 *
 * The picture is drawn from the same layout the game uses, so it cannot drift.
 * It is for people; agents should read docs/map.md and src/config/map.ts.
 *
 *     node scripts/map-preview.ts
 */
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { mapLabels, mapLayout, offRouteFlights, roverRoutePlan, routeStops, type PlanPoint } from '../src/config/map.ts'
import { mapHeight } from '../src/game/map.ts'

const metresPerPixel = 6
const { minX, maxX, minZ, maxZ } = mapLayout.bounds
const maxN = -minZ
const width = Math.round((maxX - minX) / metresPerPixel)
const height = Math.round((maxZ - minZ) / metresPerPixel)

/** Height colour stops: lake floor, shore, plateau, volcanic table, volcano. */
const ramp: readonly [number, [number, number, number]][] = [
  [-40, [150, 120, 95]],
  [0, [214, 190, 160]],
  [30, [226, 205, 172]],
  [100, [205, 160, 118]],
  [300, [170, 118, 82]],
  [420, [110, 80, 64]],
  [700, [130, 110, 100]],
  [1000, [215, 205, 195]],
]

function colourAt(h: number): [number, number, number] {
  if (h <= ramp[0][0]) return ramp[0][1]
  for (let i = 1; i < ramp.length; i += 1) {
    const [h1, c1] = ramp[i]
    if (h <= h1) {
      const [h0, c0] = ramp[i - 1]
      const t = (h - h0) / (h1 - h0)
      return [0, 1, 2].map((k) => c0[k] + (c1[k] - c0[k]) * t) as [number, number, number]
    }
  }
  return ramp[ramp.length - 1][1]
}

function toPixel([east, north]: PlanPoint): [number, number] {
  return [(east - minX) / metresPerPixel, (maxN - north) / metresPerPixel]
}

// Heights, one per pixel centre. World z is south, so row 0 is the north edge.
const heights = new Float32Array(width * height)
for (let row = 0; row < height; row += 1) {
  const z = minZ + (row + 0.5) * metresPerPixel
  for (let col = 0; col < width; col += 1) {
    heights[row * width + col] = mapHeight(minX + (col + 0.5) * metresPerPixel, z, mapLayout)
  }
}

// Hillshade lit from the north-west, mixed into the height colour.
const rgb = Buffer.alloc(height * (1 + width * 3))
const light = { x: -0.5, y: 0.7, z: -0.5 }
const lightLength = Math.hypot(light.x, light.y, light.z)
for (let row = 0; row < height; row += 1) {
  rgb[row * (1 + width * 3)] = 0 // PNG filter: none
  for (let col = 0; col < width; col += 1) {
    const at = (r: number, c: number) =>
      heights[Math.min(height - 1, Math.max(0, r)) * width + Math.min(width - 1, Math.max(0, c))]
    const dx = (at(row, col + 1) - at(row, col - 1)) / (2 * metresPerPixel)
    const dz = (at(row + 1, col) - at(row - 1, col)) / (2 * metresPerPixel)
    const normalLength = Math.hypot(dx, 1, dz)
    const shade = Math.max(0, (-dx * light.x + light.y - dz * light.z) / (normalLength * lightLength))
    const colour = colourAt(heights[row * width + col])
    const offset = row * (1 + width * 3) + 1 + col * 3
    for (let k = 0; k < 3; k += 1) rgb[offset + k] = Math.min(255, Math.round(colour[k] * (0.35 + 0.8 * shade)))
  }
}

function png(w: number, h: number, raw: Buffer): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (data: Buffer) => {
    let c = 0xffffffff
    for (const byte of data) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc(body), body.length + 4)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(w, 0)
  header.writeUInt32BE(h, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const points = (line: readonly PlanPoint[]) =>
  line
    .map(toPixel)
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ')
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const label = (x: number, y: number, text: string, size: number, weight = 400) =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" font-weight="${weight}" text-anchor="middle" paint-order="stroke" stroke="#fff" stroke-width="3" stroke-opacity="0.8">${escape(text)}</text>`

const parts: string[] = []
parts.push(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Helvetica, Arial, sans-serif" fill="#1a1a1a">`,
  `<image width="${width}" height="${height}" href="data:image/png;base64,${png(width, height, rgb).toString('base64')}"/>`,
)
for (const flight of offRouteFlights) {
  parts.push(`<polyline points="${points(flight)}" fill="none" stroke="#1a1a1a" stroke-width="2" stroke-dasharray="6 5"/>`)
}
parts.push(`<polyline points="${points(roverRoutePlan)}" fill="none" stroke="#1a1a1a" stroke-width="3" stroke-linejoin="round"/>`)
// The lava tube under its roof, between the skylights.
parts.push(`<polyline points="${points(mapLayout.tube.points)}" fill="none" stroke="#111" stroke-width="2" stroke-dasharray="2 3"/>`)
for (const light of mapLayout.skylights) {
  const [x, y] = toPixel(light.at)
  parts.push(`<circle cx="${x}" cy="${y}" r="4" fill="#111" stroke="#fff"/>`)
}
for (const ledge of mapLayout.volcano.ledges) {
  const [x, y] = toPixel(ledge.at)
  parts.push(`<path d="M${x} ${y - 6}L${x + 6} ${y + 5}L${x - 6} ${y + 5}Z" fill="#fff" stroke="#1a1a1a"/>`)
  parts.push(label(x + 8, y + 18, `${ledge.name} +${ledge.top}`, 11))
}
for (const item of mapLabels) {
  const [x, y] = toPixel(item.at)
  parts.push(label(x, y, item.name, item.minor ? 11 : 15, item.minor ? 400 : 700))
}
// Stop 0 is the pad at the start of the route.
const stops: [string, PlanPoint][] = [['0', [0, 0]], ...routeStops.map((stop): [string, PlanPoint] => [stop.name.split(' ')[0], stop.at])]
for (const [number, at] of stops) {
  const [x, y] = toPixel(at)
  parts.push(`<circle cx="${x}" cy="${y}" r="9" fill="#1a1a1a" stroke="#fff" stroke-width="1.5"/>`)
  parts.push(`<text x="${x}" y="${y + 4}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">${number}</text>`)
}
// Scale bar and north arrow, bottom left.
const bar = 1000 / metresPerPixel
parts.push(
  `<rect x="20" y="${height - 30}" width="${bar}" height="6" fill="#1a1a1a"/>`,
  label(20 + bar / 2, height - 36, '1 km', 12, 700),
  `<path d="M${40 + bar} ${height - 24}l8 -26l8 26l-8 -6z" fill="#1a1a1a"/>`,
  label(48 + bar, height - 54, 'N', 12, 700),
  '</svg>',
)

const out = new URL('../docs/map.svg', import.meta.url)
writeFileSync(out, parts.join('\n'))
console.log(`Wrote ${out.pathname}: ${width} × ${height} px at ${metresPerPixel} m per pixel`)
