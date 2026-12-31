import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { fieldNotes } from '../game/fieldNotes.ts'
import { FieldDrawing } from './FieldDrawing.tsx'

it('has a drawing for every field note', () => {
  const draw = (id: string) => renderToStaticMarkup(createElement(FieldDrawing, { id }))
  const blank = draw('no such note').length
  for (const { id } of fieldNotes) {
    expect(draw(id).length, id).toBeGreaterThan(blank + 500)
    expect(draw(id), id).not.toContain('NaN')
  }
})
