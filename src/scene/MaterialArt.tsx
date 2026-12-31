import { memo, useId, type ReactNode } from 'react'
import type { MaterialDef } from '../game/materials.ts'
import { corners, facets, hand, level, rounded, type Point } from './drawingInk.ts'

/** Lighter for `by` above 0, darker below, -1..1. */
function shade(hex: string, by: number): string {
  const to = by > 0 ? 255 : 0
  const part = (at: number) => {
    const value = parseInt(hex.slice(at, at + 2), 16)
    return Math.round(value + (to - value) * Math.abs(by)).toString(16).padStart(2, '0')
  }
  return `#${part(1)}${part(3)}${part(5)}`
}

/** The names of this picture's own gradients: several are on the page at once. */
type Paint = (name: string) => string

type Body = { x: number; y: number; rx: number; ry: number; seed: number; fill: string; rough?: number; count?: number }

/** What a thing throws on the ground, away from the light at the top left. */
function Shadow({ x, y, rx }: { x: number; y: number; rx: number }) {
  return <ellipse cx={x + rx * 0.18} cy={y} rx={rx * 1.12} ry={rx * 0.26} fill="#000" opacity=".42" />
}

/** A rounded stone, lit from the top left. */
function Pebble({ x, y, rx, ry, seed, fill, rough = 0.07, count = 10, paint }: Body & { paint: Paint }) {
  const d = rounded(corners(x, y, rx, ry, seed, count, rough))
  return (
    <>
      <Shadow x={x} y={y + ry * 0.88} rx={rx} />
      <path d={d} fill={fill} />
      <path d={d} fill={paint('round')} />
    </>
  )
}

/** A ball with a glint: glass when `gloss` is 1. */
function Ball({ x, y, r, fill, gloss, paint }: { x: number; y: number; r: number; fill: string; gloss: number; paint: Paint }) {
  return (
    <>
      <Shadow x={x} y={y + r * 0.92} rx={r} />
      <circle cx={x} cy={y} r={r} fill={fill} />
      <circle cx={x} cy={y} r={r} fill={paint('round')} />
      <path d={`M${x + r * 0.72} ${y + r * 0.2}A${r * 0.75} ${r * 0.75} 0 0 1 ${x - r * 0.1} ${y + r * 0.74}`} fill="none" stroke="#e0a070" strokeWidth={r * 0.14} strokeLinecap="round" opacity={0.2 + gloss * 0.4} />
      <ellipse cx={x - r * 0.36} cy={y - r * 0.42} rx={r * 0.26} ry={r * 0.15} fill="#fff" opacity={0.15 + gloss * 0.75} transform={`rotate(-38 ${x - r * 0.36} ${y - r * 0.42})`} />
    </>
  )
}

/** A broken stone: flat faces round a high point, each as bright as it faces the light. */
function Shard({ x, y, rx, ry, seed, fill, rough = 0.18, count = 7, clear = false }: Body & { clear?: boolean }) {
  const rim = corners(x, y, rx, ry, seed, count, rough)
  const top = corners(x - rx * 0.12, y - ry * 0.26, rx * 0.5, ry * 0.42, seed + 3, count, 0.12)
  const lit = ([ax, ay]: Point, [bx, by]: Point) => {
    const [nx, ny] = [(ax + bx) / 2 - x, (ay + by) / 2 - y]
    return (-0.55 * (nx / rx) - 0.85 * (ny / ry)) * 0.42 - 0.12
  }
  return (
    <>
      <Shadow x={x} y={y + ry * 0.86} rx={rx} />
      <g strokeLinejoin="round" strokeWidth=".35" opacity={clear ? 0.86 : 1}>
        {rim.map((a, i) => {
          const j = (i + 1) % count
          const tint = shade(fill, lit(a, rim[j]))
          return <path key={i} d={facets([a, rim[j], top[j], top[i]])} fill={tint} stroke={tint} />
        })}
        <path d={facets(top)} fill={shade(fill, 0.3)} stroke={shade(fill, 0.42)} />
      </g>
    </>
  )
}

