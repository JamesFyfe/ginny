import { soundTuning } from '../config/sound.ts'
import { distanceGain } from './mix.ts'
import type { ArmMix, DevilMix, RotorMix, ToneMix, WindMix } from './mix.ts'
import { toggleMute, useSoundSettings } from './settings.ts'
import { createSongs, noSongs, type SongPlayer, type SongScene } from './songs.ts'

/**
 * Synthesized game audio; only the music is recorded (songs.ts). Browsers only allow sound after a click or key press,
 * so nothing is built until the first one. Continuous voices (rotor, wind, rover)
 * run all the time at zero level and Soundscape sets their levels each frame;
 * one-shots are short envelopes built when played.
 */

export type WorldMix = {
  rotor: RotorMix
  wind: WindMix
  /** The dust devil's roar. */
  devil: DevilMix
  /** Rover drive level, 0..1 after distance. */
  drive: number
  /** Rover arm servos. */
  arm: ArmMix
  /** Cleaning puff level. */
  puff: number
  /** Welder crackle while an upgrade is fitted. */
  weld: number
  /** Rover mast head servos. */
  mast: ArmMix
  /** Ginny's winch motor. */
  winch: ArmMix
  /** The tone on Ginny's radio. */
  tone: ToneMix
}

export type OneShot =
  | 'uiClick'
  | 'uiTick'
  | 'notice'
  | 'shutter'
  | 'recordStart'
  | 'recordStop'
  | 'delivered'
  | 'landing'
  | 'crash'
  | 'breakup'
  | 'batteryLow'
  | 'batteryCritical'
  | 'batteryDead'
  | 'warning'
  | 'storm'
  | 'sleep'
  | 'toggle'
  | 'waypoint'
  | 'waypointOff'
  | 'radarPing'
  | 'roverTick'
  | 'roverChirp'
  | 'impact'
  | 'boost'
  | 'thrown'
  | 'short'
  | 'touchdown'
  | 'bridleCut'

type Voices = {
  ctx: AudioContext
  master: GainNode
  world: GainNode
  ui: GainNode
  noise: AudioBuffer
  wander: AudioBuffer
  /** Into the world through a soft limit, for wind loud enough to clip. */
  gale: GainNode
  music: SongPlayer
  rotor: {
    hum1: OscillatorNode
    hum2: OscillatorNode
    hum: GainNode
    lfo: OscillatorNode
    chop: GainNode
    whineOsc: OscillatorNode
    whine: GainNode
  }
  wind: { filter: BiquadFilterNode; gain: GainNode }
  devil: { roar: BiquadFilterNode; swing: GainNode; gain: GainNode; pan: StereoPannerNode }
  engines: { filter: BiquadFilterNode; gain: GainNode }
  drive: GainNode
  arm: { gain: GainNode; motor: OscillatorNode; grit: BiquadFilterNode }
  puff: GainNode
  weld: GainNode
  mast: { gain: GainNode; gears: BiquadFilterNode; tone: OscillatorNode }
  winch: { gain: GainNode; motor: OscillatorNode; grit: BiquadFilterNode }
  signal: { note: GainNode; static: GainNode; pan: StereoPannerNode }
}

/** Parameter smoothing for continuous voices, seconds. */
const glide = 0.06

let voices: Voices | null = null
let lastShotAt = 0
/** Kept here too, so a scene set before the first click is not lost. */
let musicScene = noSongs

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

/**
 * Crackle: silence scattered with tiny decaying grains of noise at random strengths, most
 * faint and a few loud. Sand crunching under a wheel, or a welding arc, depending on density.
 */
function crackleBuffer(ctx: AudioContext, seconds: number, grainsPerSecond: number, grainSeconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  const grainLength = Math.max(8, Math.floor(ctx.sampleRate * grainSeconds))
  const count = Math.floor(seconds * grainsPerSecond)
  let peak = 0
  for (let g = 0; g < count; g++) {
    const at = Math.floor(Math.random() * data.length)
    const size = Math.random() ** 2.5
    const length = Math.floor(grainLength * (0.5 + Math.random()))
    for (let i = 0; i < length; i++) {
      const j = (at + i) % data.length
      data[j] += (Math.random() * 2 - 1) * size * Math.exp((-5 * i) / length)
      peak = Math.max(peak, Math.abs(data[j]))
    }
  }
  if (peak > 0) for (let i = 0; i < data.length; i++) data[i] /= peak
  return buffer
}

