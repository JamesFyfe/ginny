import { describe, expect, it } from 'vitest'
import { terrainTuning } from '../config/tuning.ts'
import { dustDevilTuning } from '../config/urgent.ts'
import { devilLine } from './devilPath.ts'
import { freshTrackFrom, trackReach, trackShade, writeTrackFrame } from './siteGround.ts'
import { terrainHeight } from './terrain.ts'

const frame = new Float32Array(3)
function at(x: number, z: number) {
  writeTrackFrame(x, z, 1, frame, 0)
  return { across: frame[0], along: frame[1], strength: frame[2] }
}

/** Points about the mission's first dust-devil track that are on it, a metre apart. */
const onTrack: { x: number; z: number }[] = []
for (let x = -150; x <= -60; x += 1) {
  for (let z = -120; z <= -40; z += 1) if (Math.abs(at(x, z).across) < 1 && at(x, z).strength > 0) onTrack.push({ x, z })
}

describe('writeTrackFrame', () => {
  it('finds the track, with ground on both sides of its middle', () => {
    expect(onTrack.length).toBeGreaterThan(20)
    expect(onTrack.some(({ x, z }) => at(x, z).across > 0)).toBe(true)
    expect(onTrack.some(({ x, z }) => at(x, z).across < 0)).toBe(true)
  })

  it('has no strength past the reach of its strands', () => {
    for (let x = -150; x <= -60; x += 3) {
      for (let z = -120; z <= -40; z += 3) {
        const { across, strength } = at(x, z)
        if (Math.abs(across) > trackReach + 3) expect(strength).toBe(0)
      }
    }
    expect(at(5000, 5000).strength).toBe(0)
  })

  it('runs on smoothly along the track, so the strokes do not break', () => {
    for (const { x, z } of onTrack) {
      const here = at(x, z)
      const next = at(x + 0.1, z)
      if (next.strength > 0) expect(Math.abs(next.along - here.along)).toBeLessThan(0.5)
    }
  })
})

describe('the track of the dust devil to come', () => {
  const { points, along } = devilLine()

  it('lies along its line, marked apart from the old ones', () => {
    expect(points.length).toBeGreaterThan(100)
    for (let i = 20; i < points.length - 20; i += 15) {
      const here = at(points[i].x, points[i].z)
      expect(Math.abs(here.across)).toBeLessThan(0.1)
      expect(here.along - freshTrackFrom).toBeCloseTo(along[i], 0)
      expect(here.strength).toBeGreaterThan(0.5)
    }
  })

  it('never comes back near itself, where the shader could not tell its two parts apart', () => {
    for (let i = 0; i < points.length; i += 1) for (let j = i + 1; j < points.length; j += 1) {
      if (along[j] - along[i] < 50) continue
      expect(Math.hypot(points[i].x - points[j].x, points[i].z - points[j].z)).toBeGreaterThan(2 * trackReach * (dustDevilTuning.track.width / 2) + 5)
    }
  })

  it('keeps to open ground, off the hills and out of the crater', () => {
    for (let i = 1; i < points.length; i += 1) {
      const climb = terrainHeight(points[i].x, points[i].z, terrainTuning) - terrainHeight(points[i - 1].x, points[i - 1].z, terrainTuning)
      expect(Math.abs(climb) / (along[i] - along[i - 1]), `${along[i].toFixed()} m along`).toBeLessThan(0.35)
    }
  })

  it('has no beat to it: some bends are far wider than others', () => {
    // Where it crosses the straight line from end to end, and how far off it gets between.
    const [a, b] = [points[0], points[points.length - 1]]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    expect(length).toBeCloseTo(Math.hypot(dustDevilTuning.to.ahead - dustDevilTuning.from.ahead, dustDevilTuning.to.left - dustDevilTuning.from.left))
    const off = points.map((p) => ((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / length)
    const bends: number[] = [0]
    for (let i = 1; i < off.length; i += 1) {
      if (off[i] * off[i - 1] < 0) bends.push(0)
      bends[bends.length - 1] = Math.max(bends[bends.length - 1], Math.abs(off[i]))
    }
    const wide = bends.filter((bend) => bend > 3)
    expect(Math.max(...wide)).toBeGreaterThan(2 * Math.min(...wide))
  })

  it('is not in the ground colours the map is painted from, which would give it away', () => {
    for (const { x, z } of points) expect(trackShade(x, z)).toBe(0)
  })
})
