import { useEffect, useRef } from 'react'
import { finaleLive, useFinale } from './finale.ts'

/** Black over the picture until the film has one of its own, and again while Ginny comes round on the summit. */
export function FinaleScreen() {
  const phase = useFinale((state) => state.phase)
  const veil = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (phase !== 'film' && phase !== 'waking') return
    let frame = 0
    const follow = () => {
      if (veil.current) veil.current.style.opacity = String(phase === 'film' ? (finaleLive.drawn ? 0 : 1) : 1 - finaleLive.sight)
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [phase])
  return phase === 'film' || phase === 'waking' ? <div ref={veil} className="finale-veil" /> : null
}
