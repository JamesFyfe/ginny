import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { journal } from '../game/journal.ts'
import { JournalArt } from './JournalArt.tsx'

it('has a drawing for every page of the field journal', () => {
  const draw = (id: string) => renderToStaticMarkup(createElement(JournalArt, { id }))
  const blank = draw('no such page').length
  for (const { id } of journal) {
    expect(draw(id).length, id).toBeGreaterThan(blank + 500)
    expect(draw(id), id).not.toContain('NaN')
  }
})
