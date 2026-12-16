import { soundTuning } from '../config/sound.ts'
import type { ArmMix, RotorMix, WindMix } from './mix.ts'
import { toggleMute, useSoundSettings } from './settings.ts'

/**
 * Synthesized game audio. Browsers only allow sound after a click or key press,
 * so nothing is built until the first one. Continuous voices (rotor, wind, rover)
 * run all the time at zero level and Soundscape sets their levels each frame;
 * one-shots are short envelopes built when played.
 */

export type WorldMix = {
  rotor: RotorMix
  wind: WindMix
  /** Rover drive level, 0..1 after distance. */
  drive: number
  /** Rover arm servos. */
  arm: ArmMix
  /** Cleaning puff level. */
  puff: number
  /** Rover mast head servos. */
  mast: ArmMix
  /** Rover electronics hum level. */
  roverHum: number
}

export type OneShot =
  | 'uiClick'
  | 'uiTick'
  | 'notice'
  | 'shutter'
  | 'delivered'
  | 'install'
  | 'landing'
  | 'crash'
  | 'breakup'
  | 'batteryLow'
  | 'batteryCritical'
  | 'batteryDead'
  | 'warning'
  | 'sleep'
  | 'toggle'
  | 'roverTick'
  | 'roverChirp'

type Voices = {
  ctx: AudioContext
  master: GainNode
  world: GainNode
  ui: GainNode
  noise: AudioBuffer
  rotor: {
    hum1: OscillatorNode
    hum2: OscillatorNode
    hum: GainNode
    lfo: OscillatorNode
    chopFilter: BiquadFilterNode
    chop: GainNode
    whineOsc: OscillatorNode
    whine: GainNode
  }
  wind: { filter: BiquadFilterNode; gain: GainNode }
  drive: GainNode
  arm: { gain: GainNode; servo: OscillatorNode; ripple: OscillatorNode; hiss: BiquadFilterNode }
  puff: GainNode
  mast: { gain: GainNode; gears: BiquadFilterNode; tone: OscillatorNode }
  roverHum: GainNode
}

/** Parameter smoothing for continuous voices, seconds. */
const glide = 0.06

let voices: Voices | null = null
let lastShotAt = 0

function audioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ?? null
}

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

function loopNoise(ctx: AudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  // Different start points so the loops do not share a pattern.
  source.start(0, Math.random() * buffer.duration)
  return source
}

