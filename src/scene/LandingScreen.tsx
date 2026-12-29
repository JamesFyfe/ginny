import { useEffect, useRef, useState } from 'react'
import { landingLook } from '../config/landing.ts'
import { Key } from './Key.tsx'
import { landingLive, skipKeys, skipLanding, useLanding } from './landing.ts'

/** Over the opening scene: the bars round its picture, how to skip it, and the dark between it and the game when it is. */
export function LandingScreen() {
  const phase = useLanding((state) => state.phase)
  // Stays through the fade back in. A game that opens without the scene never shows it.
  const [here, setHere] = useState(phase !== 'done')
  const playing = phase === 'playing'

  useEffect(() => {
    if (!playing) return
    // No key flies or opens anything yet. N still mutes, and browser shortcuts still work.
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.code === 'KeyN') return
      event.stopImmediatePropagation()
      if (!skipKeys.includes(event.code) || event.repeat) return
      event.preventDefault()
      skipLanding()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [playing])

  useEffect(() => {
    if (phase !== 'done' || !here) return
    const timer = window.setTimeout(() => setHere(false), landingLook.fade * 1000 + 100)
    return () => window.clearTimeout(timer)
  }, [phase, here])

  const bars = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!here) return
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const window = bars.current
      const screen = window?.parentElement
      if (!window || !screen) return
      // The clear middle grows until it covers the screen.
      const whole = Math.max(screen.clientWidth / window.clientWidth, screen.clientHeight / window.clientHeight) + 0.01
      window.style.transform = `scale(${1 + (whole - 1) * (1 - landingLive.bars)})`
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [here])

  if (!here || phase === 'waiting') return null
  return (
    <div className={phase === 'leaving' ? 'landing-screen dark' : 'landing-screen'} style={{ transitionDuration: `${landingLook.fade}s` }}>
      <div ref={bars} className="landing-bars" />
      {playing ? (
        <p className="landing-skip">
          <Key k="Enter" /> to skip
        </p>
      ) : null}
    </div>
  )
}
