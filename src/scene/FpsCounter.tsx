import { useEffect, useRef } from 'react'
import { usePreferences } from '../state/preferences.ts'

/** Settings · Show frame rate. */
export function FpsCounter() {
  return usePreferences((state) => state.frameRate) ? <Counter /> : null
}

/** Frames per second, averaged over half a second, bottom left. Writes the text directly so it never re-renders React. */
function Counter() {
  const label = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let frame = 0
    let frames = 0
    let since = performance.now()
    let worst = 0
    let last = since
    const loop = (now: number) => {
      frames += 1
      worst = Math.max(worst, now - last)
      last = now
      const span = now - since
      if (span >= 500 && label.current) {
        label.current.textContent = `${Math.round((frames * 1000) / span)} fps · ${worst.toFixed(0)} ms worst`
        frames = 0
        worst = 0
        since = now
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [])

  return <span ref={label} className="fps" aria-hidden="true" />
}
