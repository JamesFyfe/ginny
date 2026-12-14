import type { CrashReason } from '../game/flight.ts'
import { useFlightHud, type HudState } from './hud.ts'

export function Hud() {
  const hud = useFlightHud()
  const status = statusLine(hud)

  return (
    <>
      <div className="hud">
        <strong>Ginny</strong>
        <span className="meta">
          {hud.backend}
          {hud.gamepad ? ' · Gamepad' : ''}
        </span>
        <p className={hud.crashed ? 'warn' : undefined}>{status}</p>
        <div className="readout">
          <span>Altitude</span>
          <span>{fixed(hud.agl)} m</span>
          <span>Speed</span>
          <span className={hud.slideWarning ? 'warn' : undefined}>{fixed(hud.speed)} m/s</span>
          <span>Vertical</span>
          <span className={hud.sinkWarning ? 'warn' : undefined}>{fixed(hud.verticalSpeed)} m/s</span>
          <span>Tilt</span>
          <span className={hud.tiltWarning ? 'warn' : undefined}>{fixed(hud.tiltDeg, 0)}°</span>
          <span>Rotor</span>
          <span>{percent(hud.rotor)}</span>
          <span>Power</span>
          <span>{Math.round(hud.powerWatts)} W</span>
          <span>From pad</span>
          <span>{fixed(hud.distance, 0)} m</span>
          <span>Heading</span>
          <span>{heading(hud.headingDeg)}</span>
          <span>Camera</span>
          <span>{hud.cameraMode === 'chase' ? 'Chase' : 'Drone'}</span>
          <span>Flight</span>
          <span>{hud.controlMode === 'assisted' ? 'Assisted' : 'Manual'}</span>
        </div>
      </div>
      <div className="controls">
        <p>W/S pitch · A/D roll · Q/E yaw</p>
        <p>R or Space power up · F or Ctrl power down</p>
        <p>H assisted / manual · C camera · mouse orbits · Backspace reset</p>
        <p>Click the scene to capture the mouse</p>
        <p>Gamepad: left stick attitude, right stick yaw, triggers power, A mode, Y camera, B reset</p>
        <p>Helicopter and rover models: NASA/JPL-Caltech</p>
      </div>
      {hud.crashed ? (
        <div className="crash" role="status">
          {crashMessage(hud.crashReason)}
        </div>
      ) : null}
    </>
  )
}

function statusLine(hud: HudState): string {
  if (hud.crashed) return crashMessage(hud.crashReason)
  if (!hud.airborne && hud.rotor < 0.7) return 'Hold R to spool up'
  if (!hud.airborne) return 'Add a little more power to lift'
  if (hud.controlMode === 'assisted') return 'Assisted — release the sticks to hover'
  return 'Manual — pitch and roll stay where you leave them'
}

function crashMessage(reason: CrashReason): string {
  if (reason === 'tilt') return 'Hard landing — too tilted'
  if (reason === 'drop') return 'Hard landing — coming down too fast'
  if (reason === 'slide') return 'Hard landing — still sliding'
  return 'Hard landing'
}

function fixed(value: number, digits = 1): string {
  return value.toFixed(digits)
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`
}

function heading(degrees: number): string {
  return `${Math.round(degrees).toString().padStart(3, '0')}°`
}
