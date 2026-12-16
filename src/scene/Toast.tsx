import { useEffect } from 'react'
import { useCampaign } from '../state/campaign.ts'

/** Seconds on screen: long enough to read, about 15 characters a second, never under 5 s. */
function readSeconds(text: string): number {
  return Math.max(5, Math.min(20, 2 + text.length / 15))
}

/** The campaign's latest notice, bottom centre, cleared once there was time to read it. */
export function Toast() {
  const notice = useCampaign((state) => state.live.notice)
  const noticeId = useCampaign((state) => state.live.noticeId)

  useEffect(() => {
    if (!notice) return
    const handle = window.setTimeout(() => useCampaign.getState().clearNotice(), readSeconds(notice) * 1000)
    return () => window.clearTimeout(handle)
  }, [noticeId, notice])

  if (!notice) return null
  return (
    <div className="toast" role="status" key={noticeId}>
      {notice}
    </div>
  )
}
