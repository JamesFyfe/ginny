import type { FieldNote } from '../game/fieldNotes.ts'
import { FieldDrawing } from './FieldDrawing.tsx'

/** A note's drawing, taped in (src/game/fieldNotes.ts). */
export function FieldPlate({ note, name }: { note: FieldNote; name?: string }) {
  return (
    <div className="field-plate">
      <FieldDrawing id={note.id} name={name ?? note.name ?? note.id} labels={note.labels} />
    </div>
  )
}

/** Where else it is found, as rows of a `workshop-facts` list. */
export function NoteFacts({ note }: { note: FieldNote }) {
  return (
    <>
      <div>
        <dt>On Earth</dt>
        <dd>{note.earth}</dd>
      </div>
      {note.mars ? (
        <div>
          <dt>Mars history</dt>
          <dd>{note.mars}</dd>
        </div>
      ) : null}
    </>
  )
}