/** A slow random wander, -1..1, a few new values a second, smoothly joined. Loops cleanly. */
function wanderBuffer(ctx: AudioContext, seconds: number, pointsPerSecond: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  const points = Math.max(2, Math.round(seconds * pointsPerSecond))
  const values = Array.from({ length: points }, () => Math.random() * 2 - 1)
  for (let i = 0; i < data.length; i++) {
    const p = (i / data.length) * points
    const k = Math.floor(p)
    const f = p - k
    const smooth = f * f * (3 - 2 * f)
    data[i] = values[k % points] * (1 - smooth) + values[(k + 1) % points] * smooth
  }
  return buffer
}

function loopNoise(ctx: AudioContext, buffer: AudioBuffer, rate = 1): AudioBufferSourceNode {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.playbackRate.value = rate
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

  const sand = crackleBuffer(ctx, 5, 420, 0.004)
  const arc = crackleBuffer(ctx, 3, 1400, 0.0015)
  const wander = wanderBuffer(ctx, 9, 5)

  // Rotor: a tonal buzz at the blade-pass rate and its harmonics, one voice per rotor of the
  // coaxial pair, slightly apart so they beat. Each rotor's pitch wanders a touch, as a flight
  // controller trims the motors. Blade air and motor whine sit quietly on top.
  const rt = soundTuning.rotor
  const real = new Float32Array(rt.harmonics.length + 1)
  const imag = new Float32Array([0, ...rt.harmonics])
  const bladeWave = ctx.createPeriodicWave(real, imag)
  const humFilter = filter(ctx, 'lowpass', rt.humLowpassHz)
  const hum = gain(ctx)
  humFilter.connect(hum).connect(world)
  const hum1 = osc(ctx, 'sine', rt.bladeHz)
  const hum2 = osc(ctx, 'sine', rt.bladeHz * rt.detune)
  for (const [voice, level] of [
    [hum1, 0.55],
    [hum2, 0.45],
  ] as const) {
    voice.setPeriodicWave(bladeWave)
    voice.connect(gain(ctx, level)).connect(humFilter)
    loopNoise(ctx, wander).connect(gain(ctx, rt.jitterCents)).connect(voice.detune)
  }

  const chopFilter = filter(ctx, 'bandpass', rt.chopCenterHz, 0.9)
  const pulse = gain(ctx, 0.6)
  const chop = gain(ctx)
  loopNoise(ctx, noise).connect(filter(ctx, 'lowpass', 900)).connect(chopFilter).connect(pulse).connect(chop).connect(world)
  const lfo = osc(ctx, 'sine', rt.bladeHz)
  lfo.connect(gain(ctx, 0.4)).connect(pulse.gain)

  const whine = gain(ctx)
  const whineOsc = osc(ctx, 'sine', rt.whineHz)
  whineOsc.connect(whine).connect(world)
  loopNoise(ctx, wander).connect(gain(ctx, rt.jitterCents)).connect(whineOsc.detune)

  // Wind: low rumbling noise, heard only in gusts; the filter opens as a gust swells.
  const windLow = filter(ctx, 'lowpass', soundTuning.wind.calmHz, 0.9)
  const windHigh = filter(ctx, 'highpass', 45)
  const windGain = gain(ctx)
  const windSway = gain(ctx, 1)
  loopNoise(ctx, noise).connect(windHigh).connect(windLow).connect(windSway).connect(windGain).connect(world)
  // A slow swirl inside each gust.
  const sway = osc(ctx, 'sine', 0.7)
  sway.connect(gain(ctx, 0.2)).connect(windSway.gain)

  // The dust devil: a broad roar and a hollow howl, both blown about by gusts that never come
  // on a beat. A gust is brighter as well as louder, which is what makes it sound like wind.
  const dv = soundTuning.devil
  // A shaper takes -1..1, so what comes in is scaled down to fit and the curve puts it back.
  const headroom = 4
  const gale = gain(ctx, 1 / headroom)
  const limit = ctx.createWaveShaper()
  limit.curve = Float32Array.from({ length: 2049 }, (_, i) => dv.ceiling * Math.tanh(((i / 1024 - 1) * headroom) / dv.ceiling))
  gale.connect(limit).connect(world)
  const devilPan = ctx.createStereoPanner()
  const devilGain = gain(ctx)
  const devilGusts = gain(ctx, 1)
  devilGusts.connect(devilGain).connect(devilPan).connect(gale)
  const slowGusts = loopNoise(ctx, wander, 0.17)
  slowGusts.connect(gain(ctx, dv.gusts)).connect(devilGusts.gain)
  loopNoise(ctx, wander, 1.3).connect(gain(ctx, dv.flutter)).connect(devilGusts.gain)
  const devilRoar = filter(ctx, 'lowpass', dv.farHz, 0.5)
  const devilSwing = gain(ctx, dv.farHz * dv.brighten)
  slowGusts.connect(devilSwing).connect(devilRoar.frequency)
  const devilAir = filter(ctx, 'highpass', 50)
  // Two loops at different speeds, so no pattern shows in a sound this long.
  loopNoise(ctx, noise).connect(devilAir)
  loopNoise(ctx, noise, 0.71).connect(devilAir)
  devilAir.connect(devilRoar).connect(devilGusts)
  const howl = filter(ctx, 'bandpass', dv.howlHz, 5)
  loopNoise(ctx, wander, 0.23).connect(gain(ctx, 700)).connect(howl.detune)
  devilRoar.connect(howl).connect(gain(ctx, dv.howl * 2)).connect(devilGusts)

  // The skycrane's engines: a steady roar with a deep rumble under it, a little ragged.
  const engineGain = gain(ctx)
  const engineRoar = filter(ctx, 'lowpass', soundTuning.engines.farHz, 0.5)
  const engineRough = gain(ctx, 1)
  loopNoise(ctx, wander, 3).connect(gain(ctx, 0.22)).connect(engineRough.gain)
  loopNoise(ctx, noise).connect(engineRoar)
  loopNoise(ctx, noise, 0.58).connect(engineRoar)
  engineRoar.connect(engineRough)
  loopNoise(ctx, noise, 0.4).connect(filter(ctx, 'lowpass', 75)).connect(gain(ctx, 1.6)).connect(engineRough)
  engineRough.connect(engineGain).connect(gale)

  // Rover drive: a soft low rumble of wheels rolling, with sand grains crunching under them.
  // Two crunch loops at different speeds, so the grains never fall into an audible pattern.
  const rv = soundTuning.rover
  const drive = gain(ctx)
  loopNoise(ctx, noise).connect(filter(ctx, 'lowpass', 180)).connect(gain(ctx, rv.driveRumble * 2.2)).connect(drive)
  const crunch = gain(ctx, 1 - rv.driveRumble)
  crunch.connect(filter(ctx, 'highpass', 450)).connect(filter(ctx, 'lowpass', 2200)).connect(drive)
  loopNoise(ctx, sand, 1).connect(crunch)
  loopNoise(ctx, sand, 0.77).connect(gain(ctx, 0.7)).connect(crunch)
  drive.connect(world)

  // Arm servos: a soft geared motor tone with a little gear-tooth grit above it.
  // Pitch and level follow joint speed, so it is only heard while the arm really moves.
  const armGain = gain(ctx)
  const motor = osc(ctx, 'sawtooth', rv.armLowHz)
  motor.connect(filter(ctx, 'lowpass', 700)).connect(gain(ctx, 0.6)).connect(armGain)
  loopNoise(ctx, wander).connect(gain(ctx, 20)).connect(motor.detune)
  const grit = filter(ctx, 'bandpass', rv.armLowHz * 3, 4)
  loopNoise(ctx, noise).connect(grit).connect(gain(ctx, 0.5)).connect(armGain)
  armGain.connect(world)

  // The winch: a small geared motor like the arm's, with the tick of the drum's ratchet in it.
  const winchGain = gain(ctx)
  const winchRatchet = gain(ctx, 0.7)
  const winchMotor = osc(ctx, 'triangle', soundTuning.winch.lowHz)
  winchMotor.connect(filter(ctx, 'lowpass', 900)).connect(gain(ctx, 0.7)).connect(winchRatchet)
  const winchGrit = filter(ctx, 'bandpass', soundTuning.winch.lowHz * 5, 3)
  loopNoise(ctx, noise).connect(winchGrit).connect(gain(ctx, 0.6)).connect(winchRatchet)
  osc(ctx, 'square', 17).connect(gain(ctx, 0.25)).connect(winchRatchet.gain)
  winchRatchet.connect(winchGain).connect(world)

  // Welding while an upgrade is fitted: arc crackle with a faint electric buzz under it.
  const weld = gain(ctx)
  loopNoise(ctx, arc).connect(filter(ctx, 'bandpass', 1700, 0.8)).connect(weld)
  osc(ctx, 'sawtooth', 100).connect(filter(ctx, 'bandpass', 400, 3)).connect(gain(ctx, 0.12)).connect(weld)
  weld.connect(world)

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
  // Kept faint: a steady low tone under the head's frequent small turns droned.
  mastTone.connect(gain(ctx, 0.08)).connect(mastTexture)
  mastTexture.connect(mastGain).connect(world)

  // The tone on the radio: a pure note and its octave, and static through a narrow band.
  const signal = { note: gain(ctx), static: gain(ctx), pan: ctx.createStereoPanner() }
  osc(ctx, 'sine', soundTuning.tone.hz).connect(signal.note)
  osc(ctx, 'sine', soundTuning.tone.hz * 2).connect(gain(ctx, soundTuning.tone.overtone)).connect(signal.note)
  loopNoise(ctx, noise).connect(filter(ctx, 'bandpass', soundTuning.tone.staticHz, 1.4)).connect(signal.static)
  signal.note.connect(signal.pan)
  signal.static.connect(signal.pan)
  signal.pan.connect(ui)

  return {
    ctx,
    master,
    world,
    ui,
    noise,
    wander,
    gale,
    // Straight to the master: the music is not in Mars' air.
    music: createSongs(ctx, master, useSoundSettings.getState().music),
    rotor: { hum1, hum2, hum, lfo, chop, whineOsc, whine },
    wind: { filter: windLow, gain: windGain },
    devil: { roar: devilRoar, swing: devilSwing, gain: devilGain, pan: devilPan },
    engines: { filter: engineRoar, gain: engineGain },
    drive,
    arm: { gain: armGain, motor, grit },
    winch: { gain: winchGain, motor: winchMotor, grit: winchGrit },
    puff,
    weld,
    mast: { gain: mastGain, gears: mastGears, tone: mastTone },
    signal,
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
  if (!voices) {
    const built = build()
    voices = built
    built?.music.setScene(musicScene)
  }
  if (voices && voices.ctx.state === 'suspended' && document.visibilityState === 'visible') void voices.ctx.resume()
  voices?.music.wake()
}

function set(param: AudioParam, value: number, ctx: AudioContext, seconds = glide) {
  param.setTargetAtTime(Number.isFinite(value) ? value : 0, ctx.currentTime, seconds)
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
  set(v.devil.gain.gain, mix.devil.level, ctx, 0.15)
  set(v.devil.roar.frequency, mix.devil.hz, ctx, 0.15)
  set(v.devil.swing.gain, mix.devil.hz * soundTuning.devil.brighten, ctx, 0.15)
  set(v.devil.pan.pan, mix.devil.pan, ctx, 0.12)
  // Eased in and out over driveEase, so starting and stopping is a roll, not a whoosh.
  set(v.drive.gain, mix.drive, ctx, soundTuning.rover.driveEase / 3)
  set(v.arm.gain.gain, mix.arm.level, ctx)
  set(v.arm.motor.frequency, mix.arm.hz, ctx)
  set(v.arm.grit.frequency, mix.arm.hz * 3, ctx)
  set(v.winch.gain.gain, mix.winch.level, ctx)
  set(v.winch.motor.frequency, mix.winch.hz, ctx)
  set(v.winch.grit.frequency, mix.winch.hz * 5, ctx)
  set(v.puff.gain, mix.puff, ctx)
  set(v.weld.gain, mix.weld, ctx, 0.02)
  set(v.mast.gain.gain, mix.mast.level, ctx)
  set(v.mast.gears.frequency, mix.mast.hz, ctx)
  set(v.mast.tone.frequency, mix.mast.hz / 5, ctx)
  set(v.signal.note.gain, mix.tone.note, ctx)
  set(v.signal.static.gain, mix.tone.static, ctx)
  set(v.signal.pan.pan, mix.tone.pan, ctx, 0.12)
}

/** The skycrane's engines this frame, in the opening scene: thrust 0..1, and metres to the camera. */
export function setEngines(thrust: number, distance: number) {
  const v = ready()
  if (!v) return
  const s = soundTuning.engines
  const near = distanceGain(distance, s.refDistance)
  set(v.engines.gain.gain, s.gain * thrust * near, v.ctx, 0.12)
  set(v.engines.filter.frequency, s.farHz + (s.nearHz - s.farHz) * near, v.ctx, 0.12)
}

/** Where the music is. Cheap to call every frame. */
export function setMusicScene(scene: SongScene) {
  musicScene = scene
  voices?.music.setScene(scene)
}

/** Fade the world out, for when the flight scene is not running. */
export function silenceWorld() {
  const v = ready()
  if (!v) return
  for (const param of [v.rotor.hum.gain, v.rotor.chop.gain, v.rotor.whine.gain, v.wind.gain.gain, v.devil.gain.gain, v.drive.gain, v.arm.gain.gain, v.winch.gain.gain, v.puff.gain, v.weld.gain, v.mast.gain.gain, v.signal.note.gain, v.signal.static.gain]) {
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

/**
 * One great gust: a wall of wind that slams in, buffets, and dies away over `seconds`. Its
 * pitch barely moves. A band of noise that slides down in pitch sounds like a ray gun, not wind.
 */
function blast(v: Voices, bus: AudioNode, seconds: number, level: number) {
  const { ctx } = v
  const start = ctx.currentTime
  const end = start + seconds
  const env = gain(ctx)
  env.gain.setValueAtTime(0, start)
  env.gain.linearRampToValueAtTime(level, start + 0.14)
  env.gain.setValueAtTime(level, start + seconds * 0.2)
  env.gain.setTargetAtTime(0, start + seconds * 0.2, seconds * 0.2)
  env.gain.linearRampToValueAtTime(0, end)
  const buffet = gain(ctx, 1)
  buffet.connect(env).connect(bus)
  // Opens as it hits, and is muffled again as it goes.
  const roar = filter(ctx, 'lowpass', 500, 0.4)
  roar.frequency.setValueAtTime(500, start)
  roar.frequency.linearRampToValueAtTime(1500, start + 0.2)
  roar.frequency.setTargetAtTime(450, start + seconds * 0.25, seconds * 0.25)
  const low = filter(ctx, 'highpass', 40)
  low.connect(roar).connect(buffet)
  const flutter = loopNoise(ctx, v.wander, 2)
  flutter.connect(gain(ctx, 0.45)).connect(buffet.gain)
  const sources = [loopNoise(ctx, v.noise), loopNoise(ctx, v.noise, 0.63), flutter]
  sources[0].connect(low)
  sources[1].connect(low)
  for (const source of sources) source.stop(end + 0.05)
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
  const ambient = name === 'uiClick' || name === 'uiTick' || name === 'roverTick' || name === 'radarPing'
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
    case 'waypoint':
      // A pin dropped on the map: a short tap, then a clear rising fifth.
      burst(v, ui, { seconds: 0.02, level: s.waypoint * 0.6, type: 'bandpass', hz: 1800, q: 2 })
      tone(v, ui, { hz: 988, seconds: 0.1, level: s.waypoint, type: 'triangle' })
      tone(v, ui, { hz: 1480, seconds: 0.2, level: s.waypoint * 0.9, type: 'triangle', delay: 0.07 })
      return
    case 'waypointOff':
      // The same two notes falling, softer.
      tone(v, ui, { hz: 1480, seconds: 0.07, level: s.waypointOff, type: 'triangle' })
      tone(v, ui, { hz: 988, to: 880, seconds: 0.14, level: s.waypointOff, type: 'triangle', delay: 0.06 })
      return
    case 'radarPing':
      // A sounding coming back: one soft low note and its fainter echo.
      tone(v, ui, { hz: 620, to: 560, seconds: 0.09, level: s.radarPing, attack: 0.008 })
      tone(v, ui, { hz: 620, to: 540, seconds: 0.16, level: s.radarPing * 0.35, attack: 0.02, delay: 0.13 })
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
    case 'recordStart':
      // The shutter's click, softer, and a tone going up: the camera is running.
      burst(v, ui, { seconds: 0.03, level: s.record, type: 'highpass', hz: 2500 })
      tone(v, ui, { hz: 880, seconds: 0.06, level: s.record * 0.4, delay: 0.05 })
      tone(v, ui, { hz: 1320, seconds: 0.07, level: s.record * 0.4, delay: 0.12 })
      return
    case 'recordStop':
      burst(v, ui, { seconds: 0.03, level: s.record, type: 'highpass', hz: 2500 })
      tone(v, ui, { hz: 1320, seconds: 0.06, level: s.record * 0.35, delay: 0.05 })
      tone(v, ui, { hz: 880, seconds: 0.07, level: s.record * 0.35, delay: 0.12 })
      return
    case 'delivered':
      // Data in at the rover, Insight awarded: a rising three-note chime.
      ;[659, 880, 1319].forEach((hz, i) =>
        tone(v, ui, { hz, seconds: 0.32 - i * 0.04, level: s.delivered, type: 'triangle', delay: i * 0.09 }),
      )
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
    case 'storm':
      // A storm about to hit: a two-tone klaxon, twice.
      for (let i = 0; i < 4; i++) tone(v, ui, { hz: i % 2 === 0 ? 587 : 440, seconds: 0.26, level: s.storm, type: 'square', delay: i * 0.28, attack: 0.02 })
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
    case 'impact':
      // A meteorite hitting the ground a way off: a dull thump through thin air, then the rumble dying away.
      tone(v, world, { hz: 62, to: 24, seconds: 0.9, level: s.impact * strength })
      burst(v, world, { seconds: 0.5, level: s.impact * 0.7 * strength, type: 'lowpass', hz: 320, to: 70, attack: 0.01 })
      burst(v, world, { seconds: 3.2, level: s.impact * 0.35 * strength, type: 'lowpass', hz: 130, to: 45, attack: 0.25, delay: 0.15 })
      return
    case 'boost':
      // The Boost motors taking hold: a rising whine over a push of air.
      tone(v, world, { hz: 210, to: 620, seconds: 0.55, level: s.boost, type: 'sawtooth', attack: 0.05 })
      burst(v, world, { seconds: 0.7, level: s.boost * 0.9, type: 'bandpass', hz: 500, to: 1800, q: 0.9, attack: 0.08 })
      return
    case 'short':
      // A dead short: spits of arc close together, over a buzz that chokes.
      for (let i = 0; i < 9; i++) burst(v, world, { seconds: 0.03 + Math.random() * 0.06, level: s.short * (0.5 + Math.random() * 0.5), type: 'bandpass', hz: 2200 + Math.random() * 3800, q: 1.5, delay: i * 0.07 + Math.random() * 0.09 })
      tone(v, world, { hz: 118, to: 46, seconds: 0.75, level: s.short * 0.5, type: 'sawtooth' })
      return
    case 'thrown':
      // Flung out of the dust devil: the wind that takes her.
      blast(v, v.gale, 3.4, s.thrown)
      return
    case 'touchdown':
      // Six wheels taking a tonne: a heavy thud, then the suspension and the bridles rattling.
      tone(v, world, { hz: 74, to: 30, seconds: 0.5, level: s.touchdown })
      burst(v, world, { seconds: 0.45, level: s.touchdown * 0.6, type: 'lowpass', hz: 520, to: 120 })
      for (let i = 0; i < 4; i++) burst(v, world, { seconds: 0.07, level: s.touchdown * (0.2 - i * 0.04), type: 'bandpass', hz: 900 + Math.random() * 900, q: 5, delay: 0.09 + i * 0.1 })
      return
    case 'bridleCut':
      // The blades going through the bridles: sharp cracks almost together, and the ring of the deck.
      for (const delay of [0, 0.035, 0.08]) burst(v, world, { seconds: 0.09, level: s.bridleCut, type: 'bandpass', hz: 1900, to: 700, q: 1.2, delay })
      tone(v, world, { hz: 410, to: 380, seconds: 0.4, level: s.bridleCut * 0.3, type: 'triangle', delay: 0.02 })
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
    // N mutes (M is the map).
    if (event.code !== 'KeyN' || event.repeat) return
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
    if (!voices) return
    voices.master.gain.setTargetAtTime(masterLevel(), voices.ctx.currentTime, 0.03)
    voices.music.setVolume(useSoundSettings.getState().music)
  })
  // Its own timer, not the frame loop: a slow scene must not hold up the songs.
  const musicTimer = window.setInterval(() => ready()?.music.pump(), 100)
  // The click on Begin came before this was here to see it.
  if (navigator.userActivation?.hasBeenActive) unlock()
  window.addEventListener('pointerdown', onGesture, true)
  window.addEventListener('keydown', onGesture, true)
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onClick, true)
  document.addEventListener('input', onInput, true)
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    unsubscribe()
    window.clearInterval(musicTimer)
    window.removeEventListener('pointerdown', onGesture, true)
    window.removeEventListener('keydown', onGesture, true)
    window.removeEventListener('keydown', onKey)
    document.removeEventListener('click', onClick, true)
    document.removeEventListener('input', onInput, true)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
