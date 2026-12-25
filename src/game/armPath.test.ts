import { describe, expect, it } from 'vitest'
import { roverArmTuning } from '../config/rover.ts'
import { armPenetration, type ArmObstacles, type Vec } from './armClearance.ts'
import { armOverlap, armPathAt, armPlanTries, armPoints, planArmPath, type ArmChain, type ArmPath } from './armPath.ts'

const at = (x: number, y: number, z: number): Vec => ({ x, y, z })
const { clearance, moveClearance, limits, bodyBoxes, frontBoxes } = roverArmTuning

/** The level axis the arm lifts and folds about. */
const hinge = at(Math.sin(0.1043), 0, -Math.cos(0.1043))

/** Percy's stowed arm, measured from the model. */
const chain: ArmChain = {
  pivots: [at(-0.451, 0.915, -1.176), at(-0.285, 0.823, -1.098), at(0.501, 1.051, -1.076), at(-0.251, 1.076, -1.057)],
  axes: [at(0, 1, 0), hinge, hinge, hinge],
  tool: at(-0.426, 1.389, -0.991),
  radii: { shoulder: clearance.shoulder, upper: clearance.upper, forearm: clearance.forearm, turret: moveClearance.turret },
  limits,
}

/** The mast and the space its head turns in, the open pad with Ginny's rotors over it, and the body. */
const mast = at(0.557, 1.793, -0.713)
const obstacles: ArmObstacles = {
  capsules: [{ a: at(mast.x, moveClearance.mastFoot, mast.z), b: mast, r: clearance.mast }],
  spheres: [],
  cylinders: [
    { x: mast.x, z: mast.z, y0: mast.y - moveClearance.head.below, y1: mast.y + moveClearance.head.above, r: moveClearance.head.radius },
    { x: -0.08, z: 0.65, y0: 1.66, y1: 1.96, r: 0.94 },
    { x: -0.08, z: 0.65, y0: 2.2, y1: 2.42, r: 0.62 },
  ],
  boxes: [...bodyBoxes, ...frontBoxes],
}

const stow = [0, 0, 0, 0]
/** Joint angles at Ginny, recorded in the game. */
const jobs = {
  handover: [-1.27, -1.33, 2 * Math.PI - 2.47, -0.98],
  clean: [-1.27, -1.29, 2 * Math.PI - 2.47, -1.39],
  install: [-1.24, -1.31, 2 * Math.PI - 2.47, -1.32],
}

function plan(from: number[], to: number[]): ArmPath & { overlap: number } {
  const made = planArmPath(chain, from, to, obstacles)
  while (!made.work(50));
  return made.best()
}

const steps = Array.from({ length: 101 }, (_, k) => k / 100)
const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6))

describe('armPoints', () => {
  it('gives the stowed pivots at zero', () => {
    const points = armPoints(chain, stow)
    chain.pivots.forEach((pivot, i) => expect(points[i].y).toBeCloseTo(pivot.y, 6))
    expect(points[4].x).toBeCloseTo(chain.tool.x, 6)
  })

  it('keeps the links their length in any pose', () => {
    const apart = (p: Vec[], i: number) => Math.hypot(p[i].x - p[i + 1].x, p[i].y - p[i + 1].y, p[i].z - p[i + 1].z)
    const rest = armPoints(chain, stow)
    for (const pose of Object.values(jobs)) {
      const points = armPoints(chain, pose)
      for (let i = 0; i < 4; i += 1) expect(apart(points, i)).toBeCloseTo(apart(rest, i), 6)
    }
  })
})

describe.each(Object.entries(jobs))("Percy's arm from the stow to %s", (_, goal) => {
  const path = plan(stow, goal)

  it('starts and ends where it should, within the joint limits all the way', () => {
    near(armPathAt(path, 0), stow)
    near(armPathAt(path, 1), goal)
    for (const t of steps) {
      armPathAt(path, t).forEach((angle, joint) => {
        expect(angle).toBeGreaterThanOrEqual(limits[joint][0])
        expect(angle).toBeLessThanOrEqual(limits[joint][1])
      })
    }
  })

  it('turns every joint at once, and none of them the long way round', () => {
    const middle = steps.filter((t) => t > 0.15 && t < 0.85)
    const turning = middle.map((t) => {
      const now = armPathAt(path, t)
      return armPathAt(path, t + 0.01).filter((angle, joint) => Math.abs(angle - now[joint]) > 0.002).length
    })
    expect(turning.reduce((sum, n) => sum + n, 0) / turning.length).toBeGreaterThan(3)
    expect(path.length).toBeLessThan(4.5)
  })

  it('stays clear of Percy, its mast and head, the pad and Ginny', () => {
    // The ends touch a little: the stow rests on the body, and a job reaches in under the rotors.
    const allowed = Math.max(armOverlap(chain, stow, obstacles), armOverlap(chain, goal, obstacles)) + 0.06
    for (const t of steps) expect(armOverlap(chain, armPathAt(path, t), obstacles)).toBeLessThan(allowed)
    expect(path.overlap).toBeLessThan(0.005)
  })
})

describe("The upper arm over the front of Percy's deck", () => {
  it.each(Object.entries(jobs))('never sweeps through it on the way to %s', (_, goal) => {
    const path = plan(stow, goal)
    const front: ArmObstacles = { capsules: [], spheres: [], cylinders: [], boxes: frontBoxes }
    for (const t of steps) {
      const [, upper, elbow] = armPoints(chain, armPathAt(path, t))
      expect(armPenetration([{ a: upper, b: elbow, r: 0.05 }], front)).toBeLessThan(0.02)
    }
  })
})

describe('planArmPath', () => {
  it('plans the same move the same way, however the work is split up', () => {
    const whole = planArmPath(chain, stow, jobs.clean, obstacles)
    expect(whole.work(armPlanTries)).toBe(true)
    expect(plan(stow, jobs.clean)).toEqual(whole.best())
  })

  it('takes a short hop between two jobs', () => {
    expect(plan(jobs.clean, jobs.install).length).toBeLessThan(1)
  })
})
