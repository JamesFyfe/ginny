import { memo, type ReactNode } from 'react'
import type { JournalLabel } from '../game/journal.ts'
import { corners, facets, hand, inkLine, level, rounded, type Point } from './journalInk.ts'

/**
 * The field journal's drawings: ink and a wash of colour on paper, on a 160 × 100 grid.
 * A list row shows the middle square without the notes, so the subject stays within x 30–130.
 */
export const JournalArt = memo(function JournalArt({ id, name, labels }: { id: string; name?: string; labels?: readonly JournalLabel[] }) {
  return (
    <svg
      className={labels ? 'journal-art' : 'journal-art small'}
      viewBox="0 0 160 100"
      preserveAspectRatio="xMidYMid slice"
      {...(name ? { role: 'img', 'aria-label': `Drawing: ${name}` } : { 'aria-hidden': true })}
    >
      <rect width="160" height="100" fill={paper} />
      <g fill="#b98d55" opacity=".1">
        <path d={rounded(corners(22, 82, 30, 20, 3, 9, 0.2))} />
        <path d={rounded(corners(142, 12, 26, 16, 8, 9, 0.2))} />
      </g>
      <g stroke={ink} strokeWidth={labels ? 0.7 : 1.1} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {drawings[id]?.()}
      </g>
      {labels?.map((label) => <Note key={label.text} {...label} />)}
    </svg>
  )
})

const paper = '#ecdfc4'
const ink = '#43301f'

function Note({ text, at: [x, y], to }: JournalLabel) {
  const right = x > to[0]
  const below = y > to[1]
  // The line leaves the words on the side nearest what they name.
  const from: Point = [x, below ? y - 5.4 : y + 1.8]
  const bend: Point = [(from[0] * 0.65 + to[0] * 0.35), (from[1] * 0.35 + to[1] * 0.65)]
  return (
    <g className="journal-note">
      <path d={`M${from.join(' ')}Q${bend.join(' ')} ${to.join(' ')}`} fill="none" stroke={paper} strokeWidth="1.6" opacity=".7" />
      <path d={`M${from.join(' ')}Q${bend.join(' ')} ${to.join(' ')}`} fill="none" stroke="#8c4a2b" strokeWidth=".5" />
      <circle cx={to[0]} cy={to[1]} r="1" fill="#8c4a2b" stroke={paper} strokeWidth=".4" />
      <text x={Math.max(5, Math.min(155, x + (right ? 14 : -14)))} y={y} textAnchor={right ? 'end' : 'start'} fill="#6f3a22">
        {text}
      </text>
    </g>
  )
}

/** Colour laid on a little outside the lines. */
function Wash({ d, fill, opacity = 0.75 }: { d: string; fill: string; opacity?: number }) {
  return <path d={d} fill={fill} stroke="none" opacity={opacity} transform="translate(.7 .6)" />
}

type StoneProps = { x: number; y: number; rx: number; ry: number; seed: number; fill: string; angular?: boolean; rough?: number; children?: ReactNode }

/** A stone, shaded with a few strokes on the side away from the light. */
function Stone({ x, y, rx, ry, seed, fill, angular = false, rough = angular ? 0.16 : 0.07, children }: StoneProps) {
  const points = corners(x, y, rx, ry, seed, angular ? 7 : 10, rough)
  const d = angular ? facets(points) : rounded(points)
  const hub: Point = [x - rx * 0.15, y - ry * 0.25]
  return (
    <g>
      <Wash d={d} fill={fill} opacity={0.88} />
      {angular ? (
        <>
          <path d={facets([hub, points[0], points[1]])} fill="#fff" opacity=".22" stroke="none" />
          <path d={facets([hub, points[3], points[4]])} fill="#1c0f06" opacity=".2" stroke="none" />
          <path d={[0, 1, 3, 4].map((i) => `M${hub.join(' ')}L${points[i].join(' ')}`).join('')} strokeWidth=".45" />
        </>
      ) : (
        <>
          <ellipse cx={x - rx * 0.3} cy={y - ry * 0.35} rx={rx * 0.35} ry={ry * 0.22} fill="#fff" opacity=".28" stroke="none" />
          <path
            d={[0.5, 0.64, 0.78].map((at) => `M${x + rx * at} ${y + ry * (0.72 - at * 0.55)}L${x + rx * (at - 0.26)} ${y + ry * (1.05 - at * 0.42)}`).join('')}
            strokeWidth=".45"
            opacity=".7"
          />
        </>
      )}
      {children}
      <path d={d} />
    </g>
  )
}

/** Loose grains spread over an ellipse. */
function Grains({ x, y, rx, ry, seed, count, fill, size = 1 }: { x: number; y: number; rx: number; ry: number; seed: number; count: number; fill: string; size?: number }) {
  const random = hand(seed)
  return (
    <g fill={fill} strokeWidth=".3">
      {Array.from({ length: count }, (_, i) => {
        const angle = random() * Math.PI * 2
        const reach = Math.sqrt(random())
        return <circle key={i} cx={x + Math.cos(angle) * rx * reach} cy={y + Math.sin(angle) * ry * reach} r={size * (0.5 + random() * 0.6)} />
      })}
    </g>
  )
}

/** The ground a specimen stands on. */
function Ground({ y = 78, seed = 1, fill = '#c98f62' }: { y?: number; seed?: number; fill?: string }) {
  return (
    <>
      <Wash d={`${level(6, 154, y, seed, 0.8)}L146 ${y + 11}L18 ${y + 12}Z`} fill={fill} opacity={0.3} />
      <path d={level(8, 152, y, seed, 0.8)} strokeWidth=".5" />
      <path d={`M30 ${y + 5}h9M58 ${y + 8}h6M112 ${y + 4}h11M92 ${y + 9}h5`} strokeWidth=".4" opacity=".6" />
    </>
  )
}

/** Grains seen through a hand lens. */
function Lens({ x, y, r, children }: { x: number; y: number; r: number; children: ReactNode }) {
  return (
    <g>
      <path d={`M${x + r * 0.72} ${y + r * 0.72}l${r * 0.62} ${r * 0.62}`} strokeWidth="3.6" />
      <path d={`M${x + r * 0.8} ${y + r * 0.8}l${r * 0.5} ${r * 0.5}`} stroke="#b9763f" strokeWidth="2.2" />
      <circle cx={x} cy={y} r={r} fill="#f7efdc" strokeWidth="1.6" />
      {children}
      <path d={`M${x - r * 0.75} ${y - r * 0.25}A${r * 0.8} ${r * 0.8} 0 0 1 ${x - r * 0.2} ${y - r * 0.77}`} stroke="#fff" strokeWidth="1.3" />
    </g>
  )
}

