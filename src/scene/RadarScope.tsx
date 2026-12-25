import { useEffect, useRef, useState } from 'react'
import { play } from '../audio/engine.ts'
import { radarTuning } from '../config/radar.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { paintAcross, paintColumn } from './radarPaint.ts'
import { openTrace, scopeCaption, scopeOn, scopeProgress, scopeReading, type Trace } from './radarScope.ts'

/** Pixels of the two pictures, and how fast the long one runs. The page scales them. */
const picture = { height: 84, past: 168, across: 72, columnsPerSecond: 36, acrossPerSecond: 20 } as const
/** Seconds the panel stays up once the survey is done, to say so. */
const doneSeconds = 3

/**
 * The ground radar's panel. It is up by itself while Ginny flies near a survey on the board.
 * Two pictures share one depth scale: the ground she has just flown over, running off to the
 * left, and beside it the ground under her right now, from her left to her right. The second
 * one is what she steers by: an edge or a hollow drifts to the side it is on.
 */
export function RadarScope() {
  const trace = useTrace()
  const near = useFlightHud((hud) => trace != null && scopeOn(trace.survey, hud))
  if (!trace || !near) return null
  return <Scope key={`${trace.missionId}/${trace.index}`} trace={trace} />
}

/** The open trace step, held a moment after it is done. The same object while the step is the same. */
function useTrace(): Trace | null {
  const key = useCampaign((state) => {
    const open = openTrace(state.live)
    return open ? `${open.missionId}/${open.index}` : null
  })
  const [held, setHeld] = useState<{ key: string; trace: Trace } | null>(null)
  useEffect(() => {
    if (key) {
      const trace = openTrace(useCampaign.getState().live)
      setHeld(trace && { key, trace })
      return
    }
    const timer = window.setTimeout(() => setHeld(null), doneSeconds * 1000)
    return () => window.clearTimeout(timer)
  }, [key])
  return held?.trace ?? null
}

function Scope({ trace }: { trace: Trace }) {
  const past = useRef<HTMLCanvasElement>(null)
  const across = useRef<HTMLCanvasElement>(null)
  const share = useRef<HTMLSpanElement>(null)
  const caption = useRef<HTMLParagraphElement>(null)
  const { depth } = trace.survey.def

  // Drawn straight to the page, so nothing here renders React again while she flies.
  useEffect(() => {
    const pastCtx = past.current?.getContext('2d', { alpha: false })
    const acrossCtx = across.current?.getContext('2d', { alpha: false })
    if (!pastCtx || !acrossCtx) return
    const strip = pastCtx.createImageData(1, picture.height)
    const slice = acrossCtx.createImageData(picture.across, picture.height)
    let frame = 0
    let last = performance.now()
    let columns = 0
    let sinceAcross = Infinity
    let count = -1

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const hud = useFlightHud.getState()
      if (hud.paused) return
      const live = useCampaign.getState().live
      const reading = scopeReading(trace, hud, live)
      const { craftX: x, craftZ: z } = hud

      columns += dt * picture.columnsPerSecond
      const steps = Math.floor(columns)
      columns -= steps
      if (steps > 0) {
        pastCtx.drawImage(pastCtx.canvas, -steps, 0)
        for (let i = 0; i < steps; i += 1) {
          paintColumn(strip, 0, x, z, reading.inside, depth, reading.clear)
          pastCtx.putImageData(strip, picture.past - steps + i, 0)
        }
      }
      sinceAcross += dt
      if (sinceAcross >= 1 / picture.acrossPerSecond) {
        sinceAcross = 0
        paintAcross(slice, x, z, hud.headingDeg, radarTuning.swath, reading.inside, depth, reading.clear)
        acrossCtx.putImageData(slice, 0, 0)
      }

      const done = reading.progress >= 1
      const { text, tone } = scopeCaption(trace, reading)
      write(caption.current, done ? 'Survey complete' : text, `radar-caption ${done ? 'done' : tone}`)
      write(share.current, scopeProgress(trace, reading), 'radar-share')
      // A soft sounding for each stretch drawn. The first look only counts what was there.
      if (count >= 0 && reading.read.size > count) play('radarPing')
      count = reading.read.size
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [trace, depth])

  return (
    <section className="radar-scope panel" aria-label="Ground radar">
      <header className="radar-head">
        <span className="label">Ground radar</span>
        <span ref={share} className="radar-share" />
      </header>
      <div className="radar-pictures">
        <div className="radar-depth" aria-hidden="true">
          <span>0</span>
          <span>{depth / 2}</span>
          <span>{depth} m</span>
        </div>
        <canvas ref={past} className="radar-past" width={picture.past} height={picture.height} aria-hidden="true" />
        <div className="radar-across" aria-hidden="true">
          <canvas ref={across} width={picture.across} height={picture.height} />
          <span className="radar-side left">Left</span>
          <span className="radar-side right">Right</span>
        </div>
      </div>
      <p ref={caption} className="radar-caption" />
    </section>
  )
}

/** Sets text and class only when they change: this runs every frame. */
function write(element: HTMLElement | null, text: string, className: string): void {
  if (!element) return
  if (element.textContent !== text) element.textContent = text
  if (element.className !== className) element.className = className
}
