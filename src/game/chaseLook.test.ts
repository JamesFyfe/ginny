import { describe, expect, it } from 'vitest'
import { carriedShare, chaseLook, gimbalToward, heldPitch, onboardLook } from './chaseLook.ts'

const distance = 4.8
const height = 1.27
const toward = (heading: number, down: number) => ({ x: Math.sin(heading) * Math.cos(down), y: -Math.sin(down), z: -Math.cos(heading) * Math.cos(down) })

/** Which way the chase camera looks from an orbit, as FlightWorld places it. */
function view(craftYaw: number, look: { yaw: number; pitch: number }) {
  const flat = distance * Math.cos(look.pitch)
  const x = -Math.sin(craftYaw + look.yaw) * flat
  const y = -(height + distance * Math.sin(look.pitch))
  const z = -Math.cos(craftYaw + look.yaw) * flat
  const length = Math.hypot(x, y, z)
  return { x: x / length, y: y / length, z: z / length }
}

describe('Leaving the onboard camera', () => {
  it('looks the same way from behind Ginny, up or down', () => {
    for (const craftYaw of [0, 2, -3]) {
      for (const heading of [0, 1, 3, -2]) {
        for (const down of [-0.9, -0.4, 0.5, 1]) {
          const look = toward(heading, down)
          const seen = view(craftYaw, chaseLook(look, craftYaw, 0, distance, height))
          expect(seen.x).toBeCloseTo(look.x)
          expect(seen.y).toBeCloseTo(look.y)
          expect(seen.z).toBeCloseTo(look.z)
        }
      }
    }
  })

  it('keeps the usual height when the camera was level, and the pan when it looked straight down', () => {
    const level = chaseLook(toward(0, 0), 0, 0, distance, height)
    expect(level.yaw).toBeCloseTo(0)
    expect(level.pitch).toBeCloseTo(0)
    expect(chaseLook(toward(0, Math.PI / 2), 1, 0.7, distance, height).yaw).toBeCloseTo(-0.7)
  })
})

describe('An orbit the ground holds up', () => {
  it('is left alone when clear of it, and turned to look the same way when not', () => {
    const clear = (pitch: number) => Math.atan2(height + distance * Math.sin(pitch), distance * Math.cos(pitch))
    expect(heldPitch(-0.4, distance, height, clear)).toBe(-0.4)
    // Ground that has it look half as far up again.
    const held = (pitch: number) => (pitch < 0 ? clear(pitch) * 1.5 : clear(pitch))
    expect(held(heldPitch(-0.9, distance, height, held))).toBeCloseTo(clear(-0.9))
  })
})

describe('The chase camera at speed', () => {
  it('trails behind her, and keeps its distance looking back', () => {
    // Flying north at 19 m/s, eased as FlightWorld does it.
    const settled = (outX: number, outZ: number) => {
      const dt = 1 / 60
      let [x, z, ginny] = [outX, outZ, 0]
      for (let i = 0; i < 300; i += 1) {
        const moved = -19 * dt
        ginny += moved
        z += moved * carriedShare(outX, outZ, 0, moved)
        const ease = 1 - Math.exp(-dt * 4.5)
        x += (outX - x) * ease
        z += (ginny + outZ - z) * ease
      }
      return { x, z: z - ginny }
    }
    expect(settled(0, 4.8).z).toBeGreaterThan(8)
    expect(settled(0, -4.8).z).toBeCloseTo(-4.8, 1)
    expect(settled(4.8, 0).z).toBeCloseTo(0, 1)
  })
})

describe('Entering the onboard camera', () => {
  it('looks the way the chase view did, and leaving again brings that view back', () => {
    for (const heading of [0, 1, 3, -2]) {
      for (const pitch of [-1.1, -0.5, -0.2, 0, 0.1, 0.4, 1]) {
        const chase = view(0.8, { yaw: heading, pitch })
        const look = onboardLook(chase, distance, height)
        expect(Math.atan2(look.x, look.z)).toBeCloseTo(Math.atan2(chase.x, chase.z))
        const back = chaseLook(look, 0.8, 0, distance, height)
        expect(back.pitch).toBeCloseTo(pitch)
        expect(Math.cos(back.yaw - heading)).toBeCloseTo(1)
      }
    }
  })

  it('is level from the usual chase view, and exact when that looks well up or down', () => {
    expect(onboardLook(view(0, { yaw: 0, pitch: 0 }), distance, height).y).toBeCloseTo(0)
    for (const pitch of [-1, 0.5]) {
      const chase = view(0, { yaw: 0, pitch })
      expect(onboardLook(chase, distance, height)).toEqual(chase)
    }
  })

  it('turns the gimbal there on a tipped craft too', () => {
    const [c, s] = [Math.cos(0.3), Math.sin(0.3)]
    // Nose 0.3 down, facing north.
    const body = { forward: { x: 0, y: -s, z: -c }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: c, z: -s } }
    expect(gimbalToward(toward(0, 0.3), body).tilt).toBeCloseTo(0)
    expect(gimbalToward(toward(0, 0), body).tilt).toBeCloseTo(-0.3)
    expect(gimbalToward({ x: 1, y: 0, z: 0 }, body).pan).toBeCloseTo(Math.PI / 2)
  })
})