/** A drift of sand under a hand lens: what the sands share. */
function sand(fill: string, seed: number, inLens: ReactNode) {
  const top = inkLine([[14, 76], [34, 62], [58, 51], [84, 58], [112, 70], [148, 77]], seed, 0.8)
  return (
    <>
      <Ground y={77} seed={seed} />
      <Wash d={`${top}Q84 86 14 76Z`} fill={fill} opacity={0.8} />
      <Grains x={66} y={71} rx={40} ry={8} seed={seed} count={70} fill={fill} />
      <Grains x={82} y={84} rx={56} ry={4} seed={seed + 1} count={24} fill={fill} size={0.8} />
      <path d={top} />
      <Lens x={104} y={38} r={20}>
        {inLens}
      </Lens>
    </>
  )
}

/** A pointed crystal with its faces, standing at `x`, `y`. */
function Crystal({ x, y, w, h, turn = 0, fill, blunt = false }: { x: number; y: number; w: number; h: number; turn?: number; fill: string; blunt?: boolean }) {
  const outline: Point[] = blunt
    ? [[-w, 0], [-w, -h * 0.82], [-w * 0.3, -h], [w * 0.9, -h * 0.86], [w, 0]]
    : [[-w * 0.35, 0], [-w, -h * 0.4], [-w * 0.1, -h], [w, -h * 0.45], [w * 0.4, 0]]
  const ridge: Point = blunt ? [w * 0.25, -h * 0.76] : [w * 0.2, -h * 0.34]
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path d={facets(outline)} fill={fill} stroke="none" opacity=".92" />
      <path d={facets([outline[2], outline[3], outline[4], ridge])} fill="#5a3a10" opacity=".17" stroke="none" />
      <path d={facets([outline[1], outline[2], ridge])} fill="#fff" opacity=".38" stroke="none" />
      <path d={`${facets(outline)}M${outline[1].join(' ')}L${ridge.join(' ')}L${outline[3].join(' ')}M${ridge.join(' ')}L${outline[2].join(' ')}M${ridge.join(' ')}L${ridge[0]} 0`} strokeWidth=".6" />
    </g>
  )
}

/** A block of rock in the round: `front` is drawn on its face, from 0,0 to `w`,`h`. */
function Block({ x, y, w, h, fill, front, seed }: { x: number; y: number; w: number; h: number; fill: string; front: ReactNode; seed: number }) {
  const [dx, dy] = [w * 0.16, -h * 0.2]
  const lid = facets([[x, y], [x + dx, y + dy], [x + w + dx, y + dy], [x + w, y]])
  const side = facets([[x + w, y], [x + w + dx, y + dy], [x + w + dx, y + h + dy], [x + w, y + h]])
  return (
    <>
      <Wash d={facets([[x, y], [x + w, y], [x + w, y + h], [x, y + h]])} fill={fill} />
      <Wash d={lid} fill={fill} opacity={0.45} />
      <Wash d={side} fill={fill} opacity={0.95} />
      <g transform={`translate(${x} ${y})`}>{front}</g>
      <path d={`${level(x, x + w, y, seed, 0.5)}${level(x, x + w, y + h, seed + 1, 0.5)}M${x} ${y}V${y + h}M${x + w} ${y}V${y + h}`} />
      <path d={lid} strokeWidth=".6" />
      <path d={side} strokeWidth=".6" />
    </>
  )
}

const range = (count: number) => Array.from({ length: count }, (_, i) => i)

