import { describe, expect, it } from 'vitest'
import { installTuning, type InstallArea } from '../config/rover.ts'
import { installHold, partPath, weldSpot } from './installWork.ts'
import type { Vec3 } from './vec.ts'

const { wall, legSwitch, panelHeight } = installTuning.work
const headings = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2)
const toward = (angle: number): Vec3 => ({ x: Math.sin(angle), y: 0.2, z: Math.cos(angle) })
/** In her body, a hair in from its walls. */
const inBody = ({ x, y, z }: Vec3) => Math.max(Math.abs(x), Math.abs(z)) < wall.half - 0.002 && y > wall.bottom && y < wall.top

/** Middles of parts on each wall, and of one with no wall. */
const seats: (Vec3 | null)[] = [
  null,
  { x: 0, y: 0.2, z: 0.085 },
  { x: 0, y: 0.2, z: -0.085 },
  { x: 0.085, y: 0.24, z: 0.02 },
  { x: -0.085, y: 0.18, z: -0.03 },
]

describe('fitting a part on Ginny', () => {
  it('holds it on the side facing Percy, clear of the body', () => {
    for (const area of ['body', 'panel', 'legs', 'rotors'] satisfies InstallArea[]) {
      for (const seat of seats) {
        for (const angle of headings) {
          const d = toward(angle)
          const hold = installHold(area, seat, d, 0)
          expect(inBody(hold)).toBe(false)
          expect(hold.x * d.x + hold.z * d.z).toBeGreaterThan(-1e-6)
        }
      }
    }
  })

  it('takes a part round the body, never through it', () => {
    for (const seat of seats) {
      if (!seat) continue
      for (const angle of headings) {
        const from = installHold('body', seat, toward(angle), 0)
        for (let share = 0; share <= 1.001; share += 0.05) expect(inBody(partPath('body', from, seat, share))).toBe(false)
      }
    }
  })

  it('starts in the gripper and ends in its place', () => {
    for (const [area, to] of [
      ['body', { x: 0, y: 0.2, z: 0.085 }],
      ['body', { x: 0, y: 0.1, z: 0 }],
      ['panel', { x: 0.05, y: 0.5, z: 0 }],
    ] as [InstallArea, Vec3][]) {
      const from = installHold(area, to, toward(1), 0)
      const [start, end] = [partPath(area, from, to, 0), partPath(area, from, to, 1)]
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(start[axis]).toBeCloseTo(from[axis], 6)
        expect(end[axis]).toBeCloseTo(to[axis], 6)
      }
    }
  })

  it('does one leg, then another', () => {
    const [first, second] = [0, legSwitch].map((share) => installHold('legs', null, toward(0.3), share))
    expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThan(0.2)
  })

  it('holds a tall part above the panel by its middle', () => {
    expect(installHold('panel', { x: 0, y: panelHeight + 0.05, z: 0 }, toward(0), 0).y).toBeCloseTo(panelHeight + 0.05)
  })
})

it('keeps the torch well to one side of the gripper', () => {
  for (let beat = 0; beat < 6; beat += 0.5) expect(weldSpot(beat).side).toBeGreaterThanOrEqual(0.06)
})
