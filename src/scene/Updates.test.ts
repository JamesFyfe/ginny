import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { useCampaign } from '../state/campaign.ts'
import { UpdateLog, Updates } from './Updates.tsx'

vi.mock('../state/campaign.ts', async () => {
  const { create } = await import('zustand')
  const { createCampaign } = await import('../game/campaign.ts')
  return { useCampaign: create(() => ({ live: createCampaign() })) }
})

it('keeps routine news in the log and only interrupts for a live urgent find', () => {
  const { live } = useCampaign.getState()
  live.messages = ['find-pebbles', 'tone-first', 'find-dust-devil'].map((id) => ({ id, text: id, at: 0, read: false }))
  const mission = live.missions.find((item) => item.id === 'dust-devil')!
  mission.status = 'available'
  live.log.push({ id: 1, text: 'Battery empty', at: 0, read: false })
  const alert = renderToStaticMarkup(createElement(Updates))
  expect(alert).toContain('find-dust-devil')
  expect(alert).not.toContain('find-pebbles')
  expect(alert).not.toContain('tone-first')
  expect(alert).not.toContain('Battery empty')
  expect(alert).toContain('Urgent mission')
  mission.status = 'locked'
  const earth = live.missions.find((item) => item.id === 'earth-photo')!
  earth.status = 'available'
  live.messages.push({ id: 'find-earth-photo', text: 'Earth is up', at: 0, read: false })
  const calm = renderToStaticMarkup(createElement(Updates))
  expect(calm).toContain('Tonight')
  expect(calm).not.toContain('Urgent')
  earth.status = 'locked'
  mission.status = 'expired'
  expect(renderToStaticMarkup(createElement(Updates))).toContain('Battery empty')
  live.log[0].read = true
  expect(renderToStaticMarkup(createElement(Updates))).toBe('')
  const log = renderToStaticMarkup(createElement(UpdateLog))
  for (const item of live.messages) expect(log).toContain(item.text)
})