/** Loose grains over an ellipse: a few catch the light. */
function Grains({ x, y, rx, ry, seed, count, fill, size = 0.7 }: { x: number; y: number; rx: number; ry: number; seed: number; count: number; fill: string; size?: number }) {
  const random = hand(seed)
  return Array.from({ length: count }, (_, i) => {
    const angle = random() * Math.PI * 2
    const reach = Math.sqrt(random())
    const tone = random()
    return <circle key={i} cx={x + Math.cos(angle) * rx * reach} cy={y + Math.sin(angle) * ry * reach} r={size * (0.5 + random() * 0.7)} fill={shade(fill, tone > 0.86 ? 0.55 : tone * 0.5 - 0.3)} />
  })
}

/** A small dune of sand, bright on the side to the light, with grains strewn round its foot. */
function dune(fill: string, seed: number, glint: string, paint: Paint) {
  const crest = 'M5 48C13 43 19 27 31 23C36 21.5 39 27 43 33C48 41 53 45 60 48'
  return (
    <>
      <ellipse cx="34" cy="49" rx="29" ry="5" fill="#000" opacity=".35" />
      <Grains x={32} y={50} rx={28} ry={5} seed={seed} count={46} fill={fill} />
      <path d={`${crest}Q33 57 5 48Z`} fill={fill} />
      <path d={`${crest}Q33 57 5 48Z`} fill={paint('slope')} />
      <path d="M31 23C36 21.5 39 27 43 33C48 41 53 45 60 48Q48 53 36 53C41 43 38 31 31 23Z" fill="#000" opacity=".34" />
      <g fill="none" stroke="#fff" strokeWidth=".7" opacity=".16" strokeLinecap="round">
        <path d="M12 45.500Q21 43 27 33M16 48.500Q27 45 32 34M22 50.500Q32 47.5 35 38" />
      </g>
      <Grains x={25} y={42} rx={13} ry={7} seed={seed + 1} count={30} fill={fill} size={0.55} />
      <g fill={glint}>
        {([[20, 41, 0.8], [26, 34, 0.7], [29, 45, 0.9], [36, 47, 0.7], [14, 47, 0.7], [47, 50, 0.8]] as const).map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}
      </g>
    </>
  )
}

