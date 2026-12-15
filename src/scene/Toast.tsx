import { useEffect } from 'react'
import { useCampaign } from '../state/campaign.ts'

/** The campaign's latest notice, bottom centre, cleared after a few seconds. */
export function Toast() {
  const notice = useCampaign((state) => state.live.notice)
  const noticeId = useCampaign((state) => state.live.noticeId)

  useEffect(() => {
    if (!notice) return
    const handle = window.setTimeout(() => useCampaign.getState().clearNotice(), 7000)
    return () => window.clearTimeout(handle)
  }, [noticeId, notice])

  if (!notice) return null
  return (
    <div className="toast" role="status" key={noticeId}>
      {notice}
    </div>
  )
}
