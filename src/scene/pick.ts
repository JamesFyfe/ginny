import { useState } from 'react'

/** Which row of a list is picked: `id`, and where it was, for when it goes. */
export type Pick = { id: string; index: number }

/** The picked row's place in `ids`. When it has gone (a fitted upgrade), the one that took its place. -1 for an empty list. */
export function pickedIndex(ids: readonly string[], pick: Pick): number {
  const at = ids.indexOf(pick.id)
  return at >= 0 ? at : Math.min(pick.index, ids.length - 1)
}

/** A list with one row picked: which, how to pick another, and how to step up or down (it stops at the ends). */
export function usePick(ids: readonly string[]) {
  const [pick, setPick] = useState<Pick>({ id: '', index: 0 })
  const index = pickedIndex(ids, pick)
  const choose = (id: string) => setPick({ id, index: ids.indexOf(id) })
  const step = (by: number) => {
    const next = Math.max(0, Math.min(ids.length - 1, index + by))
    if (ids[next] !== undefined) setPick({ id: ids[next], index: next })
  }
  return { picked: ids[index] as string | undefined, choose, step }
}
