import { describe, expect, it } from 'vitest'
import { missionById, missions } from '../game/mission.ts'
import { focusedSearchAreas } from '../game/finding.ts'
import { createCampaign, stepCampaign, type Campaign } from '../game/campaign.ts'
import { surveyById } from '../game/survey.ts'
import { useFlightHud, type HudState } from './hud.ts'
import { drawSurveys, readDashes, trackDashes } from './radarMarks.ts'
import { paintAcross, paintColumn, type Pixels } from './radarPaint.ts'
import { openTrace, scopeCaption, scopeOn, scopeProgress, scopeReading } from './radarScope.ts'
import { traceReadout } from './readoutTrace.ts'

function board(id: string): Campaign {
  const campaign = createCampaign()
  return { ...campaign, owned: ['radar-1'], missions: campaign.missions.map((state) => ({ ...state, status: state.id === id ? 'available' : 'locked' })) }
}

const hud = (at: { x: number; z: number }, more: Partial<HudState> = {}): HudState => ({
  ...useFlightHud.getState(), craftX: at.x, craftZ: at.z, agl: 8, speed: 5, airborne: true, grounded: false, ...more,
})

const ice = surveyById('polygon-ice')!
const hollows = surveyById('foothills-hollows')!
const def = missionById(missions, 'cracked-ground')!

describe('the radar panel', () => {
  it('is up only while she flies near an open survey', () => {
    expect(openTrace(createCampaign())).toBeNull()
    expect(openTrace({ ...board('cracked-ground'), owned: [] })).toBeNull()
    expect(openTrace(board('cracked-ground'))!.survey).toBe(ice)
    expect(scopeOn(ice, hud(ice.stations[0]))).toBe(true)
    // Too high or too fast it stays, so the static shows.
    expect(scopeOn(ice, hud(ice.stations[0], { agl: 40, speed: 15 }))).toBe(true)
    expect(scopeOn(ice, hud(ice.stations[0], { airborne: false }))).toBe(false)
    expect(scopeOn(ice, hud({ x: ice.centre.x + 300, z: ice.centre.z }))).toBe(false)
  })

  it('says why it is static, what is below, and the way back', () => {
    const live = board('cracked-ground')
    const trace = openTrace(live)!
    const say = (state: HudState, from = live) => scopeCaption(trace, scopeReading(trace, state, from))
    const { x, z } = ice.stations[0]
    expect(say(hud(ice.centre))).toEqual({ text: expect.stringMatching(/^Ice [78]\.\d m down$/), tone: 'plain' })
    expect(say(hud({ x: x + 5, z }))).toEqual({ text: 'No ice', tone: 'plain' })
    expect(say(hud({ x, z }, { agl: 30 }))).toEqual({ text: 'Too high · under 20 m', tone: 'warn' })
    expect(say(hud({ x, z }, { speed: 12 }))).toEqual({ text: 'Too fast · under 9 m/s', tone: 'warn' })
    const begun = { ...live, surveys: { 'polygon-ice': { stations: [0, 1] } } }
    expect(say(hud({ x: x + 25, z }, { headingDeg: 0 }), begun)).toEqual({ text: '◀ Edge to the left', tone: 'cue' })
    expect(scopeProgress(trace, { progress: 0.625, read: new Set() })).toBe('62%')
    expect(scopeProgress(openTrace(board('through-the-lava'))!, { progress: 0.5, read: new Set([0, 1, 2, 3, 4, 5, 6, 7]) })).toBe('1 of 4 · 50%')
  })

  it('reads out the way there, then what to change, then the share', () => {
    const live = board('cracked-ground')
    const { x, z } = ice.stations[0]
    const say = (state: HudState, from = live) => traceReadout(def, 0, state, from)?.text
    expect(say(hud({ x: x - 700, z }))).toMatch(/m E$/)
    expect(say(hud({ x, z }, { airborne: false }))).toBe('Lift off')
    expect(say(hud({ x, z }, { agl: 25 }))).toBe('Lower')
    expect(say(hud({ x, z }, { agl: 1 }))).toBe('Higher')
    expect(say(hud({ x, z }, { speed: 11 }))).toBe('Slower')
    const read = stepCampaign(live, { dt: 0.05, drawWatts: 0, roverDistance: 300, airborne: true, rotorSpeed: 1, agl: 8, speed: 5, craft: { x, z, agl: 8 } })
    expect(say(hud({ x, z }), read)).toBe('3%')
  })

  it('searches the whole survey on the map and the compass', () => {
    const area = focusedSearchAreas(def, board('cracked-ground').missions.find((state) => state.id === 'cracked-ground')!)[0]
    for (const station of ice.stations) expect(Math.hypot(station.x - area.x, station.z - area.z)).toBeLessThan(area.radius)
    expect(area.radius).toBeLessThan(110)
  })
})

describe('the radar picture', () => {
  const picture = (width: number, height: number): Pixels => ({ data: new Uint8ClampedArray(width * height * 4), width, height })
  const bright = (pixels: Pixels, column: number, row: number) => {
    const at = (row * pixels.width + column) * 4
    return pixels.data[at] + pixels.data[at + 1] + pixels.data[at + 2]
  }
  const half = () => 0.5

  it('shows the ice as a bright band on the side it is on', () => {
    const across = picture(60, 60)
    const { x, z } = ice.stations[0]
    // Heading north on the east edge: the ice is to the left, about 9 m down of 14.
    paintAcross(across, x, z, 0, 14, false, 14, 1, half)
    expect(bright(across, 12, 39)).toBeGreaterThan(400)
    expect(bright(across, 48, 39)).toBeLessThan(330)
  })

  it('shows a hollow dark under a bright crown, and only static with no signal', () => {
    const column = picture(1, 80)
    const at = hollows.stations[3]
    paintColumn(column, 0, at.x, at.z, false, 8, 1, half)
    const rows = Array.from({ length: 80 }, (_, row) => bright(column, 0, row))
    const crown = rows.indexOf(Math.max(...rows.slice(2)))
    expect(rows[crown]).toBeGreaterThan(500)
    expect(rows[crown + 5]).toBeLessThan(30)
    paintColumn(column, 0, at.x, at.z, false, 8, 0, half)
    const flat = Array.from({ length: 80 }, (_, row) => bright(column, 0, row))
    expect(Math.max(...flat)).toBe(Math.min(...flat))
  })
})

describe('marks', () => {
  it('dashes what is read along its own line, and the track', () => {
    const dashes = readDashes(hollows, new Set([0, 1]))
    expect(dashes).toHaveLength(2)
    for (const [a, b] of dashes) expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(hollows.def.spacing * 0.66)
    expect(trackDashes(hollows).length).toBeGreaterThan(50)
    expect(trackDashes(ice)).toEqual([])
  })

  it('draws on the map only what is read, the found hollows whole', () => {
    let strokes = 0
    const nothing = () => undefined
    const ctx = { beginPath: nothing, moveTo: nothing, lineTo: nothing, setLineDash: nothing, stroke: () => (strokes += 1) } as unknown as CanvasRenderingContext2D
    const toScreen = (x: number, z: number) => ({ x, y: z })
    drawSurveys(ctx, toScreen, board('cracked-ground'), ice)
    expect(strokes).toBe(0)
    const first = hollows.stations.flatMap((station, i) => (station.part === 0 ? [i] : []))
    drawSurveys(ctx, toScreen, { ...board('through-the-lava'), surveys: { 'foothills-hollows': { stations: first } } }, hollows)
    // Percy's track, a dash for each station, and the hollow.
    expect(strokes).toBe(1 + first.length + 1)
  })
})