const drawings: Readonly<Record<string, () => ReactNode>> = {
  'dust-devil-tracks': () => (
    <>
      <Wash d="M4 44Q30 34 56 42T112 38T156 44V94H4Z" fill="#d49a68" opacity={0.45} />
      <path d={inkLine([[4, 44], [24, 39], [42, 43], [66, 40], [98, 42], [122, 37], [156, 44]], 4)} strokeWidth=".6" />
      <Wash d="M88 43C74 52 112 56 98 66S66 80 74 96H94C88 82 118 76 112 63S84 52 91 43Z" fill="#5b3d2c" opacity={0.75} />
      <Wash d="M62 43C48 50 58 56 48 65S28 80 26 96H38C40 82 60 74 58 63S54 50 65 43Z" fill="#5b3d2c" opacity={0.5} />
      <path d="M88 43C74 52 112 56 98 66S66 80 74 96M91 43C84 52 118 50 112 63S88 82 94 96M62 43C48 50 58 56 48 65S28 80 26 96M65 43C54 50 62 54 58 63S40 82 38 96" strokeWidth=".5" strokeDasharray="5 1.6" />
      <Wash d="M88 43C82 30 84 20 76 8H106C98 20 97 30 91 43Z" fill="#e0b086" opacity={0.7} />
      {range(8).map((i) => {
        const width = 2.2 + i * 1.75
        return <path key={i} d={`M${89.5 - width} ${40 - i * 4.4}q${width} ${2.6 + i * 0.2} ${width * 2} -.6q-${width * 0.6} -2.4 -${width * 1.3} -1.6`} strokeWidth=".55" />
      })}
      <Grains x={90} y={43} rx={10} ry={2.4} seed={6} count={16} fill="#d49a68" size={0.8} />
      <path d="M14 62h8M124 58h12M130 76h9M50 86h7M10 84h6" strokeWidth=".4" opacity=".7" />
    </>
  ),
  'basalt-sand': () => sand('#57494a', 11, (
    <>
      <Stone x={97} y={33} rx={7} ry={6} seed={4} fill="#4a4144" angular />
      <Stone x={112} y={44} rx={7.5} ry={6} seed={9} fill="#6a5b55" angular />
      <Stone x={111} y={28} rx={5} ry={5} seed={2} fill="#cbbda6" angular />
      <Stone x={96} y={48} rx={5} ry={4.2} seed={14} fill="#6d7447" angular />
    </>
  )),
  magnetite: () => (
    <>
      <Ground y={77} seed={21} />
      <Wash d={`${level(20, 140, 50, 22, 0.8)}L150 84L10 84Z`} fill="#a98468" opacity={0.7} />
      {range(5).map((i) => {
        const [y, x1, x2] = [53 + i * 6.8, 24 - i * 2.6, 132 + i * 3]
        const crest = (x: number) => y + Math.sin(x / 13 + i * 2.1) * 2.2
        const xs = range(17).map((k) => x1 + ((x2 - x1) * k) / 16)
        // The dark grains lie thickest in the middle of a crest and thin out to its ends.
        const under = xs.map((x, k) => [x, crest(x) + Math.sin((Math.PI * k) / 16) * (3 + i * 0.35)] as const).reverse()
        return (
          <g key={i}>
            <path d={facets([...xs.map((x) => [x, crest(x)] as const), ...under])} fill="#29252d" stroke="none" opacity=".88" />
            <path d={level(x1, x2, crest, i, 0.2)} strokeWidth=".6" />
            <path d={level(x1 + 8, x2 - 14, (x) => crest(x) + 5, i + 9, 0.4)} strokeWidth=".3" strokeDasharray="7 4" />
          </g>
        )
      })}
      <Lens x={103} y={34} r={19}>
        {([[96, 30, 7], [111, 40, 8], [110, 24, 4.5], [96, 45, 4]] as const).map(([x, y, r], i) => (
          <g key={i} transform={`rotate(${i * 13 - 12} ${x} ${y})`}>
            <path d={facets([[x, y - r], [x + r * 0.85, y], [x, y + r], [x - r * 0.85, y]])} fill="#3a3540" />
            <path d={facets([[x, y - r], [x - r * 0.85, y], [x - r * 0.15, y + r * 0.18]])} fill="#aaa3b6" opacity=".65" stroke="none" />
            <path d={`M${x - r * 0.85} ${y}L${x - r * 0.15} ${y + r * 0.18}L${x + r * 0.85} ${y}M${x} ${y - r}L${x - r * 0.15} ${y + r * 0.18}L${x} ${y + r}`} stroke="#d8d0de" strokeWidth=".4" />
          </g>
        ))}
      </Lens>
    </>
  ),
  'spherule-glass': () => (
    <>
      <Ground y={74} seed={31} />
      {([[72, 40, 16], [106, 38, 8], [52, 63, 9], [122, 58, 5], [40, 44, 4.5]] as const).map(([x, y, r], i) => (
        <g key={i}>
          <ellipse cx={x + r * 0.3} cy={y + r + 1.4} rx={r} ry={r * 0.18} fill="#8a5a38" stroke="none" opacity=".35" />
          <circle cx={x} cy={y} r={r} fill="#2f2a2b" />
          <path d={`M${x + r * 0.7} ${y - r * 0.1}A${r * 0.72} ${r * 0.72} 0 0 1 ${x - r * 0.1} ${y + r * 0.7}`} stroke="#a87b52" strokeWidth={r * 0.13} />
          <ellipse cx={x - r * 0.36} cy={y - r * 0.4} rx={r * 0.26} ry={r * 0.17} fill="#fff" stroke="none" transform={`rotate(-40 ${x - r * 0.36} ${y - r * 0.4})`} />
          <g stroke="#8d8078" strokeWidth=".4">
            <circle cx={x + r * 0.2} cy={y + r * 0.1} r={r * 0.09} />
            <circle cx={x - r * 0.3} cy={y + r * 0.35} r={r * 0.06} />
          </g>
        </g>
      ))}
      <g transform="rotate(-18 94 68)">
        <path d="M78 68a9 8 0 0 1 14-5q3 2 6 0a7 7 0 1 1 0 11q-3-2-6 0a9 8 0 0 1-14-6Z" fill="#383132" />
        <path d="M82 65q2-3 5-3M100 65q2-2 4-1.4" stroke="#fff" strokeWidth="1.2" />
      </g>
      <Grains x={80} y={83} rx={58} ry={5} seed={5} count={24} fill="#3a3233" size={1.1} />
    </>
  ),
  'meteoric-iron': () => (
    <>
      <Ground y={76} seed={41} />
      <ellipse cx="86" cy="78" rx="42" ry="5" fill="#7a4d30" stroke="none" opacity=".3" />
      <Stone x={80} y={50} rx={37} ry={28} seed={47} fill="#6a615f" rough={0.1}>
        {([[66, 40, 8, 5], [84, 34, 7, 4.5], [98, 46, 8, 6], [78, 53, 9, 6], [58, 56, 6, 5], [94, 63, 7, 4], [70, 67, 7, 4]] as const).map(([x, y, rx, ry], i) => (
          <g key={i}>
            <path d={rounded(corners(x, y, rx, ry, i + 60, 8, 0.12))} fill="#352e30" opacity=".45" stroke="none" />
            <path d={`M${x - rx * 0.8} ${y - ry * 0.2}Q${x - rx * 0.3} ${y - ry * 1.1} ${x + rx * 0.7} ${y - ry * 0.5}`} strokeWidth=".6" />
            <path d={`M${x - rx * 0.4} ${y + ry * 0.8}Q${x + rx * 0.4} ${y + ry} ${x + rx * 0.8} ${y + ry * 0.2}`} stroke="#d9d2cb" strokeWidth=".7" />
          </g>
        ))}
      </Stone>
      <Stone x={126} y={74} rx={6} ry={4} seed={3} fill="#746963" angular />
      <Stone x={36} y={77} rx={4.5} ry={3} seed={5} fill="#746963" angular />
      <Grains x={82} y={80} rx={44} ry={3} seed={8} count={30} fill="#d2a37c" size={0.8} />
    </>
  ),
  pallasite: () => (
    <>
      <Ground y={80} seed={51} />
      <Stone x={80} y={49} rx={37} ry={29} seed={53} fill="#b4b6b8" rough={0.09}>
        {([[64, 40, 9, 7], [82, 34, 8, 6], [98, 44, 8, 8], [81, 51, 9, 8], [62, 58, 7, 6.5], [97, 62, 7, 6], [79, 67, 7, 5], [52, 50, 4.5, 5], [108, 55, 3.6, 4]] as const).map(([x, y, rx, ry], i) => {
          const points = corners(x, y, rx, ry, i + 70, 6, 0.12)
          return (
            <g key={i}>
              <path d={facets(points)} fill={i % 3 === 0 ? '#8f9c35' : i % 3 === 1 ? '#a9a83c' : '#74872f'} strokeWidth=".6" />
              <path d={facets([[x, y], points[0], points[1]])} fill="#f3efa0" opacity=".65" stroke="none" />
              <path d={facets([[x, y], points[3], points[4]])} fill="#3c4a14" opacity=".35" stroke="none" />
            </g>
          )
        })}
        <path d="M71 47l5-3M90 50l3 5M72 60l-2 5M89 40l3-3M56 50l3-1" stroke="#fff" strokeWidth=".9" />
      </Stone>
    </>
  ),
  hematite: () => (
    <>
      <Ground y={75} seed={61} />
      <Wash d={rounded(corners(52, 72, 26, 12, 62, 10, 0.12))} fill="#c78f63" />
      <path d={rounded(corners(52, 72, 26, 12, 62, 10, 0.12))} />
      <path d="M32 68q18-4 40 0M30 74q22-4 46 0M36 79q16-3 34 0" strokeWidth=".4" />
      {([[42, 63, 6], [58, 70, 7], [66, 58, 5], [38, 77, 4.5], [118, 71, 6], [106, 80, 5], [127, 81, 3.6], [86, 80, 4]] as const).map(([x, y, r], i) => (
        <Stone key={i} x={x} y={y} rx={r} ry={r} seed={i + 64} fill="#6d6b75" rough={0.03} />
      ))}
      <circle cx="94" cy="42" r="19" fill="#5b5a66" />
      <ellipse cx="98" cy="42" rx="14.6" ry="17.8" fill="#8d8a96" />
      <path d="M90 36l3-2M96 30l4-1M104 38l3 2M94 48l3 2M101 53l4-2M99 42l2 1M88 45l1 2" stroke="#d9d6df" strokeWidth=".8" />
      <path d="M79 36q2-7 8-10" stroke="#d9d6df" strokeWidth="1.2" />
    </>
  ),
  'lake-layers': () => {
    const left = (y: number) => 40 - (y - 24) * 0.16 + Math.sin(y * 0.9) * 1.2
    const right = (y: number) => 116 + (y - 24) * 0.12 + Math.sin(y * 0.7) * 1.4
    const tints = ['#c98e60', '#dcb58c', '#b87d55', '#cfa27a', '#a8775a', '#c4a083', '#97786a', '#ab968a']
    return (
      <>
        <Ground y={80} seed={71} />
        {range(16).map((i) => {
          const y = 24 + i * 3.5
          return (
            <g key={i}>
              <Wash d={facets([[left(y), y], [right(y), y], [right(y + 3.5), y + 3.5], [left(y + 3.5), y + 3.5]])} fill={tints[Math.floor(i / 2)]} />
              <path d={level(left(y), right(y), y, i + 72, 0.35)} strokeWidth={i % 4 === 0 ? 0.8 : 0.4} />
            </g>
          )
        })}
        <path d={`${inkLine(range(9).map((i) => [left(24 + i * 7), 24 + i * 7] as const), 73, 0.7)}${inkLine(range(9).map((i) => [right(24 + i * 7), 24 + i * 7] as const), 74, 0.7)}`} />
        <path d="M58 24l2 14-3 10M92 34l-2 16 2 12M76 52l1 14" strokeWidth=".5" />
        <Stone x={36} y={80} rx={7} ry={4} seed={7} fill="#c08a62" angular />
        <Stone x={48} y={83} rx={5} ry={3} seed={9} fill="#a8775a" angular />
        <Stone x={118} y={82} rx={6} ry={3.6} seed={2} fill="#ab968a" angular />
      </>
    )
  },
  clay: () => (
    <>
      <Ground y={80} seed={81} />
      <g transform="rotate(-24 80 48)">
        <Wash d="M44 35H114a5 13 0 0 1 0 26H44a5 13 0 0 1 0-26Z" fill="#a98769" opacity={0.85} />
        {range(22).map((i) => (
          <path key={i} d={`M${48 + i * 3} 35.2a5 12.8 0 0 0 0 25.6`} strokeWidth={i % 5 === 0 ? 0.9 : 0.35} stroke={i % 5 === 0 ? '#5d4330' : ink} />
        ))}
        <ellipse cx="114" cy="48" rx="5" ry="13" fill="#d3b697" />
        <path d="M112 42q3 5 1 12M116 44q1 4 0 8" strokeWidth=".4" />
        <path d="M44 35H114M44 61H114M44 35a5 13 0 0 0 0 26" />
        <path d="M52 39H104" stroke="#fff" opacity=".45" strokeWidth="1.8" />
      </g>
      {range(4).map((i) => (
        <g key={i}>
          <Wash d={facets([[92 + i, 82 - i * 2.4], [104, 78 - i * 2.4], [124 - i, 80 - i * 2.4], [110, 85 - i * 2.4]])} fill="#b7967a" opacity={1} />
          <path d={facets([[92 + i, 82 - i * 2.4], [104, 78 - i * 2.4], [124 - i, 80 - i * 2.4], [110, 85 - i * 2.4]])} strokeWidth=".5" />
        </g>
      ))}
    </>
  ),
  carbonate: () => (
    <>
      <Ground y={79} seed={91} />
      {([[70, 50, 30, 26, 12, '#e9dfc9'], [105, 66, 19, 15, 7, '#d8c6a5'], [48, 72, 14, 10, 5, '#e2d4b8']] as const).map(([x, y, w, h, lean, fill], i) => {
        const a: Point[] = [[x - w * 0.62, y - h * 0.3], [x + w * 0.2, y - h * 0.3], [x + w * 0.2 - lean, y + h * 0.7], [x - w * 0.62 - lean, y + h * 0.7]]
        const back: Point = [w * 0.42, -h * 0.42]
        const lid: Point[] = [a[0], [a[0][0] + back[0], a[0][1] + back[1]], [a[1][0] + back[0], a[1][1] + back[1]], a[1]]
        const side: Point[] = [a[1], lid[2], [a[2][0] + back[0], a[2][1] + back[1]], a[2]]
        return (
          <g key={i}>
            <path d={facets(a)} fill={fill} />
            <path d={facets(lid)} fill="#faf4e6" />
            <path d={facets(side)} fill="#b9a27e" />
            <path d={`M${a[0][0] + 5} ${a[0][1] + 5}l${-lean * 0.5} ${h * 0.5}M${a[1][0] - 7} ${a[1][1] + 4}l${-lean * 0.6} ${h * 0.6}`} strokeWidth=".4" />
          </g>
        )
      })}
      <Grains x={82} y={82} rx={46} ry={4} seed={4} count={20} fill="#efe6d2" size={1.1} />
    </>
  ),
  'river-pebbles': () => (
    <>
      <Ground y={80} seed={101} />
      <Wash d="M20 74Q80 66 144 76L138 90Q80 94 24 88Z" fill="#b98d66" opacity={0.45} />
      <Stone x={104} y={57} rx={17} ry={10} seed={14} fill="#9a7b68" />
      <Stone x={70} y={45} rx={21} ry={13} seed={13} fill="#cdb496" />
      <Stone x={48} y={67} rx={18} ry={11} seed={15} fill="#8b8583" />
      <Stone x={82} y={70} rx={18} ry={10} seed={16} fill="#d9c4a3" />
      <Stone x={118} y={73} rx={13} ry={8} seed={17} fill="#b46f50" />
      <path d="M54 41q16-6 32-1M53 46q18-5 36 0" stroke="#8e7355" strokeWidth=".7" />
      <Stone x={64} y={82} rx={7} ry={4.4} seed={18} fill="#b9a088" />
      <Stone x={100} y={82} rx={7} ry={4} seed={19} fill="#7d7472" />
      <Grains x={82} y={87} rx={54} ry={4} seed={20} count={44} fill="#c2a688" size={1.4} />
    </>
  ),
  'tilted-beds': () => (
    <>
      <Ground y={82} seed={111} />
      <Wash d="M34 27H100Q122 48 138 80L30 82Z" fill="#c8966a" opacity={0.5} />
      {range(4).map((i) => (
        <g key={i}>
          <Wash d={`M${34 - i * 0.4} ${27 + i * 3.4}H${100 + i * 2}V${30.4 + i * 3.4}H${33 - i * 0.4}Z`} fill={i % 2 ? '#e2c096' : '#b0764f'} opacity={0.8} />
          <path d={level(34 - i * 0.4, 100 + i * 2, 27 + i * 3.4, i + 112, 0.3)} strokeWidth={i ? 0.5 : 0.8} />
        </g>
      ))}
      {range(8).map((i) => {
        const x = 34 + i * 8.6
        const end = Math.min(76, 40.6 + (112 - x) * 1.4)
        return (
          <g key={i}>
            {i % 2 === 0 ? <Wash d={`M${x} 40.6Q${x + 12} 58 ${x + 24} ${end}H${x + 32}Q${x + 19} 56 ${x + 8} 40.6Z`} fill="#a86c48" opacity={0.55} /> : null}
            <path d={`M${x} 40.6Q${x + 11} 58 ${x + 24} ${end}`} strokeWidth=".6" />
          </g>
        )
      })}
      <path d={`${level(33, 107, 40.6, 116, 0.3)}M100 27Q122 48 138 80M34 27L30 82`} />
      {range(2).map((i) => (
        <path key={i} d={level(31, 134 + i * 3, 76.4 + i * 2.8, i + 117, 0.3)} strokeWidth=".5" />
      ))}
      <Stone x={124} y={83} rx={6} ry={3.4} seed={6} fill="#b0764f" angular />
      <Stone x={138} y={85} rx={4} ry={2.4} seed={8} fill="#c8966a" angular />
    </>
  ),
  'flood-bands': () => (
    <>
      <Ground y={84} seed={121} />
      <Block
        x={50} y={27} w={56} h={57} fill="#c99a70" seed={122}
        front={range(3).map((band) => {
          const top = band * 19
          return (
            <g key={band}>
              <Wash d={`M0 ${top}H56V${top + 7}H0Z`} fill="#e6cda6" opacity={0.85} />
              <Wash d={`M0 ${top + 13}H56V${top + 19}H0Z`} fill="#8e6046" opacity={0.6} />
              <path d={`M0 ${top + 1.8}H56M0 ${top + 3.6}H56M0 ${top + 5.4}H56`} strokeWidth=".3" />
              <g fill="#b98a63" strokeWidth=".3">
                {range(26).map((i) => <circle key={i} cx={2 + ((i * 19.7) % 52)} cy={top + 8.2 + ((i * 1.31) % 4)} r=".65" />)}
              </g>
              {range(8).map((i) => (
                <ellipse key={i} cx={4 + i * 6.9} cy={top + 15.6 + (i % 3) * 0.6} rx={2.4 + ((i * 7) % 3) * 0.5} ry={1.9} fill={['#d8c3a4', '#8b8583', '#b46f50'][i % 3]} strokeWidth=".5" />
              ))}
              {band ? <path d={level(0, 56, top, band + 123, 0.5)} /> : null}
            </g>
          )
        })}
      />
      <path d="M43 28V83M41 28h4M41 46h4M41 65h4M41 83h4" strokeWidth=".6" />
    </>
  ),
  gypsum: () => (
    <>
      <Ground y={82} seed={131} />
      <Stone x={80} y={52} rx={42} ry={31} seed={137} fill="#a56a49" rough={0.08}>
        <path d="M44 42q34-5 74 0M42 56q38-4 78 1M48 69q30-3 62 0" strokeWidth=".45" strokeDasharray="9 2" />
        <g stroke={ink} strokeWidth="5.6"><path d="M62 25L73 40L68 52L88 64L102 79M73 40L96 33L108 38M68 52L52 64" /></g>
        <g stroke="#fbf7ec" strokeWidth="4.2"><path d="M62 25L73 40L68 52L88 64L102 79M73 40L96 33L108 38M68 52L52 64" /></g>
        <path d="M65 27l-2 3M69 32l-3 3M72 44l-4 0M70 50l2 3M76 54l-2 4M81 57l-2 4M87 61l-3 4M92 66l-3 4M97 71l-3 4M79 36l2 4M86 34l1 4M93 32l1 4M101 34l-1 3M62 54l3 4M56 58l3 4" strokeWidth=".45" />
      </Stone>
      <Crystal x={110} y={84} w={3} h={15} turn={24} fill="#fbf7ec" blunt />
      <Crystal x={105} y={84} w={3.4} h={19} turn={-6} fill="#fffdf6" blunt />
    </>
  ),
  'plunge-pool': () => (
    <>
      <Wash d="M8 24H64Q60 44 63 58Q58 78 80 82Q112 86 118 62L152 58V94H8Z" fill="#b9805a" opacity={0.7} />
      <path d={`${level(8, 64, 24, 141, 0.6)}M64 24Q60 44 63 58Q57 78 80 82Q112 86 118 62L152 58`} />
      <path d="M10 33q26 2 52-1M10 43q24 3 51 0M10 54q28 2 51-1M10 67q26 3 50 1M12 80q24 4 54 2" strokeWidth=".45" strokeDasharray="12 2" />
      <g stroke="#6f9aa8" strokeWidth=".8" strokeDasharray="4 2.6">
        <path d="M66 23Q73 36 72 63M69 22Q79 36 78 62M71 21Q86 36 85 62" />
        <path d="M22 20h36" />
      </g>
      <Wash d="M61 66Q90 70 117 65L114 71Q90 75 61 72Z" fill="#f0d8aa" opacity={1} />
      <path d={`${level(62, 117, 66, 142, 0.4)}${level(62, 115, 68.6, 143, 0.3)}${level(62, 113, 71, 144, 0.3)}`} strokeWidth=".45" />
      {([[68, 75, 5, 3.6], [79, 77.5, 6, 4], [91, 78, 5.6, 4], [102, 76, 5, 3.6], [74, 80, 3, 2], [97, 81, 3, 1.8]] as const).map(([x, y, rx, ry], i) => (
        <Stone key={i} x={x} y={y} rx={rx} ry={ry} seed={i + 145} fill={['#d8c3a4', '#8b8583', '#b46f50'][i % 3]} />
      ))}
    </>
  ),
  'organic-molecules': () => {
    const bond = (points: readonly Point[]) => `M${points.map((point) => point.join(' ')).join('L')}`
    const ring = (x: number, y: number, r: number): Point[] => range(6).map((i) => [x + Math.sin((i * Math.PI) / 3) * r, y - Math.cos((i * Math.PI) / 3) * r] as const)
    const chain: Point[] = [[85.2, 42], [95, 34], [105, 38], [105, 48], [115, 54], [125, 48]]
    const atoms: Point[] = [...ring(54, 48, 12), ...ring(74.8, 48, 12), ...chain.slice(1)]
    return (
      <>
        <Wash d={rounded(corners(82, 50, 58, 34, 151, 13, 0.12))} fill="#9a7763" opacity={0.4} />
        <Wash d={rounded(corners(84, 52, 44, 25, 152, 12, 0.14))} fill="#7a5a4a" opacity={0.3} />
        <g strokeWidth="1.5">
          <path d={`${bond(ring(54, 48, 12))}Z${bond(ring(74.8, 48, 12))}Z${bond(chain)}`} />
          <path d="M47 44V52M57 57.5L62 54.6M57 38.5L62 41.4M68 57L74 60.4M81.6 44V52M106.8 40V46" strokeWidth=".8" transform="translate(.4 0)" />
        </g>
        {atoms.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.7" fill="#403a3c" strokeWidth=".6" />)}
        {atoms.map(([x, y], i) => <circle key={i} cx={x - 0.8} cy={y - 0.9} r=".7" fill="#fff" stroke="none" opacity=".7" />)}
        <circle cx="115" cy="54" r="4.4" fill="#e8bd2f" />
        <circle cx="113.6" cy="52.4" r="1.1" fill="#fff" stroke="none" opacity=".8" />
        <path d={`${bond([[44, 78], [53, 73], [62, 78], [71, 73], [80, 78], [89, 73]])}`} strokeWidth="1.2" />
        {([[44, 78], [53, 73], [62, 78], [71, 73], [80, 78], [89, 73]] as const).map(([x, y]) => <circle key={x} cx={x} cy={y} r="2" fill="#403a3c" strokeWidth=".5" />)}
      </>
    )
  },
  'wrinkled-layers': () => (
    <>
      <Ground y={84} seed={161} />
      <Wash d="M34 44L56 26Q94 20 128 34L112 54Q70 58 34 44Z" fill="#f1e4d2" opacity={1} />
      <Wash d="M34 44Q70 58 112 54V80Q70 84 36 74Z" fill="#dcbfa3" opacity={0.9} />
      <Wash d="M112 54L128 34V62L112 80Z" fill="#b8957a" opacity={0.95} />
      {range(7).map((i) => {
        const [x1, y1] = [35 + i * 3.4, 43 - i * 2.7]
        const [x2, y2] = [110 + i * 2.7, 53 - i * 3]
        return (
          <path key={i} strokeWidth=".6" d={inkLine(range(15).map((k) => {
            const t = k / 14
            return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + Math.sin(Math.PI * t) * 3 + (k % 2 ? 1.7 : -1.7)] as const
          }), i + 162, 0.7)} />
        )
      })}
      {range(8).map((i) => (
        <path key={i} strokeWidth={i % 3 ? 0.4 : 0.8} d={inkLine(range(15).map((k) => {
          const t = k / 14
          return [35 + 77 * t, 46 + i * 3.7 + t * 8.6 - t * i * 0.7 + Math.sin(Math.PI * t) * 5 + (k % 2 ? 0.8 : -0.8) * (1 - i / 9)] as const
        }), i + 170, 0.3)} />
      ))}
      <path d="M34 44L56 26Q94 20 128 34V62L112 80Q70 84 36 74ZM112 55V80M112 54L128 34" />
      <path d="M114 58l12-16M114 64l12-16M114 70l12-15M114 76l12-15" strokeWidth=".4" />
    </>
  ),
  opal: () => (
    <>
      <Ground y={82} seed={181} />
      <Stone x={80} y={51} rx={40} ry={31} seed={183} fill="#c9ab8d" rough={0.08}>
        {(['#f7efe2', '#d5ece4', '#f6dcd8', '#dde3f3', '#fbf6ea', '#cfe9df'] as const).map((fill, i) => (
          <path key={i} d={rounded(corners(79, 51, 32 - i * 5.2, 24 - i * 3.9, 184, 12, 0.09))} fill={fill} strokeWidth={i ? 0.4 : 0.7} />
        ))}
        <path d="M56 45q5-11 17-14M61 48q4-8 12-10" stroke="#fff" strokeWidth="1.7" />
        <path d="M96 60l5 4M91 65l4 4M101 53l6 2" strokeWidth=".4" />
      </Stone>
      <Stone x={122} y={80} rx={8} ry={5.4} seed={5} fill="#e7dcd0" angular />
      <Stone x={37} y={81} rx={6} ry={4} seed={8} fill="#e7dcd0" angular />
    </>
  ),
  sulfur: () => (
    <>
      <Ground y={80} seed={191} />
      <Stone x={80} y={74} rx={42} ry={11} seed={193} fill="#cfb795" angular rough={0.1} />
      <Crystal x={58} y={74} w={7} h={24} turn={-24} fill="#e9b91f" />
      <Crystal x={103} y={74} w={7.5} h={26} turn={22} fill="#eec12a" />
      <Crystal x={70} y={74} w={9} h={39} turn={-7} fill="#f3cf3c" />
      <Crystal x={89} y={75} w={9} h={33} turn={9} fill="#f7da55" />
      <Crystal x={79} y={77} w={6.5} h={20} turn={-2} fill="#efc52c" />
      <Crystal x={114} y={77} w={4} h={13} turn={30} fill="#f3cf3c" />
      <Crystal x={46} y={77} w={4} h={12} turn={-30} fill="#f3cf3c" />
      <Grains x={82} y={80} rx={42} ry={4} seed={9} count={28} fill="#f0c935" size={1.1} />
    </>
  ),
  'olivine-sand': () => sand('#5f6b3a', 13, (
    <>
      <Stone x={96} y={34} rx={7.5} ry={7} seed={24} fill="#8fa63a" angular />
      <Stone x={112} y={42} rx={8} ry={6.6} seed={29} fill="#78903a" angular />
      <Stone x={110} y={27} rx={5} ry={4.6} seed={22} fill="#a9b84c" angular />
      <Stone x={98} y={49} rx={5} ry={4} seed={31} fill="#4a4144" angular />
    </>
  )),
  'lava-flow-marks': () => (
    <>
      <Wash d="M14 88Q12 14 80 12Q148 14 146 88Z" fill="#6b4c40" opacity={0.75} />
      <Wash d="M44 78Q42 34 80 32Q118 34 116 78Z" fill="#2c2020" opacity={0.85} />
      <path d="M14 88Q12 14 80 12Q148 14 146 88" />
      <path d="M44 78Q42 34 80 32Q118 34 116 78" />
      {range(4).map((i) => (
        <g key={i}>
          <path d={inkLine([[[23, 20, 18, 16.5][i], 47 + i * 10], [30, 50 + i * 8.3], [45, 54 + i * 6.4]], i + 201, 0.5)} strokeWidth={i === 0 ? 1.5 : 0.7} />
          <path d={inkLine([[160 - [23, 20, 18, 16.5][i], 47 + i * 10], [130, 50 + i * 8.3], [115, 54 + i * 6.4]], i + 205, 0.5)} strokeWidth={i === 0 ? 1.5 : 0.7} />
          <path d={`M${24 - i * 1.8} ${49.5 + i * 9.8}L44 ${56 + i * 6.4}M${136 + i * 1.8} ${49.5 + i * 9.8}L116 ${56 + i * 6.4}`} stroke="#d9a077" strokeWidth=".7" />
        </g>
      ))}
      <path d="M40 27l7 13M58 17l5 17M80 12v20M102 17l-5 17M120 27l-7 13" strokeWidth=".45" strokeDasharray="5 2" />
      <Wash d="M44 78L14 90H146L116 78Z" fill="#c58d66" opacity={0.6} />
      <path d={level(44, 116, 78, 209, 0.6)} strokeWidth=".6" />
      {([[66, 74, 11, 8], [94, 73, 12, 9], [80, 64, 11, 8], [82, 77, 10, 6], [56, 80, 7, 4.6], [107, 80, 7, 5]] as const).map(([x, y, rx, ry], i) => (
        <Stone key={i} x={x} y={y} rx={rx} ry={ry} seed={i + 211} fill={i % 2 ? '#96705c' : '#7c5b4d'} angular />
      ))}
    </>
  ),
  cinders: () => {
    const clinker = (x: number, y: number, rx: number, ry: number, seed: number, fill: string) => {
      const random = hand(seed)
      return (
        <Stone key={seed} x={x} y={y} rx={rx} ry={ry} seed={seed} fill={fill} rough={0.17}>
          {range(Math.round(rx * 0.85)).map((i) => {
            const [a, r] = [seed + i * 2.4, Math.sqrt((i + 0.5) / (rx * 0.85)) * 0.74]
            const size = rx * (0.05 + random() * 0.1)
            return <ellipse key={i} cx={x + Math.cos(a) * rx * r} cy={y + Math.sin(a) * ry * r} rx={size} ry={size * 0.8} fill="#2b1c1a" strokeWidth=".35" />
          })}
        </Stone>
      )
    }
    return (
      <>
        <Wash d="M10 90L62 66Q100 68 150 78V94H10Z" fill="#7a4a3d" opacity={0.5} />
        <path d={inkLine([[10, 90], [36, 78], [60, 70], [96, 71], [126, 76], [150, 79]], 221, 0.7)} strokeWidth=".6" />
        {clinker(74, 46, 28, 23, 223, '#8a4b3c')}
        {clinker(112, 64, 15, 12, 224, '#5b4144')}
        {clinker(46, 74, 12, 9, 225, '#6d4138')}
        {clinker(88, 80, 10, 7, 226, '#9b5a44')}
        {clinker(122, 82, 7, 5, 227, '#70443a')}
        <Grains x={84} y={87} rx={52} ry={5} seed={10} count={36} fill="#6d4138" size={1.3} />
      </>
    )
  },
  'morning-frost': () => (
    <>
      <Wash d="M4 54H156V8H4Z" fill="#c4d3da" opacity={0.3} />
      <circle cx="112" cy="50" r="9" fill="#f6e3b4" strokeWidth=".6" />
      <path d="M112 36v-6M99 40l-4-4M125 40l4-4" strokeWidth=".6" />
      <Wash d="M4 55Q60 48 156 54V94H4Z" fill="#b98362" opacity={0.6} />
      <path d={level(4, 156, (x) => 54 - Math.sin(x / 30) * 1.6, 231, 0.5)} strokeWidth=".6" />
      <Stone x={76} y={66} rx={36} ry={20} seed={233} fill="#8f6957" />
      {range(11).map((i) => {
        const t = i / 10
        const [x, y] = [46 + t * 60, 63 - Math.sin(Math.PI * (0.12 + t * 0.76)) * 17]
        const lean = (t - 0.5) * 78
        const tall = 9 + ((i * 7) % 5) * 1.7
        const branches = range(4).map((k) => `M0 ${-tall * (0.24 + k * 0.19)}l${3.2 - k * 0.6} -2.4M0 ${-tall * (0.24 + k * 0.19)}l${-3.2 + k * 0.6} -2.4`).join('')
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${lean})`}>
            <path d={`M0 0V${-tall}${branches}`} stroke="#5f7f90" strokeWidth="1.5" />
            <path d={`M0 0V${-tall}${branches}`} stroke="#fbfeff" strokeWidth=".8" />
          </g>
        )
      })}
      <g stroke="#eef7fa" strokeWidth=".7">
        {range(15).map((i) => <path key={i} d={`M${14 + i * 9.4} ${[92, 80, 87][i % 3]}v-4m-1.7 1l3.4 2m0-2l-3.4 2`} />)}
      </g>
    </>
  ),
  'cracked-ground': () => {
    // The plates lie on a slope away from the eye: rows of uneven hexagons, narrowed with distance.
    const lay = (u: number, v: number): Point => {
      const depth = 0.55 + v * 0.45
      return [80 + (u - 0.5) * 122 * depth, 26 + v * 34 * depth]
    }
    const at = (row: number, column: number): Point => {
      const random = hand(row * 31 + column * 7 + 5)
      return lay(column / 8 + (random() - 0.5) * 0.045, Math.max(0, Math.min(1, row / 6 + (column % 2 ? 0.09 : 0) + (random() - 0.5) * 0.05)))
    }
    const plates = range(3).flatMap((row) => range(4).map((column) => {
      const [r, c] = [row * 2 + (column % 2), column * 2]
      return [at(r, c), at(r, c + 1), at(r, c + 2), at(r + 2, c + 2), at(r + 2, c + 1), at(r + 2, c)] as Point[]
    })).filter((plate) => plate.every(([, y]) => y <= 61))
    return (
      <>
        <Wash d="M44 24H116L143 62V92H17V62Z" fill="#b9805a" opacity={0.45} />
        <Wash d={facets([[46, 25], [114, 25], [141, 61], [19, 61]])} fill="#4b3027" opacity={0.9} />
        {plates.map((plate, i) => {
          const [cx, cy] = [plate.reduce((sum, [x]) => sum + x, 0) / 6, plate.reduce((sum, [, y]) => sum + y, 0) / 6]
          const inner = plate.map(([x, y]) => [cx + (x - cx) * 0.9, cy + (y - cy) * 0.86] as const)
          return (
            <g key={i}>
              <path d={rounded(inner.flatMap((point, k) => [point, [(point[0] + inner[(k + 1) % 6][0]) / 2, (point[1] + inner[(k + 1) % 6][1]) / 2] as const]))} fill={i % 3 ? '#d6a57c' : '#c99268'} strokeWidth=".6" />
              <path d={`M${cx - 4} ${cy}h5M${cx} ${cy + 2}h4`} strokeWidth=".35" />
            </g>
          )
        })}
        <Wash d="M18 62H142V72H18Z" fill="#a66f4c" opacity={0.7} />
        <Wash d="M18 72H142V83H18Z" fill="#a9d0e0" opacity={1} />
        <Wash d="M18 83H142V93H18Z" fill="#8a5d45" opacity={0.7} />
        <path d={`${level(18, 142, 62, 241, 0.4)}${level(18, 142, 72, 242, 0.8)}${level(18, 142, 83, 243, 0.8)}M18 62V93M142 62V93`} />
        <path d="M40 62l1.6 9 1.6-9M79 62l1.6 12 1.8-12M114 62l1.6 9 1.6-9" fill="#4b3027" strokeWidth=".6" />
        <path d="M28 77l7-3M50 80l8-4M70 79l5-3M92 80l9-4M122 78l8-3" stroke="#fff" strokeWidth="1.1" />
      </>
    )
  },
  ice: () => (
    <>
      <Ground y={82} seed={251} />
      <ellipse cx="82" cy="83" rx="44" ry="5" fill="#6f9db3" stroke="none" opacity=".35" />
      <path d="M40 80L46 46L66 26L98 22L120 44L124 78L84 87Z" fill="#c3e0ec" />
      <path d="M46 46L66 26L98 22L80 42Z" fill="#f3fbfe" />
      <path d="M80 42L98 22L120 44L124 78L84 87Z" fill="#8dbcd0" />
      <path d="M46 46L80 42L84 87L40 80Z" fill="#b5d9e7" />
      <path d="M52 52l8 12-4 10M66 48l-2 9 7 8M98 38l6 14-5 9 6 12M108 40l5 12" stroke="#fff" strokeWidth=".9" />
      <Grains x={94} y={68} rx={14} ry={10} seed={253} count={24} fill="#9b6b4e" size={0.9} />
      <Grains x={62} y={72} rx={12} ry={6} seed={254} count={12} fill="#9b6b4e" size={0.7} />
      <path d="M50 49L74 46" stroke="#fff" strokeWidth="1.8" />
      <path d="M40 80L46 46L66 26L98 22L120 44L124 78L84 87ZM46 46L80 42L98 22M80 42L84 87" />
      <Stone x={34} y={83} rx={6} ry={4.4} seed={4} fill="#cfe3ee" angular />
      <Stone x={131} y={83} rx={5} ry={3.6} seed={6} fill="#cfe3ee" angular />
    </>
  ),
  'perchlorate-salts': () => (
    <>
      <Ground y={82} seed={261} />
      <Stone x={80} y={68} rx={44} ry={16} seed={263} fill="#94705c" rough={0.06} />
      <Wash d={rounded(corners(76, 58, 34, 9, 264, 13, 0.16))} fill="#f8f4ec" opacity={1} />
      <path d={rounded(corners(76, 58, 34, 9, 264, 13, 0.16))} strokeWidth=".5" />
      {range(12).map((i) => {
        const [x, y] = [48 + ((i * 23) % 58), 58 + ((i * 5) % 7) - 3]
        const size = 4 + ((i * 7) % 5)
        return <Crystal key={i} x={x} y={y + 2} w={size * 0.5} h={size * 2.3} turn={((i * 37) % 60) - 30} fill={i % 3 ? '#fffdf8' : '#e3eef1'} blunt />
      })}
      {([[101, 70, 7], [84, 74, 4.6], [116, 73, 3.6], [64, 73, 3.4]] as const).map(([x, y, r], i) => (
        <g key={i}>
          <path d={`M${x - r} ${y}Q${x - r} ${y - r * 1.15} ${x} ${y - r * 1.1}T${x + r} ${y}Q${x} ${y + r * 0.7} ${x - r} ${y}Z`} fill="#8fc0d2" opacity=".92" />
          <path d={`M${x - r * 0.5} ${y - r * 0.3}q${r * 0.1} ${-r * 0.4} ${r * 0.5} ${-r * 0.45}`} stroke="#fff" strokeWidth="1" />
        </g>
      ))}
    </>
  ),
}
