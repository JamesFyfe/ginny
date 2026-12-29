import { describe, expect, it } from 'vitest'
import { roverWheels } from '../config/tuning.ts'
import { roverPoseAt, roverRoute } from './rover.ts'
import { landingRuts, rutReach, rutsUntil, wheelFrames, wheelRuts } from './wheelTracks.ts'

const everywhere = { minX: -1e5, maxX: 1e5, minZ: -1e5, maxZ: 1e5 }
const total = roverRoute.cumulative.at(-1)!

function frame(x: number, z: number, spacing = 1) {
  const out = new Float32Array(3)
  wheelFrames(everywhere, spacing)(x, z, out, 0)
  return { across: out[0], along: out[1], strength: out[2] }
}

describe('wheel tracks', () => {
  it("puts a rut under each of Percy's middle wheels all along the drive, corners included", () => {
    let loose = 0
    for (let s = 0.5; s < total; s += 3.7) {
      const pose = roverPoseAt(s)
      for (const wheel of roverWheels.slice(0, 2)) {
        // A point square to its side, where the middle wheels run.
        const x = pose.x + wheel.x * Math.cos(pose.yaw)
        const z = pose.z - wheel.x * Math.sin(pose.yaw)
        const at = frame(x, z)
        expect(at.strength, `${s}`).toBe(1)
        const off = Math.abs(Math.abs(at.across) - wheelRuts.offset)
        // In a hairpin the inner wheel crosses its own way round, and the nearer pass is drawn.
        expect(off, `${s}`).toBeLessThan(0.42)
        if (off > wheelRuts.halfWidth) loose += 1
        expect(Math.sign(at.across), `${s}`).toBe(Math.sign(wheel.x))
        expect(Math.abs(at.along - s), `${s}`).toBeLessThan(2)
      }
    }
    expect(loose).toBeLessThan(5)
  })

  it('has nothing off the line, and says where the line is a few cells before it draws', () => {
    const pose = roverPoseAt(150)
    const side = (metres: number, spacing: number) =>
      frame(pose.x + metres * Math.cos(pose.yaw), pose.z - metres * Math.sin(pose.yaw), spacing)
    expect(side(200, 1)).toEqual({ across: 1000, along: 0, strength: 0 })
    const beyond = side(rutReach + 3, 1)
    expect(beyond.strength).toBe(0)
    expect(beyond.across).toBeCloseTo(rutReach + 3, 1)
    expect(side(rutReach + 1.2, 1).strength).toBe(1)
  })

  it('costs nothing in a chunk far from the drive', () => {
    const out = new Float32Array(3)
    wheelFrames({ minX: 9000, maxX: 9128, minZ: 9000, maxZ: 9128 }, 1)(9050, 9050, out, 0)
    expect([...out]).toEqual([1000, 0, 0])
  })

  it('starts with the ruts from where Percy landed, over the spot Ginny starts from', () => {
    const { x, z, fx, fz, metres, wheels } = landingRuts
    const parked = roverPoseAt(0)
    expect([x, z]).toEqual([parked.x, parked.z])
    // Ginny's spot, the origin, is between the two ruts, and between the first and last wheels' ends of them.
    const along = -(x * fx + z * fz)
    expect(Math.abs(z * fx - x * fz)).toBeLessThan(1e-6)
    expect(along).toBeGreaterThan(Math.max(...wheels))
    expect(along).toBeLessThan(metres + Math.max(...wheels))
  })

  it('runs up to the front wheels, and shows none before the first drive', () => {
    expect(rutsUntil(0)).toBe(0)
    expect(rutsUntil(500)).toBeCloseTo(500 + wheelRuts.front)
  })
})
