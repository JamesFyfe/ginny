import type { ReactNode } from 'react'
import { Key } from './Key.tsx'
import { useResources, type ResourcesView } from './resources.ts'

const views: readonly { id: ResourcesView; name: string }[] = [
  { id: 'store', name: 'Store' },
  { id: 'journal', name: 'Field journal' },
]

/** The left side of Resources: a list that scrolls under the switch. */
export function ResourcesSide({ children }: { children: ReactNode }) {
  return (
    <div className="resources-side">
      <ResourcesSwitch />
      <div className="workshop-list">{children}</div>
    </div>
  )
}

/** Store or Field journal. The one not showing has the key that turns to it. */
function ResourcesSwitch() {
  const view = useResources((state) => state.view)
  return (
    <nav className="resources-switch" aria-label="Resources">
      {views.map(({ id, name }) => (
        <button key={id} type="button" className="workshop-tab" aria-pressed={view === id} onClick={() => useResources.setState({ view: id })}>
          {view === id ? null : <Key k="C" />}
          {name}
        </button>
      ))}
    </nav>
  )
}