/** A pointed crystal from its foot at `x`, `y`. */
function Crystal({ x, y, w, h, turn, fill }: { x: number; y: number; w: number; h: number; turn: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`} strokeLinejoin="round" strokeWidth=".3">
      <path d={facets([[-w, 0], [-w, -h * 0.74], [0, -h], [w * 0.1, -h * 0.66], [w * 0.1, 0]])} fill={shade(fill, 0.35)} stroke={shade(fill, 0.6)} />
      <path d={facets([[w * 0.1, 0], [w * 0.1, -h * 0.66], [0, -h], [w, -h * 0.7], [w, 0]])} fill={shade(fill, -0.2)} stroke={shade(fill, 0.1)} />
    </g>
  )
}

/** One picture for each material, by its id, on a 64 × 64 grid. */
const pictures: Readonly<Record<string, (paint: Paint, colour: string) => ReactNode>> = {
  'basalt-sand': (paint) => dune('#34302f', 11, '#a9a29c', paint),
  'olivine-sand': (paint) => dune('#66753a', 23, '#d8e88c', paint),
  clay: (_, colour) => (
    <>
      <ellipse cx="33" cy="47" rx="27" ry="7" fill="#000" opacity=".4" />
      {([[17, 42, 11, 7, 4], [45, 43, 13, 7.5, 9], [31, 48, 12, 6, 14], [32, 34, 14, 8, 6]] as const).map(([x, y, rx, ry, seed], i) => {
        const plate = corners(x, y, rx, ry, seed, 6, 0.12)
        const under = plate.map(([px, py]) => [px + 0.5, py + 3] as const)
        return (
          <g key={i} strokeLinejoin="round">
            <path d={facets(under)} fill={shade(colour, -0.5)} stroke={shade(colour, -0.5)} strokeWidth="1" />
            <path d={facets(plate)} fill={shade(colour, 0.12 + (i % 2) * 0.1)} stroke={shade(colour, 0.36)} strokeWidth=".6" />
            <path d={`M${x - rx * 0.5} ${y}l${rx * 0.4} ${-ry * 0.2}l${rx * 0.2} ${ry * 0.4}M${x + rx * 0.1} ${y - ry * 0.5}l${rx * 0.3} ${ry * 0.3}`} fill="none" stroke={shade(colour, -0.4)} strokeWidth=".6" />
          </g>
        )
      })}
    </>
  ),
  magnetite: () => (
    <>
      <path d="M4 26Q32 18 60 26L62 54Q32 61 2 54Z" fill="#7d553d" />
      {Array.from({ length: 5 }, (_, i) => {
        const y = 26 + i * 6.2
        const wave = (x: number) => y + Math.sin(x / 7 + i * 1.7) * 1.3
        const deep = 1.7 + i * 0.35
        return (
          <g key={i} fill="none" strokeLinecap="round">
            <path d={level(6 - i * 0.6, 58 + i * 0.6, (x) => wave(x) + deep * 0.9, i + 3, 0.2)} stroke="#4a3022" strokeWidth={deep * 1.5} opacity=".7" />
            <path d={level(6 - i * 0.6, 58 + i * 0.6, wave, i + 3, 0.2)} stroke="#17151a" strokeWidth={deep * 1.6} />
            <path d={level(9, 54, (x) => wave(x) - deep * 0.5, i + 3, 0.2)} stroke="#8c86a0" strokeWidth=".55" strokeDasharray="5 3 1 4" />
          </g>
        )
      })}
      <Grains x={32} y={42} rx={27} ry={14} seed={8} count={34} fill="#262329" size={0.6} />
      <g fill="#dcd6ee"><circle cx="19" cy="32" r=".7" /><circle cx="41" cy="38" r=".8" /><circle cx="28" cy="45" r=".7" /><circle cx="48" cy="51" r=".8" /></g>
    </>
  ),
  'spherule-glass': (paint) => (
    <>
      {([[38, 25, 6], [15, 34, 5], [30, 38, 11], [50, 39, 6.5], [17, 49, 4], [43, 51, 5], [30, 54, 2.4], [56, 51, 2]] as const).map(([x, y, r], i) => (
        <Ball key={i} x={x} y={y} r={r} fill={i % 3 ? '#231f20' : '#332620'} gloss={1} paint={paint} />
      ))}
    </>
  ),
  'meteoric-iron': (paint) => (
    <>
      <Pebble x={32} y={36} rx={23} ry={17} seed={47} fill="#7b7472" rough={0.13} count={11} paint={paint} />
      {([[22, 30, 6, 4], [35, 26, 5.5, 3.5], [45, 34, 5, 4.5], [31, 38, 6, 4.5], [18, 40, 4, 3.5], [42, 45, 5, 3], [28, 47, 4.5, 2.5]] as const).map(([x, y, rx, ry], i) => (
        <g key={i}>
          <path d={rounded(corners(x, y, rx, ry, i + 60, 8, 0.12))} fill="#231d1e" opacity=".62" />
          <path d={`M${x - rx * 0.4} ${y + ry * 0.85}Q${x + rx * 0.5} ${y + ry} ${x + rx * 0.9} ${y + ry * 0.1}`} fill="none" stroke="#e8e0da" strokeWidth=".9" strokeLinecap="round" opacity=".8" />
        </g>
      ))}
      <path d="M14 29Q18 21 27 20" fill="none" stroke="#fff" strokeWidth="1.1" strokeLinecap="round" opacity=".55" />
      <Shard x={54} y={53} rx={4} ry={2.8} seed={5} fill="#7b7472" />
      <Shard x={11} y={54} rx={3} ry={2} seed={8} fill="#7b7472" />
    </>
  ),
  'river-pebbles': (paint) => (
    <>
      {([[42, 27, 10, 6, 14, '#96705a'], [22, 29, 12, 7.5, 13, '#cbb08e'], [51, 40, 9, 6, 21, '#a85f45'], [13, 43, 9.5, 6, 15, '#837d7c'], [33, 42, 13, 7.5, 16, '#dcc7a4'], [48, 52, 8, 4.5, 18, '#8d8683'], [23, 54, 8, 4.5, 19, '#b59a7d']] as const).map(([x, y, rx, ry, seed, fill], i) => (
        <Pebble key={i} x={x} y={y} rx={rx} ry={ry} seed={seed} fill={fill} paint={paint} />
      ))}
      <path d="M12 27q10-4 20 0M23 41q10-4 20 0" fill="none" stroke="#7a5f45" strokeWidth=".8" opacity=".6" />
    </>
  ),
  hematite: (paint) => (
    <>
      {([[20, 28, 8], [47, 27, 6], [12, 44, 5], [51, 43, 7.5], [24, 51, 5.5], [42, 55, 3.5]] as const).map(([x, y, r], i) => (
        <Ball key={i} x={x} y={y} r={r} fill={i % 2 ? '#5f6070' : '#6e6d79'} gloss={0.35} paint={paint} />
      ))}
      <Ball x={33} y={41} r={10} fill="#5a5a67" gloss={0.2} paint={paint} />
      <ellipse cx="35.5" cy="41" rx="7.4" ry="9.3" fill="#a19ea9" />
      <g fill="none" stroke="#6d6a78"><ellipse cx="35.5" cy="41" rx="5" ry="6.4" strokeWidth=".8" /><ellipse cx="35.5" cy="41" rx="2.4" ry="3.2" strokeWidth=".8" /></g>
    </>
  ),
  carbonate: (_, colour) => (
    <>
      <Shard x={41} y={28} rx={15} ry={11} seed={12} fill={shade(colour, -0.12)} count={6} />
      <Shard x={23} y={38} rx={18} ry={13} seed={31} fill={colour} count={6} />
      <Shard x={48} y={48} rx={11} ry={7} seed={7} fill={shade(colour, -0.06)} count={6} />
      <Shard x={28} y={55} rx={5} ry={3.2} seed={4} fill={colour} count={5} />
    </>
  ),
  gypsum: (_, colour) => (
    <>
      <Shadow x={32} y={52} rx={24} />
      <Crystal x={24} y={50} w={4} h={29} turn={-38} fill={colour} />
      <Crystal x={41} y={50} w={4} h={30} turn={36} fill={colour} />
      <Crystal x={28} y={51} w={4.6} h={38} turn={-14} fill={colour} />
      <Crystal x={38} y={51} w={4.4} h={35} turn={15} fill={colour} />
      <Crystal x={33} y={53} w={4.8} h={29} turn={2} fill={colour} />
      <Shard x={32} y={52} rx={20} ry={5} seed={6} fill="#9a6042" count={9} />
    </>
  ),
  opal: () => (
    <>
      <Shard x={32} y={39} rx={26} ry={17} seed={21} fill="#cdbfb2" count={8} rough={0.12} />
      <g fill="none" strokeLinecap="round">
        {['#f6e7d8', '#e9c3c9', '#bfe0dc', '#f4e6b4', '#cbc6ea'].map((tint, i) => (
          <path key={tint} d={level([20, 14, 12, 14, 19][i], [43, 50, 52, 50, 45][i], (x) => 29 + i * 4.8 + Math.sin(x / 4.5 + i) * 1.2, i + 5, 0.3)} stroke={tint} strokeWidth="1.9" opacity=".7" />
        ))}
      </g>
      <path d="M17 28Q24 23 33 23" fill="none" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" opacity=".8" />
    </>
  ),
  sulfur: (_, colour) => (
    <>
      <Shard x={32} y={49} rx={25} ry={8} seed={16} fill="#8b6f3c" count={9} />
      <Crystal x={17} y={47} w={5} h={18} turn={-28} fill={colour} />
      <Crystal x={48} y={47} w={5.5} h={20} turn={27} fill={colour} />
      <Crystal x={26} y={48} w={7} h={31} turn={-8} fill={colour} />
      <Crystal x={39} y={49} w={6.5} h={25} turn={12} fill={colour} />
      <Shard x={31} y={50} rx={8} ry={5} seed={9} fill={colour} count={6} />
    </>
  ),
  ice: (_, colour) => (
    <>
      <Shard x={41} y={30} rx={14} ry={14} seed={19} fill={shade(colour, -0.12)} count={6} clear />
      <Shard x={25} y={38} rx={18} ry={15} seed={28} fill={colour} count={7} clear />
      <Shard x={50} y={50} rx={8} ry={5} seed={3} fill={colour} count={5} clear />
      <path d="M17 33l7 5l-3 8M30 30l3 8l8 3M41 24l-2 7" fill="none" stroke="#fff" strokeWidth=".8" opacity=".75" />
    </>
  ),
  pallasite: (paint) => (
    <>
      <Pebble x={32} y={37} rx={25} ry={18} seed={53} fill="#b4b6ba" rough={0.08} count={11} paint={paint} />
      {([[20, 31, 6, 5], [33, 26, 6, 4.5], [45, 33, 6, 6], [32, 38, 6.5, 5.5], [19, 43, 5, 4.5], [44, 46, 5, 4], [31, 49, 5, 3.3], [11, 37, 2.6, 3], [53, 39, 2.2, 3]] as const).map(([x, y, rx, ry], i) => {
        const points = corners(x, y, rx, ry, i + 70, 6, 0.12)
        const fill = ['#a3ad3a', '#c2b442', '#7f9430'][i % 3]
        return (
          <g key={i}>
            <path d={facets(points)} fill={fill} stroke="#4c4f4a" strokeWidth=".5" />
            <path d={facets([[x, y], points[2], points[3], points[4]])} fill="#fbf7b0" opacity=".5" />
            <path d={facets([[x, y], points[0], points[1]])} fill="#2c3a0c" opacity=".35" />
          </g>
        )
      })}
    </>
  ),
}

/** A specimen of a material, lit on a dark tile. Not found, only a question mark. */
export const MaterialArt = memo(function MaterialArt({ def, found }: { def: MaterialDef; found: boolean }) {
  const id = useId()
  const paint: Paint = (name) => `url(#${id}${name})`
  return (
    <svg className="resource-art" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}back`} cx=".4" cy=".3" r=".8">
          <stop offset="0" stopColor="#6d4631" />
          <stop offset="1" stopColor="#1d130e" />
        </radialGradient>
        <radialGradient id={`${id}round`} cx=".34" cy=".26" r=".8">
          <stop offset="0" stopColor="#fff" stopOpacity=".5" />
          <stop offset=".4" stopColor="#fff" stopOpacity=".04" />
          <stop offset=".62" stopColor="#000" stopOpacity=".12" />
          <stop offset="1" stopColor="#000" stopOpacity=".62" />
        </radialGradient>
        <linearGradient id={`${id}slope`} x1=".1" y1=".1" x2=".8" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".34" />
          <stop offset="1" stopColor="#000" stopOpacity=".2" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="10" fill={paint('back')} />
      {found ? pictures[def.id]?.(paint, def.colour) : (
        <text x="32" y="40" textAnchor="middle" fontSize="22" fill="#ffffff8c">?</text>
      )}
    </svg>
  )
})
