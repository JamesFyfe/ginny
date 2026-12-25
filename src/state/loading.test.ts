import { beforeEach, describe, expect, it } from 'vitest'
import { failLoading, loadingLabel, loadingShare, loadingSteps, reportLoading, sceneLoaded, useLoading } from './loading.ts'

const initial = useLoading.getInitialState()
beforeEach(() => useLoading.setState(initial, true))

describe('loading', () => {
  it('opens only once every step is done, whatever the order', () => {
    const order = [...loadingSteps].reverse()
    for (const step of order) {
      expect(useLoading.getState().open).toBe(false)
      reportLoading(step.id)
    }
    expect(useLoading.getState().open).toBe(true)
    expect(loadingShare(useLoading.getState().progress)).toBe(1)
  })

  it('never moves the bar back', () => {
    reportLoading('ground', 0.6)
    reportLoading('ground', 0.4)
    reportLoading('ground', Number.NaN)
    expect(useLoading.getState().progress.ground).toBe(0.6)
  })

  it('names the first unfinished step', () => {
    expect(loadingLabel(useLoading.getState().progress)).toBe(loadingSteps[0].label)
    reportLoading('renderer')
    reportLoading('percy')
    expect(loadingLabel(useLoading.getState().progress)).toBe('Unpacking Ginny')
  })

  it('counts the scene as loaded before its first frames are', () => {
    for (const { id } of loadingSteps) if (id !== 'frames') reportLoading(id)
    expect(sceneLoaded()).toBe(true)
    expect(useLoading.getState().open).toBe(false)
  })

  it('stays shut after a failure, and ignores one once open', () => {
    failLoading()
    for (const { id } of loadingSteps) reportLoading(id)
    expect(useLoading.getState()).toMatchObject({ open: false, failed: true })
    useLoading.setState(initial, true)
    for (const { id } of loadingSteps) reportLoading(id)
    failLoading()
    expect(useLoading.getState()).toMatchObject({ open: true, failed: false })
  })
})
