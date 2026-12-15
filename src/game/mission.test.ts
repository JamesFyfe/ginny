import { describe, expect, it } from 'vitest'
import {
  acceptMission,
  initialMissions,
  judgePhoto,
  markCaptured,
  markComplete,
  missions,
} from './mission.ts'

const def = missions[0]

describe('missions content', () => {
  it('matches the test-flight JSON', () => {
    expect(def).toEqual({
      id: 'test-flight',
      title: 'Test flight',
      briefing:
        'Climb clear of the pad and bring back one picture from at least 10 metres. The rover will check the camera and the link.',
      objective: 'Photograph the ground from 10 m or higher, then send the image to the rover.',
      kind: 'photo',
      minAgl: 10,
      photoBytes: 1_600_000,
      insight: 10,
      bonusInsight: 5,
      targetSol: 2,
    })
  })
})

describe('mission flow', () => {
  it('starts every mission as available', () => {
    const states = initialMissions(missions)
    expect(states).toEqual([{ id: 'test-flight', status: 'available' }])
  })

  it('accepts test-flight and refuses a second accept while active', () => {
    const start = initialMissions(missions)
    const active = acceptMission(start, 'test-flight')
    expect(active[0].status).toBe('active')
    const again = acceptMission(active, 'test-flight')
    expect(again).toEqual(active)
    expect(again).not.toBe(active)
  })
})

describe('judgePhoto', () => {
  it('blocks shutter until the mission is active and high enough', () => {
    expect(judgePhoto(def, 'available', 20, true, true)).toEqual({ ok: false, reason: 'not-active' })
    expect(judgePhoto(def, 'active', 12, false, true)).toEqual({ ok: false, reason: 'grounded' })
    expect(judgePhoto(def, 'active', 9.9, true, true)).toEqual({ ok: false, reason: 'too-low' })
    expect(judgePhoto(def, 'active', 12, true, false)).toEqual({ ok: false, reason: 'wrong-camera' })
    expect(judgePhoto(def, 'active', 10, true, true)).toEqual({
      ok: true,
      bytes: 1_600_000,
      agl: 10,
    })
    expect(judgePhoto(def, 'captured', 20, true, true)).toEqual({ ok: false, reason: 'already' })
    expect(judgePhoto(def, 'complete', 20, true, true)).toEqual({ ok: false, reason: 'not-active' })
  })

  it('checks the camera after the mission state and liftoff, before altitude', () => {
    expect(judgePhoto(def, 'available', 20, true, false)).toEqual({ ok: false, reason: 'not-active' })
    expect(judgePhoto(def, 'captured', 20, true, false)).toEqual({ ok: false, reason: 'already' })
    expect(judgePhoto(def, 'active', 12, false, false)).toEqual({ ok: false, reason: 'grounded' })
    expect(judgePhoto(def, 'active', 2, true, false)).toEqual({ ok: false, reason: 'wrong-camera' })
  })
})

describe('capture and complete', () => {
  it('marks captured then complete; complete from active is a no-op', () => {
    const active = acceptMission(initialMissions(missions), 'test-flight')
    const captured = markCaptured(active, 'test-flight')
    expect(captured[0].status).toBe('captured')
    const complete = markComplete(captured, 'test-flight')
    expect(complete[0].status).toBe('complete')
    const stuck = markComplete(active, 'test-flight')
    expect(stuck[0].status).toBe('active')
  })
})

describe('immutability', () => {
  it('does not mutate input state arrays', () => {
    const start = initialMissions(missions)
    const startCopy = start.map((state) => ({ ...state }))
    acceptMission(start, 'test-flight')
    markCaptured(start, 'test-flight')
    markComplete(start, 'test-flight')
    expect(start).toEqual(startCopy)
  })
})