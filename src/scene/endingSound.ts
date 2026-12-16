import { useSoundSettings } from '../audio/settings.ts'

/**
 * The ending's own small sound: the rotor whine winding down as the power goes,
 * and the repeating tone the player followed, which stops with the power.
 * Its own AudioContext, so it does not depend on the flight scene's voices.
 * Quietly does nothing where audio is unavailable or muted.
 */
export type EndingSound = {
  /** Called every frame with the phase's progress. */
  update(phase: string, progress: number): void
  stop(): void
}

const silent: EndingSound = { update() {}, stop() {} }

export function startEndingSound(): EndingSound {
  const { muted, volume } = useSoundSettings.getState()
  const Context = typeof window === 'undefined' ? undefined : (window.AudioContext ?? undefined)
  if (muted || volume <= 0 || !Context) return silent
  try {
    const ctx = new Context()
    void ctx.resume().catch(() => {})
    const master = ctx.createGain()
    master.gain.value = volume * 0.5
    master.connect(ctx.destination)

    const whine = ctx.createOscillator()
    whine.type = 'sawtooth'
    whine.frequency.value = 420
    const whineFilter = ctx.createBiquadFilter()
    whineFilter.type = 'lowpass'
    whineFilter.frequency.value = 900
    const whineGain = ctx.createGain()
    whineGain.gain.value = 0
    whine.connect(whineFilter).connect(whineGain).connect(master)
    whine.start()

    const tone = ctx.createOscillator()
    tone.type = 'sine'
    tone.frequency.value = 196
    const toneGain = ctx.createGain()
    toneGain.gain.value = 0
    tone.connect(toneGain).connect(master)
    tone.start()

    const glide = (param: AudioParam, value: number) => param.setTargetAtTime(value, ctx.currentTime, 0.08)
    let stopped = false
    return {
      update(phase, progress) {
        if (stopped) return
        const now = ctx.currentTime
        // The tone pulses about once every 1.6 s, getting stronger on the way down.
        const pulse = Math.max(0, Math.sin((now / 1.6) * Math.PI * 2)) ** 6
        if (phase === 'descent') {
          glide(whineGain.gain, 0.05)
          glide(whine.frequency, 420)
          glide(toneGain.gain, pulse * (0.05 + 0.12 * progress))
        } else if (phase === 'power') {
          glide(whineGain.gain, 0.05 * (1 - progress))
          glide(whine.frequency, 420 - 330 * progress)
          glide(toneGain.gain, pulse * 0.17 * Math.max(0, 1 - progress * 1.6))
        } else {
          glide(whineGain.gain, 0)
          glide(toneGain.gain, 0)
        }
      },
      stop() {
        if (stopped) return
        stopped = true
        try {
          whine.stop()
          tone.stop()
        } catch {
          // Already stopped.
        }
        void ctx.close().catch(() => {})
      },
    }
  } catch {
    return silent
  }
}
