import { describe, expect, it } from 'vitest'
import { judgeShot, type ShotDef, type ShutterContext } from './mission.ts'
import { maxZoomFor } from './upgrades.ts'
import { clampZoom, heldZoom, wheelZoom, zoomedFov, zoomedOffAxis, zoomReachScale } from './zoom.ts'

describe('onboard camera zoom', () => {
  it('stays between 1× and the camera top: no zoom stock, 4× with the Telephoto element, 8× with Camera II', () => {
    expect(maxZoomFor([])).toBe(1)
    expect(maxZoomFor(['camera-tele'])).toBe(4)
    expect(maxZoomFor(['camera-2'])).toBe(8)
    expect(maxZoomFor(['camera-tele', 'camera-2'])).toBe(8)
    expect(wheelZoom(1, 3, maxZoomFor([]))).toBe(1)
    expect(heldZoom(1, 1, 2, maxZoomFor([]))).toBe(1)
    expect(clampZoom(0.5, 2)).toBe(1)
    expect(clampZoom(3, 2)).toBe(2)
    expect(clampZoom(Number.NaN, 2)).toBe(1)
    expect(wheelZoom(1, 100, 4)).toBe(4)
    expect(wheelZoom(2, -100, 4)).toBe(1)
    expect(wheelZoom(1, 1, 4)).toBeCloseTo(1.15)
    expect(heldZoom(1, 1, 0.5, 4)).toBeCloseTo(Math.SQRT2)
    expect(heldZoom(2, -1, 1, 4)).toBeCloseTo(1)
  })

  it('narrows the lens', () => {
    expect(zoomedFov(50, 1)).toBeCloseTo(50)
    expect(zoomedFov(50, 2)).toBeCloseTo(26.25, 1)
    expect(zoomedOffAxis(0.2, 1)).toBeCloseTo(0.2)
    expect(zoomedOffAxis(0.2, 2)).toBeGreaterThan(0.38)
  })

  it('stretches reach in step with the zoom', () => {
    expect(zoomReachScale(1)).toBe(1)
    expect(zoomReachScale(2)).toBe(2)
    expect(zoomReachScale(4)).toBe(4)
    expect(zoomReachScale(8)).toBe(8)
  })
})

describe('framed pictures and zoom', () => {
  const rover = { x: -2, z: -3, y: 1 }
  const shot: ShotDef = { label: 'Percy', landed: false, frame: 'rover', bytes: 1, reach: 40 }
  /** Level with Percy, `metres` east of it, looking `offDeg` degrees to one side of it. */
  function from(metres: number, offDeg: number, zoom: number): ShutterContext {
    const a = (offDeg * Math.PI) / 180
    return {
      x: rover.x + metres,
      z: rover.z,
      yaw: 0,
      agl: 20,
      airborne: true,
      grounded: false,
      crashed: false,
      rover,
      view: { x: rover.x + metres, y: 1, z: rover.z, dx: -Math.cos(a), dy: 0, dz: Math.sin(a), zoom },
      radiusScale: zoomReachScale(zoom),
    }
  }

  it('narrows the frame cone as the lens narrows', () => {
    expect(judgeShot(shot, from(30, 15, 1))).toEqual({ ok: true })
    expect(judgeShot(shot, from(30, 15, 2))).toMatchObject({ ok: false, reason: 'not-in-frame' })
    expect(judgeShot(shot, from(30, 5, 2))).toEqual({ ok: true })
  })

  it('reaches farther zoomed in', () => {
    expect(judgeShot(shot, from(45, 0, 1))).toMatchObject({ ok: false, reason: 'too-far' })
    expect(judgeShot(shot, from(45, 0, 2))).toEqual({ ok: true })
  })

  it('counts a 10 m picture from 40 m at 4×, and from anywhere in between', () => {
    const near = { ...shot, reach: 10 }
    expect(judgeShot(near, from(39, 0, 1))).toMatchObject({ ok: false, reason: 'too-far' })
    for (const metres of [5, 12, 20, 39]) expect(judgeShot(near, from(metres, 0, 4)), `${metres} m`).toEqual({ ok: true })
    expect(judgeShot(near, from(42, 0, 4))).toMatchObject({ ok: false, reason: 'too-far' })
  })

  it('needs to stand farther back to fit the whole subject in when zoomed', () => {
    const whole = { ...shot, whole: true }
    expect(judgeShot(whole, from(8, 0, 1))).toEqual({ ok: true })
    expect(judgeShot(whole, from(8, 0, 4))).toMatchObject({ ok: false, reason: 'too-close', message: expect.stringMatching(/zoom out/) })
  })
})
