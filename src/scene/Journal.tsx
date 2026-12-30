import { Fragment, useRef } from 'react'
import { journalLength, journalPages, type JournalLabel, type JournalPage } from '../game/journal.ts'
import { materialUses } from '../game/upgrades.ts'
import { useCampaign } from '../state/campaign.ts'
import { JournalArt } from './JournalArt.tsx'
import { usePick } from './pick.ts'
import { PickRow } from './PickRow.tsx'
import { turnResources } from './resources.ts'
import { ResourcesSide } from './ResourcesSide.tsx'
import { UpgradeArt } from './UpgradeArt.tsx'
import { useWindowControls } from './windowControls.ts'

/** The field journal, in Resources: a drawing and notes for everything found so far (src/game/journal.ts). */
export function JournalPanel() {
  const live = useCampaign((state) => state.live)
  const panel = useRef<HTMLDivElement>(null)
  const pages = journalPages(live)
  const { picked, choose, step } = usePick(pages.map((page) => page.id))
  const at = pages.findIndex((page) => page.id === picked)
  const shown = pages[at]
  useWindowControls(panel, (action) => {
    if (action === 'up' || action === 'down') step(action === 'down' ? 1 : -1)
    else if (action === 'triangle') turnResources()
    else return false
    return true
  })
  return (
    <div className="workshop-body" ref={panel}>
      <ResourcesSide>
        <span className="resources-count">
          {pages.length} of {journalLength(pages)} pages
        </span>
        {pages.length === 0 ? <p className="journal-blank">Nothing here yet. Each new material and discovery gets a page.</p> : null}
        {[...new Set(pages.map((page) => page.chapter))].map((chapter) => (
          <Fragment key={chapter}>
            <p className="label journal-chapter">{chapter}</p>
            <ul className="picks">
              {pages.filter((page) => page.chapter === chapter).map((page) => (
                <PickRow key={page.id} picked={page.id === picked} onPick={() => choose(page.id)}>
                  <JournalArt id={page.id} />
                  <span className="pick-main">
                    <span className="pick-name">{page.name}</span>
                  </span>
                </PickRow>
              ))}
            </ul>
          </Fragment>
        ))}
      </ResourcesSide>
      <article className="workshop-detail">
        {/* A new page starts at the top. */}
        <div className="workshop-detail-scroll" data-pad-scroll key={shown?.id}>
          {shown ? <Page page={shown} turned={at % 2 === 1} owned={live.owned} /> : <Plate id="" />}
        </div>
      </article>
    </div>
  )
}

/** A drawing taped in. With no drawing it is a blank sheet. */
function Plate({ id, name, labels = [], turned = false }: { id: string; name?: string; labels?: JournalLabel[]; turned?: boolean }) {
  return (
    <div className={turned ? 'journal-plate turned' : 'journal-plate'}>
      <JournalArt id={id} name={name} labels={labels} />
    </div>
  )
}

function Page({ page, turned, owned }: { page: JournalPage; turned: boolean; owned: readonly string[] }) {
  const { material } = page
  const uses = material && !material.scienceOnly ? materialUses(material.id) : []
  return (
    <div className="journal-page">
      <Plate id={page.id} name={page.name} labels={page.labels} turned={turned} />
      <h3 className="journal-title">{page.name}</h3>
      <p className="workshop-text">{page.what}</p>
      {page.finding ? (
        <div className="journal-finding">
          <p className="label">{page.mission}</p>
          <p>{page.finding}</p>
        </div>
      ) : null}
      <dl className="workshop-facts">
        {material ? (
          <div>
            <dt>Forms</dt>
            <dd>{material.forms}</dd>
          </div>
        ) : null}
        <div>
          <dt>On Earth</dt>
          <dd>{page.earth}</dd>
        </div>
        {material ? (
          <div>
            <dt>{material.scienceOnly ? 'Look closer' : 'Workshop'}</dt>
            <dd>
              {material.use}
              {uses.length > 0 ? (
                <ul className="journal-uses">
                  {uses.map(({ def, count }) => (
                    <li key={def.id}>
                      <UpgradeArt id={def.id} part={def.part} />
                      {def.name}
                      {owned.includes(def.id) ? <span className="fitted" title="Fitted">✓</span> : <small>×{count}</small>}
                    </li>
                  ))}
                </ul>
              ) : null}
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  )
}