function filter(ctx: AudioContext, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode {
  const node = ctx.createBiquadFilter()
  node.type = type
  node.frequency.value = frequency
  node.Q.value = q
  return node
}

function gain(ctx: AudioContext, value = 0): GainNode {
  const node = ctx.createGain()
  node.gain.value = value
  return node
}

function osc(ctx: AudioContext, type: OscillatorType, frequency: number): OscillatorNode {
  const node = ctx.createOscillator()
  node.type = type
  node.frequency.value = frequency
  node.start()
  return node
}

function build(): Voices | null {
  const Ctx = audioContextClass()
  if (!Ctx) return null
  const ctx = new Ctx()
  const master = gain(ctx, masterLevel())
  master.connect(ctx.destination)
  // Thin air: world sounds lose their top end. UI sounds come through the headset, so skip it.
  const mars = filter(ctx, 'lowpass', soundTuning.marsLowpassHz)
  mars.connect(master)
  const world = gain(ctx, 1)
  world.connect(mars)
  const ui = gain(ctx, 1)
  ui.connect(master)
  const noise = noiseBuffer(ctx, 2)

  // Rotor: a soft low body for the coaxial pair, blade chop on top, and a little motor whine.
  // Rounded waves under a low filter, so the body is felt more than heard and does not drone.
  const humFilter = filter(ctx, 'lowpass', soundTuning.rotor.humLowpassHz)
  const hum = gain(ctx)
  humFilter.connect(hum).connect(world)
  const hum1 = osc(ctx, 'triangle', soundTuning.rotor.bladeHz)
  const hum2 = osc(ctx, 'sine', soundTuning.rotor.bladeHz * soundTuning.rotor.detune)
  hum1.connect(humFilter)
  hum2.connect(humFilter)

  const chopFilter = filter(ctx, 'bandpass', soundTuning.rotor.chopCenterHz, 1.1)
  const pulse = gain(ctx, 0.5)
  const chop = gain(ctx)
  loopNoise(ctx, noise).connect(chopFilter).connect(pulse).connect(chop).connect(world)
  const lfo = osc(ctx, 'sine', soundTuning.rotor.bladeHz)
  const lfoDepth = gain(ctx, 0.5)
  lfo.connect(lfoDepth).connect(pulse.gain)

  const whine = gain(ctx)
  const whineOsc = osc(ctx, 'sine', soundTuning.rotor.whineHz)
  whineOsc.connect(whine).connect(world)

  // Wind: low rumbling noise; the filter opens as it picks up.
  const windLow = filter(ctx, 'lowpass', soundTuning.wind.calmHz, 0.9)
  const windHigh = filter(ctx, 'highpass', 45)
  const windGain = gain(ctx)
  const windSway = gain(ctx, 1)
  loopNoise(ctx, noise).connect(windHigh).connect(windLow).connect(windSway).connect(windGain).connect(world)
  // A slow swell so even steady wind moves a little.
  const sway = osc(ctx, 'sine', 0.13)
  const swayDepth = gain(ctx, 0.25)
  sway.connect(swayDepth).connect(windSway.gain)

  // Rover drive: motor hum and gravel under the wheels.
  const drive = gain(ctx)
  const motor = osc(ctx, 'triangle', 96)
  const motorLevel = gain(ctx, 0.5)
  motor.connect(filter(ctx, 'lowpass', 300)).connect(motorLevel).connect(drive)
  const gravel = gain(ctx, 0.7)
  loopNoise(ctx, noise).connect(filter(ctx, 'bandpass', 900, 0.8)).connect(gravel).connect(drive)
  drive.connect(world)

  // Arm servos: a soft motor whir with a gear ripple on it and a little gear hiss.
  // Pitch and level follow how fast the joints turn, so it rises and settles with each move.
  const armGain = gain(ctx)
  const armTexture = gain(ctx, 0.8)
  const servo = osc(ctx, 'triangle', soundTuning.rover.armLowHz)
  servo.connect(filter(ctx, 'lowpass', 420, 0.6)).connect(armTexture)
  const hiss = filter(ctx, 'bandpass', soundTuning.rover.armLowHz * 14, 1.4)
  const hissLevel = gain(ctx, 0.25)
  loopNoise(ctx, noise).connect(hiss).connect(hissLevel).connect(armTexture)
  // Gear teeth: a gentle amplitude ripple a few times the motor pitch below it.
  const ripple = osc(ctx, 'sine', soundTuning.rover.armLowHz / 3)
  const rippleDepth = gain(ctx, 0.2)
  ripple.connect(rippleDepth).connect(armTexture.gain)
  armTexture.connect(armGain).connect(world)

  // Cleaning puff: a hiss of air.
  const puff = gain(ctx)
  loopNoise(ctx, noise).connect(filter(ctx, 'highpass', 400)).connect(puff).connect(world)

  // Mast head: breathy gear noise, softly pulsed like turning teeth, over a faint low tone.
  // No bright oscillator, so it reads as a mechanism rather than a whine.
  const mastGain = gain(ctx)
  const mastTexture = gain(ctx, 0.8)
  const mastGears = filter(ctx, 'bandpass', soundTuning.rover.mastLowHz, 1.6)
  loopNoise(ctx, noise).connect(mastGears).connect(mastTexture)
  const teeth = osc(ctx, 'sine', 23)
  teeth.connect(gain(ctx, 0.35)).connect(mastTexture.gain)
  const mastTone = osc(ctx, 'sine', soundTuning.rover.mastLowHz / 5)
  mastTone.connect(gain(ctx, 0.25)).connect(mastTexture)
  mastTexture.connect(mastGain).connect(world)

  // Electronics hum: a soft mains-like tone with a breath of fan noise, slowly wavering.
  const roverHum = gain(ctx)
  const humTone = gain(ctx, 1)
  osc(ctx, 'sine', soundTuning.rover.humHz).connect(humTone)
  osc(ctx, 'sine', soundTuning.rover.humHz * 2.01).connect(gain(ctx, 0.3)).connect(humTone)
  loopNoise(ctx, noise).connect(filter(ctx, 'bandpass', 520, 0.6)).connect(gain(ctx, 0.5)).connect(humTone)
  const waver = osc(ctx, 'sine', 0.21)
  waver.connect(gain(ctx, 0.2)).connect(humTone.gain)
  humTone.connect(roverHum).connect(world)

  return {
    ctx,
    master,
    world,
    ui,
    noise,
    rotor: { hum1, hum2, hum, lfo, chopFilter, chop, whineOsc, whine },
    wind: { filter: windLow, gain: windGain },
    drive,
    arm: { gain: armGain, servo, ripple, hiss },
    puff,
    mast: { gain: mastGain, gears: mastGears, tone: mastTone },
    roverHum,
  }
}

function masterLevel(): number {
  const { volume, muted } = useSoundSettings.getState()
  return muted ? 0 : volume
}

function ready(): Voices | null {
  return voices && voices.ctx.state === 'running' ? voices : null
}

function unlock() {
  if (!voices) voices = build()
  if (voices && voices.ctx.state === 'suspended' && document.visibilityState === 'visible') void voices.ctx.resume()
}

function set(param: AudioParam, value: number, ctx: AudioContext) {
  param.setTargetAtTime(Number.isFinite(value) ? value : 0, ctx.currentTime, glide)
}

/** Continuous voices for this frame. Cheap to call every frame. */
export function setWorldMix(mix: WorldMix) {
  const v = ready()
  if (!v) return
  const { ctx, rotor } = v
  set(rotor.hum1.frequency, mix.rotor.hz, ctx)
  set(rotor.hum2.frequency, mix.rotor.hz * soundTuning.rotor.detune, ctx)
  set(rotor.lfo.frequency, mix.rotor.hz, ctx)
  set(rotor.hum.gain, mix.rotor.hum, ctx)
  set(rotor.chop.gain, mix.rotor.chop, ctx)
  set(rotor.whineOsc.frequency, mix.rotor.whineHz, ctx)
  set(rotor.whine.gain, mix.rotor.whine, ctx)
  set(v.wind.gain.gain, mix.wind.gain, ctx)
  set(v.wind.filter.frequency, mix.wind.hz, ctx)
  set(v.drive.gain, mix.drive, ctx)
  set(v.arm.gain.gain, mix.arm.level, ctx)
  set(v.arm.servo.frequency, mix.arm.hz, ctx)
  set(v.arm.ripple.frequency, mix.arm.hz / 3, ctx)
  set(v.arm.hiss.frequency, mix.arm.hz * 14, ctx)
  set(v.puff.gain, mix.puff, ctx)
  set(v.mast.gain.gain, mix.mast.level, ctx)
  set(v.mast.gears.frequency, mix.mast.hz, ctx)
  set(v.mast.tone.frequency, mix.mast.hz / 5, ctx)
  set(v.roverHum.gain, mix.roverHum, ctx)
}

/** Fade the world out, for when the flight scene is not running. */
export function silenceWorld() {
  const v = ready()
  if (!v) return
  for (const param of [v.rotor.hum.gain, v.rotor.chop.gain, v.rotor.whine.gain, v.wind.gain.gain, v.drive.gain, v.arm.gain.gain, v.puff.gain, v.mast.gain.gain, v.roverHum.gain]) {
    set(param, 0, v.ctx)
  }
}

type ToneSpec = {
  hz: number
  to?: number
  seconds: number
  level: number
  type?: OscillatorType
  delay?: number
  attack?: number
}

function tone(v: Voices, bus: AudioNode, spec: ToneSpec) {
  const start = v.ctx.currentTime + (spec.delay ?? 0)
  const end = start + spec.seconds
  const node = v.ctx.createOscillator()
  node.type = spec.type ?? 'sine'
  node.frequency.setValueAtTime(spec.hz, start)
  if (spec.to) node.frequency.exponentialRampToValueAtTime(spec.to, end)
  const env = v.ctx.createGain()
  env.gain.setValueAtTime(0, start)
  env.gain.linearRampToValueAtTime(spec.level, start + (spec.attack ?? 0.005))
  env.gain.exponentialRampToValueAtTime(0.0001, end)
  node.connect(env).connect(bus)
  node.start(start)
  node.stop(end + 0.02)
}

type NoiseSpec = {
  seconds: number
  level: number
  type: BiquadFilterType
  hz: number
  to?: number
  q?: number
  delay?: number
  attack?: number
}

function burst(v: Voices, bus: AudioNode, spec: NoiseSpec) {
  const start = v.ctx.currentTime + (spec.delay ?? 0)
  const end = start + spec.seconds
  const source = v.ctx.createBufferSource()
  source.buffer = v.noise
  const shape = filter(v.ctx, spec.type, spec.hz, spec.q ?? 0.8)
  shape.frequency.setValueAtTime(spec.hz, start)
  if (spec.to) shape.frequency.exponentialRampToValueAtTime(spec.to, end)
  const env = v.ctx.createGain()
  env.gain.setValueAtTime(0, start)
  env.gain.linearRampToValueAtTime(spec.level, start + (spec.attack ?? 0.004))
  env.gain.exponentialRampToValueAtTime(0.0001, end)
  source.connect(shape).connect(env).connect(bus)
  source.start(start, Math.random() * (v.noise.duration - spec.seconds - 0.1))
  source.stop(end + 0.02)
}

/** Seconds since the last one-shot, so a notice can stay quiet behind the sound that caused it. */
export function secondsSinceShot(): number {
  return typeof performance === 'undefined' ? Infinity : performance.now() / 1000 - lastShotAt
}

/** Play a one-shot. `strength` (0..1) scales the ones that vary, like the landing thud. */
export function play(name: OneShot, strength = 1) {
  const v = ready()
  if (!v) return
  // Ambient ticks are not events: they should not hold back a notice.
  const ambient = name === 'uiClick' || name === 'uiTick' || name === 'roverTick'
  if (!ambient && typeof performance !== 'undefined') lastShotAt = performance.now() / 1000
  const s = soundTuning.shot
  const { world, ui } = v
  switch (name) {
    case 'uiClick':
      tone(v, ui, { hz: 1500, to: 900, seconds: 0.05, level: s.uiClick, type: 'triangle' })
      return
    case 'uiTick':
      tone(v, ui, { hz: 2200, seconds: 0.018, level: s.uiClick * 0.5, type: 'triangle' })
      return
    case 'toggle':
      tone(v, ui, { hz: 660, seconds: 0.06, level: s.toggle, type: 'triangle' })
      tone(v, ui, { hz: 990, seconds: 0.08, level: s.toggle, type: 'triangle', delay: 0.055 })
      return
    case 'notice':
      tone(v, ui, { hz: 784, seconds: 0.16, level: s.notice })
      tone(v, ui, { hz: 1175, seconds: 0.22, level: s.notice * 0.8, delay: 0.09 })
      return
    case 'shutter':
      // Mechanical click, then a short electronic confirm.
      burst(v, ui, { seconds: 0.03, level: s.shutter, type: 'highpass', hz: 2500 })
      burst(v, ui, { seconds: 0.045, level: s.shutter * 0.7, type: 'bandpass', hz: 1400, q: 2, delay: 0.06 })
      tone(v, ui, { hz: 1760, seconds: 0.05, level: s.shutter * 0.25, delay: 0.13 })
      return
    case 'delivered':
      // Data in at the rover, Insight awarded: a rising three-note chime.
      ;[659, 880, 1319].forEach((hz, i) =>
        tone(v, ui, { hz, seconds: 0.32 - i * 0.04, level: s.delivered, type: 'triangle', delay: i * 0.09 }),
      )
      return
    case 'install':
      // Servo sweep, then the part seating.
      tone(v, world, { hz: 180, to: 320, seconds: 0.45, level: s.install * 0.35, type: 'sawtooth', attack: 0.05 })
      tone(v, world, { hz: 140, to: 55, seconds: 0.22, level: s.install, delay: 0.45 })
      burst(v, world, { seconds: 0.08, level: s.install * 0.6, type: 'bandpass', hz: 1800, q: 3, delay: 0.45 })
      tone(v, ui, { hz: 1047, seconds: 0.25, level: s.delivered * 0.8, type: 'triangle', delay: 0.62 })
      return
    case 'landing':
      tone(v, world, { hz: 90, to: 38, seconds: 0.18 + 0.1 * strength, level: s.landing * strength })
      burst(v, world, { seconds: 0.12 + 0.18 * strength, level: s.landing * 0.6 * strength, type: 'lowpass', hz: 700, to: 200 })
      return
    case 'crash':
      tone(v, world, { hz: 110, to: 30, seconds: 0.5, level: s.crash })
      burst(v, world, { seconds: 0.7, level: s.crash * 0.8, type: 'lowpass', hz: 1800, to: 180 })
      burst(v, world, { seconds: 0.1, level: s.crash * 0.4, type: 'bandpass', hz: 2400, q: 4, delay: 0.05 })
      return
    case 'breakup':
      tone(v, world, { hz: 120, to: 28, seconds: 0.7, level: s.crash })
      burst(v, world, { seconds: 1.1, level: s.crash, type: 'lowpass', hz: 2200, to: 150 })
      // Pieces settling.
      for (let i = 0; i < 5; i++) {
        burst(v, world, {
          seconds: 0.06,
          level: s.crash * (0.35 - i * 0.05),
          type: 'bandpass',
          hz: 1600 + Math.random() * 1600,
          q: 5,
          delay: 0.25 + i * 0.13 + Math.random() * 0.06,
        })
      }
      return
    case 'batteryLow':
      tone(v, ui, { hz: 880, seconds: 0.12, level: s.alert, type: 'square' })
      tone(v, ui, { hz: 880, seconds: 0.12, level: s.alert, type: 'square', delay: 0.2 })
      return
    case 'batteryCritical':
      for (let i = 0; i < 3; i++) tone(v, ui, { hz: 1046, seconds: 0.1, level: s.alert, type: 'square', delay: i * 0.15 })
      return
    case 'batteryDead':
      // The low-battery beep, slower and stepping down: the same voice, now final.
      ;[880, 660, 440].forEach((hz, i) =>
        tone(v, ui, { hz, seconds: 0.16, level: s.alert, type: 'square', delay: i * 0.24 }),
      )
      return
    case 'warning':
      tone(v, ui, { hz: 1320, seconds: 0.07, level: s.warning, type: 'square' })
      return
    case 'roverTick':
      // A relay clicking over inside Percy, sometimes with a faint electronic tick after it.
      burst(v, world, { seconds: 0.025, level: s.roverTick * strength, type: 'bandpass', hz: 1900 + Math.random() * 600, q: 3 })
      if (Math.random() < 0.5) tone(v, world, { hz: 1400 + Math.random() * 500, seconds: 0.04, level: s.roverTick * 0.4 * strength, delay: 0.09 })
      return
    case 'roverChirp':
      // Percy noticing Ginny: two soft rising blips and the mast servos taking up.
      tone(v, world, { hz: 880, to: 1175, seconds: 0.09, level: s.roverChirp * strength, type: 'triangle' })
      tone(v, world, { hz: 1175, to: 1480, seconds: 0.11, level: s.roverChirp * strength, type: 'triangle', delay: 0.12 })
      return
    case 'sleep':
      // Time passing: a slow falling breath of air.
      burst(v, ui, { seconds: 1.3, level: s.sleep, type: 'bandpass', hz: 1800, to: 220, q: 1.2, attack: 0.25 })
      tone(v, ui, { hz: 523, seconds: 0.6, level: s.notice * 0.6, delay: 0.7, attack: 0.05 })
      return
  }
}

/**
 * Start listening: the first click or key builds the audio, UI buttons click (not in the sleep or pause menus),
 * M toggles mute, and the sound pauses while the tab is hidden. Returns a cleanup.
 */
export function installSound(): () => void {
  if (typeof window === 'undefined') return () => {}
  let lastTick = 0
  const onGesture = () => unlock()
  // The sleep menu stays quiet (its own whoosh says the choice was taken), and so does the pause menu.
  const silent = (target: Element | null) => Boolean(target?.closest?.('.sleep, .quiet'))
  const onClick = (event: MouseEvent) => {
    const target = event.target as Element | null
    if (target?.closest?.('button') && !silent(target)) play('uiClick')
  }
  const onInput = (event: Event) => {
    const target = event.target as HTMLInputElement | null
    if (target?.type !== 'range' || silent(target)) return
    const now = performance.now()
    if (now - lastTick < 45) return
    lastTick = now
    play('uiTick')
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.code !== 'KeyM' || event.repeat) return
    const target = event.target as HTMLElement | null
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
    toggleMute()
  }
  const onVisibility = () => {
    if (!voices) return
    if (document.visibilityState === 'hidden') void voices.ctx.suspend()
    else void voices.ctx.resume()
  }
  const unsubscribe = useSoundSettings.subscribe(() => {
    if (voices) voices.master.gain.setTargetAtTime(masterLevel(), voices.ctx.currentTime, 0.03)
  })
  window.addEventListener('pointerdown', onGesture, true)
  window.addEventListener('keydown', onGesture, true)
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onClick, true)
  document.addEventListener('input', onInput, true)
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    unsubscribe()
    window.removeEventListener('pointerdown', onGesture, true)
    window.removeEventListener('keydown', onGesture, true)
    window.removeEventListener('keydown', onKey)
    document.removeEventListener('click', onClick, true)
    document.removeEventListener('input', onInput, true)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
