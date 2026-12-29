import { describe, expect, it } from 'vitest'
import { mapLayout, plan } from '../config/map.ts'
import { terrainTuning } from '../config/tuning.ts'
import { createCampaign, takePhoto, type Campaign } from './campaign.ts'
import { focusedSearchAreas } from './finding.ts'
import { craterPartAt, craterParts, type CraterPart } from './map.ts'
import { judgeShot, missionById, missions, parseMissions, type CameraView, type ShutterContext } from './mission.ts'
import { terrainHeight } from './terrain.ts'

const centre = plan(mapLayout.quarry.at)
const def = missionById(missions, 'wall-strata')!
const everyPart = parseMissions([
  { ...{ id: 'parts', title: 'T', briefing: 'b', purpose: ['science'], insight: 1 }, shots: craterParts.map((part) => ({ label: part, part, maxRange: 10, orLanded: true, bytes: 1 })) },
])[0].shots
const shotOf = (part: CraterPart) => everyPart.find((shot) => shot.part === part)!

/** Ground points on `part` along a bearing, from the rim in. */
function along(bearing: number, part: CraterPart) {
  const points: { x: number; z: number; r: number }[] = []
  for (let r = mapLayout.quarry.radius * 1.4; r > 0; r -= 1) {
    const x = centre.x + r * Math.cos(bearing)
    const z = centre.z + r * Math.sin(bearing)
    if (craterPartAt(x, z, mapLayout) === part) points.push({ x, z, r })
  }
  return points
}

const bearings = Array.from({ length: 72 }, (_, i) => (i / 72) * Math.PI * 2)
const middle = <T>(list: T[]) => list[Math.floor(list.length / 2)]

/** The onboard camera `metres` from a part, inside the crater and level or above, looking straight at it. */
function facing(bearing: number, part: CraterPart, metres: number, zoom = 1): ShutterContext {
  const at = middle(along(bearing, part))
  const y = terrainHeight(at.x, at.z, terrainTuning)
  const up = part === 'cliff' ? 0.5 : 0.8
  const out = Math.sqrt(1 - up * up)
  const view: CameraView = {
    x: at.x - Math.cos(bearing) * metres * out, y: y + metres * up, z: at.z - Math.sin(bearing) * metres * out,
    dx: Math.cos(bearing) * out, dy: -up, dz: Math.sin(bearing) * out, zoom,
  }
  return {
    x: view.x, z: view.z, yaw: 0, agl: 5, airborne: true, grounded: false, crashed: false, rover: { x: 0, z: 0 }, view, radiusScale: zoom,
  }
}

describe("the parts of the big crater's edge", () => {
  it('has a cliff, then talus, then a lower slope on every bearing, each less steep than the one above', () => {
    const grades: Record<CraterPart, number[]> = { cliff: [], talus: [], slope: [] }
    for (const bearing of bearings) {
      const parts = craterParts.map((part) => along(bearing, part))
      for (const [i, points] of parts.entries()) {
        expect(points.length, `${craterParts[i]} at ${bearing}`).toBeGreaterThan(4)
        const top = points[0]
        const foot = points[points.length - 1]
        // One unbroken band, below the one before it.
        expect(top.r - foot.r).toBeCloseTo(points.length - 1)
        if (i > 0) expect(top.r).toBeLessThan(parts[i - 1][parts[i - 1].length - 1].r)
        grades[craterParts[i]].push((terrainHeight(top.x, top.z, terrainTuning) - terrainHeight(foot.x, foot.z, terrainTuning)) / (top.r - foot.r))
      }
    }
    const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length
    expect(mean(grades.cliff)).toBeGreaterThan(1)
    expect(mean(grades.talus)).toBeGreaterThan(0.35)
    expect(mean(grades.talus)).toBeLessThan(0.7)
    expect(mean(grades.slope)).toBeLessThan(0.3)
  })

  it('is nothing on the floor, on the rim or outside', () => {
    expect(craterPartAt(centre.x, centre.z, mapLayout)).toBeNull()
    expect(craterPartAt(centre.x + mapLayout.quarry.radius + 60, centre.z, mapLayout)).toBeNull()
    expect(craterPartAt(0, 0, mapLayout)).toBeNull()
  })
})

describe('The crater wall', () => {
  it('counts each part from within 10 m, all the way round the crater', () => {
    for (const bearing of bearings.filter((_, i) => i % 6 === 0)) {
      for (const part of craterParts) {
        const label = `${part} at ${bearing.toFixed(2)}`
        expect(judgeShot(shotOf(part), facing(bearing, part, 8)), label).toEqual({ ok: true })
        for (const other of craterParts) {
          if (other !== part) expect(judgeShot(shotOf(other), facing(bearing, part, 8)), label).toMatchObject({ reason: 'wrong-part' })
        }
      }
    }
  })

  it('reaches from farther off with a longer lens, and says how far without', () => {
    for (const part of craterParts) {
      expect(judgeShot(shotOf(part), facing(0, part, 30)), part).toMatchObject({ reason: 'too-far', message: expect.stringMatching(/3[01] m away, get within 10 m/) })
      expect(judgeShot(shotOf(part), facing(0, part, 30, 4)), part).toEqual({ ok: true })
    }
  })

  it('takes them in any order, one picture each, and shades the whole crater on the map', () => {
    let game: Campaign = {
      ...createCampaign(),
      missions: createCampaign().missions.map((state) => ({ ...state, status: state.id === def.id ? 'available' : 'locked' })),
    }
    const state = () => game.missions.find((item) => item.id === def.id)!
    const areas = focusedSearchAreas(def, state())
    // One mark for all three: any of the edge will do.
    expect(areas).toHaveLength(1)
    const [area] = areas
    for (const bearing of bearings) {
      const rim = along(bearing, 'cliff')[0]
      expect(Math.hypot(rim.x - area.x, rim.z - area.z)).toBeLessThan(area.radius)
    }
    game = takePhoto(game, facing(1, 'slope', 40))
    expect(game.hint).toMatch(/lower slope is 4[01] m away, get within 30 m/)
    expect(state().taken).toEqual([])
    game = takePhoto(game, facing(1, 'slope', 25))
    game = takePhoto(game, facing(3, 'slope', 8))
    expect(state().taken).toEqual([2])
    game = takePhoto(game, facing(4, 'cliff', 25))
    expect(state().status).toBe('active')
    game = takePhoto(game, facing(2, 'talus', 25))
    expect(state().status).toBe('captured')
  })
})
