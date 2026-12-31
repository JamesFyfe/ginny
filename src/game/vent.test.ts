import { describe, expect, it } from 'vitest'
import { terrainTuning } from '../config/tuning.ts'
import { ventTuning } from '../config/vent.ts'
import { terrainHeight } from './terrain.ts'
import { sub, dot, cross } from './vec.ts'
import { insideVent, keepInVent, ventAlong, ventAt, ventFailAt, ventFloor, ventLength, ventMesh, ventMouth } from './vent.ts'

const mesh = ventMesh()
const corner = (v: number) => ({ x: mesh.positions[v * 3], y: mesh.positions[v * 3 + 1], z: mesh.positions[v * 3 + 2] })

describe('the vent', () => {
  it('goes far down and bends out of sight of the sky', () => {
    expect(ventMouth.y - ventFloor).toBeGreaterThan(200)
    // The straight line from the last drop to the mouth runs through rock.
    const low = ventAt(ventFailAt)
    const blocked = Array.from({ length: 200 }, (_, k) => k / 200).some((t) => {
      const here = ventAlong({ x: low.x + (ventMouth.x - low.x) * t, y: low.y + (ventMouth.y - low.y) * t, z: low.z + (ventMouth.z - low.z) * t })
      return here.off > here.radius * 1.3
    })
    expect(blocked).toBe(true)
  })

  it('leaves room to fly down the middle, all the way', () => {
    for (let v = 0; v < mesh.positions.length / 3; v += 1) {
      if (mesh.along[v] <= 2 || mesh.along[v] >= ventLength) continue
      const here = ventAlong(corner(v))
      expect(here.off).toBeGreaterThan(here.radius * (1 - ventTuning.rough) - 0.9)
      expect(here.off).toBeLessThan(here.radius * (1 + ventTuning.rough) + 1.5)
    }
  })

  it('faces the open air everywhere', () => {
    let wrong = 0
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const [a, b, c] = [corner(mesh.indices[i]), corner(mesh.indices[i + 1]), corner(mesh.indices[i + 2])]
      const normal = cross(sub(b, a), sub(c, a))
      const along = mesh.along[mesh.indices[i]]
      const toAir = along <= 3 || along >= ventLength ? { x: 0, y: 1, z: 0 } : sub(ventAlong(a).middle, a)
      if (along > 3 || along < -1) wrong += dot(normal, toAir) <= 0 ? 1 : 0
    }
    expect(wrong / (mesh.indices.length / 3)).toBeLessThan(0.01)
  })

  it('covers the edge of the hole in the ground', () => {
    const hole = ventMouth.radius + ventTuning.clip
    for (let v = 0; v < mesh.positions.length / 3; v += 1) {
      if (mesh.along[v] > 0) continue
      const p = corner(v)
      const r = Math.hypot(p.x - ventMouth.x, p.z - ventMouth.z)
      if (r < hole + 2.5) expect(p.y).toBeGreaterThan(terrainHeight(p.x, p.z, terrainTuning, true))
      if (mesh.along[v] === -ventTuning.lip.reach) expect(p.y).toBeLessThan(terrainHeight(p.x, p.z, terrainTuning, true))
    }
  })

  it('knows inside from outside, and holds a camera in', () => {
    expect(insideVent(ventAt(120))).toBe(true)
    expect(insideVent({ x: ventMouth.x, y: ventMouth.y + 5, z: ventMouth.z })).toBe(false)
    expect(insideVent({ x: ventMouth.x + 60, y: ventMouth.y + 5, z: ventMouth.z })).toBe(false)
    const middle = ventAt(130)
    const held = ventAlong(keepInVent({ x: middle.x + 40, y: middle.y, z: middle.z }))
    expect(held.off).toBeLessThan(held.radius)
  })
})
