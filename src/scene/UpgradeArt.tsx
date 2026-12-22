import { useId, type ReactNode } from 'react'
import type { UpgradePart } from '../game/upgrades.ts'

/**
 * A small line drawing for each upgrade part, for the workshop cards. Drawn on a
 * 64 × 64 grid: light strokes for the hardware, the accent for what is new.
 */
export function UpgradeArt({ id, part }: { id: string; part: UpgradePart }) {
  const background = useId()
  return (
    <svg className="upgrade-art" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id={background} cx="50%" cy="35%" r="75%">
          <stop offset="0" stopColor="#3a2a22" />
          <stop offset="1" stopColor="#15100d" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="64" height="64" rx="10" fill={`url(#${background})`} />
      <g fill="none" stroke="var(--art-line)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {variants[id] ?? drawings[part]}
      </g>
    </svg>
  )
}

const accent = 'var(--art-accent)'
const dim = 'var(--art-dim)'

const drawings: Record<UpgradePart, ReactNode> = {
  battery: (
    <>
      <rect x="14" y="20" width="32" height="26" rx="3" />
      <rect x="46" y="28" width="4" height="10" rx="1" />
      <path d="M22 20v-3M38 20v-3" />
      <path d="M32 24l-6 10h7l-3 9 9-12h-7l3-7z" fill={accent} stroke={accent} strokeWidth="1.2" />
    </>
  ),
  antenna: (
    <>
      <path d="M32 52V22" />
      <circle cx="32" cy="19" r="3" fill={accent} stroke={accent} />
      <path d="M22 54h20" />
      <path d="M24 13a12 12 0 0 0 0 12M40 13a12 12 0 0 1 0 12" stroke={accent} />
      <path d="M18 9a19 19 0 0 0 0 20M46 9a19 19 0 0 1 0 20" stroke={dim} />
    </>
  ),
  legs: (
    <>
      <path d="M26 10l6 14" />
      <path d="M32 24l2 4-4 2 4 2-4 2 4 2-4 2 4 2" stroke={accent} />
      <path d="M34 40l4 10" />
      <ellipse cx="38" cy="52" rx="10" ry="3" fill={accent} stroke={accent} />
      <path d="M14 58h36" stroke={dim} />
    </>
  ),
  solar: (
    <>
      <circle cx="47" cy="15" r="5" fill={accent} stroke={accent} />
      <path d="M47 5v2M47 23v2M37 15h2M55 15h2M40 8l1.5 1.5M52.5 20.5L54 22M54 8l-1.5 1.5" stroke={accent} />
      <path d="M8 46l10-18h34l-10 18z" />
      <path d="M19.5 46l6.5-18M31 46l6.5-18M13 37h34" />
      <path d="M30 46v8M22 56h16" />
    </>
  ),
  chargeLink: (
    <>
      <rect x="8" y="26" width="18" height="14" rx="2" />
      <path d="M26 33h16" stroke={accent} strokeWidth="3" />
      <rect x="42" y="24" width="14" height="18" rx="2" stroke={accent} />
      <path d="M46 30h6M46 36h6" stroke={accent} />
    </>
  ),
  rotors: (
    <>
      <circle cx="32" cy="32" r="3" fill={accent} stroke={accent} />
      <path d="M32 32C24 28 12 28 6 30c6 3 18 4 26 2zM32 32c8 4 20 4 26 2-6-3-18-4-26-2z" />
      <path d="M10 42c6 2 12 2 16 0M38 42c6 2 12 2 16 0M18 50c5 1.5 9 1.5 13 0" stroke={accent} />
    </>
  ),
  coating: (
    <>
      <path d="M10 42l8-16h28l8 16z" />
      <path d="M21 42l5-16M37 42l-5-16M14 34h36" stroke={dim} />
      <path d="M14 40l8-16h28" stroke={accent} strokeWidth="2.5" />
      <circle cx="50" cy="48" r="1.6" fill={dim} stroke="none" />
      <circle cx="55" cy="53" r="1.3" fill={dim} stroke="none" />
      <circle cx="46" cy="55" r="1.2" fill={dim} stroke="none" />
      <path d="M44 14l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill={accent} stroke={accent} strokeWidth="1" />
    </>
  ),
  longBlades: (
    <>
      <circle cx="32" cy="32" r="3" fill={accent} stroke={accent} />
      <path d="M32 32c-6-2-12-2-16-1 4 2 10 3 16 1zM32 32c6 2 12 2 16 1-4-2-10-3-16-1z" stroke={dim} />
      <path d="M32 32C22 28 10 28 4 30c6 3 18 4 28 2zM32 32c10 4 22 4 28 2-6-3-18-4-28-2z" />
      <path d="M8 44h12M44 44h12M8 44l3-3M8 44l3 3M56 44l-3-3M56 44l-3 3" stroke={accent} />
    </>
  ),
  gyro: (
    <>
      <ellipse cx="32" cy="30" rx="13" ry="5" />
      <path d="M19 30v5c0 3 6 5 13 5s13-2 13-5v-5" />
      <path d="M32 30v-12" />
      <path d="M14 22a20 9 0 0 1 36 0" stroke={accent} />
      <path d="M50 22l-1-5M50 22l-5 0" stroke={accent} />
      <path d="M6 50h16M10 56h20M40 52h18" stroke={dim} />
    </>
  ),
  camera: (
    <>
      <rect x="12" y="22" width="22" height="20" rx="3" />
      <path d="M34 26h8l8-4v20l-8-4h-8" />
      <circle cx="23" cy="32" r="5" fill={accent} stroke={accent} />
      <path d="M54 26v12" stroke={accent} />
    </>
  ),
  spectrometer: (
    <>
      <rect x="14" y="16" width="26" height="18" rx="2" />
      <circle cx="27" cy="34" r="3" fill={accent} stroke={accent} />
      <path d="M27 38l-8 16M27 38l0 16M27 38l8 16" stroke={dim} />
      <path d="M44 46h3M48 46h3M52 46h3" stroke={accent} strokeWidth="3" />
      <path d="M44 52h12" stroke={dim} />
    </>
  ),
  scoop: (
    <>
      <path d="M10 14h44" />
      <rect x="24" y="14" width="16" height="12" rx="2" />
      <path d="M32 26v14" />
      <path d="M24 40h16l-3 8h-10z" stroke={accent} />
      <path d="M32 26v16l-3 4 3 4 3-4-3-4" stroke={accent} />
      <path d="M8 54h48" stroke={dim} />
    </>
  ),
  radar: (
    <>
      <path d="M14 14h36" />
      <rect x="18" y="16" width="28" height="4" rx="1" fill={accent} stroke={accent} />
      <path d="M22 30a14 6 0 0 0 20 0M18 38a20 8 0 0 0 28 0" stroke={accent} />
      <path d="M8 46h48" stroke={dim} />
      <path d="M14 54h12M32 52h18" stroke={dim} />
    </>
  ),
  flashlight: (
    <>
      <path d="M10 14h44" />
      <path d="M26 14v6h12v-6" />
      <path d="M28 20h8" stroke={accent} strokeWidth="3" />
      <path d="M28 22l-12 30M36 22l12 30" stroke={accent} />
      <path d="M8 54h48" stroke={dim} />
    </>
  ),
  heater: (
    <>
      <rect x="14" y="20" width="32" height="26" rx="3" />
      <rect x="46" y="28" width="4" height="10" rx="1" />
      <path d="M14 27h32M14 33h32M14 39h32" stroke={accent} />
      <path d="M22 16c-2-3 2-5 0-8M32 16c-2-3 2-5 0-8M42 16c-2-3 2-5 0-8" stroke={accent} />
      <path d="M10 54l4-4M54 54l-4-4" stroke={dim} />
    </>
  ),
  rack: (
    <>
      <path d="M10 46h44M14 46v8M50 46v8" />
      <path d="M18 22v20M26 22v20M34 22v20" />
      <path d="M42 22v20M50 22v20" stroke={accent} />
      <path d="M14 30h40" stroke={dim} />
    </>
  ),
  filter: (
    <>
      <circle cx="26" cy="30" r="14" />
      <circle cx="26" cy="21" r="4" fill={accent} stroke={accent} />
      <circle cx="34" cy="34" r="4" />
      <circle cx="18" cy="34" r="4" stroke={dim} />
      <path d="M44 50a6 4 0 1 0 0.1 0M52 44l4-4M40 44l-3-4" stroke={accent} />
      <path d="M8 56h48" stroke={dim} />
    </>
  ),
  scanner: (
    <>
      <rect x="24" y="10" width="16" height="10" rx="2" />
      <path d="M32 20v6" />
      <circle cx="32" cy="28" r="2.5" fill={accent} stroke={accent} />
      <path d="M22 38a14 6 0 0 0 20 0" stroke={accent} />
      <path d="M14 46a24 9 0 0 0 36 0" stroke={accent} />
      <path d="M8 54a34 11 0 0 0 48 0" stroke={dim} />
      <circle cx="47" cy="52" r="2.5" stroke={accent} />
    </>
  ),
  motorTune: (
    <>
      <ellipse cx="24" cy="22" rx="12" ry="5" />
      <path d="M12 22v16a12 5 0 0 0 24 0V22M24 22V12" />
      <path d="M40 46h16M40 52h10M40 40h13" stroke={dim} />
      <path d="M40 30l5 5 11-12" stroke={accent} strokeWidth="2.5" />
    </>
  ),
  wiper: (
    <>
      <path d="M8 46l10-18h34l-10 18z" />
      <path d="M19.5 46l6.5-18M31 46l6.5-18" stroke={dim} />
      <path d="M44 22l-14 26" stroke={accent} strokeWidth="3" />
      <path d="M46 20l4-6" stroke={accent} />
      <path d="M33 30l-3 2M30 36l-3 2M27 42l-3 2" stroke={accent} />
    </>
  ),
  amplifier: (
    <>
      <rect x="10" y="22" width="26" height="20" rx="3" />
      <path d="M16 32h4l2-5 3 10 2-5h4" stroke={accent} />
      <path d="M36 32h6" />
      <path d="M46 24a10 10 0 0 1 0 16M51 20a16 16 0 0 1 0 24" stroke={accent} />
    </>
  ),
  lens: (
    <>
      <rect x="8" y="24" width="18" height="16" rx="3" />
      <path d="M26 28h10v8H26" />
      <path d="M36 24h8v16h-8z" stroke={accent} />
      <path d="M44 26c6 2 6 10 0 12" stroke={accent} />
      <circle cx="17" cy="32" r="4" stroke={dim} />
    </>
  ),
  bladePitch: (
    <>
      <path d="M32 54V34" />
      <circle cx="32" cy="32" r="3" fill={accent} stroke={accent} />
      <path d="M8 32h18M38 32h18" stroke={dim} />
      <path d="M8 38l18-8M38 34l18-8" strokeWidth="3" />
      <path d="M12 24v-8M12 16l-3 4M12 16l3 4M52 18v-8M52 10l-3 4M52 10l3 4" stroke={accent} />
    </>
  ),
  sampleBox: (
    <>
      <path d="M14 26h36v24H14z" />
      <path d="M12 20h40v6H12z" />
      <path d="M28 20v-4h8v4" />
      <path d="M32 26v24" stroke={dim} />
      <circle cx="23" cy="42" r="4" stroke={dim} />
      <circle cx="41" cy="42" r="4" fill={accent} stroke={accent} />
      <path d="M41 30v6M38 33h6" stroke={accent} />
    </>
  ),
  fairing: (
    <>
      <path d="M12 44c0-18 16-24 40-24v24z" />
      <path d="M20 40c2-8 10-12 22-12" stroke={accent} />
      <path d="M4 26c8-10 24-14 44-14M4 34c2-4 4-6 6-8M4 52h54" stroke={dim} />
      <path d="M50 12l5 0M55 12l-4-3M55 12l-4 3" stroke={accent} />
    </>
  ),
  windFin: (
    <>
      <rect x="8" y="28" width="22" height="18" rx="3" />
      <path d="M30 37h8" />
      <path d="M38 44V20l14 8v16z" fill={accent} stroke={accent} />
      <path d="M8 14h20a4 4 0 1 0-4-4M8 20h28M10 54h34" stroke={dim} />
    </>
  ),
}

/** Parts sharing an attachment point still have distinct workshop silhouettes. */
const variants: Record<string, ReactNode> = {
  'battery-dense': (
    <>
      <rect x="10" y="18" width="40" height="28" rx="4" />
      <path d="M50 27h4v10h-4" />
      <path d="M17 24v16M23 24v16M29 24v16M35 24v16M41 24v16" stroke={accent} strokeWidth="3" />
    </>
  ),
  'battery-deep': (
    <>
      <path d="M10 18h14v30H10zM40 18h14v30H40zM14 18v-4h6v4M44 18v-4h6v4" />
      <path d="M35 21l-9 13h6l-3 10 10-14h-7z" fill={accent} stroke={accent} />
    </>
  ),
  'antenna-power': (
    <>
      <rect x="11" y="32" width="42" height="16" rx="3" />
      <path d="M20 32V13M27 39h18M27 43h18" />
      <path d="M26 14q6 4 0 8M32 10q12 8 0 16M39 6q18 12 0 24" stroke={accent} />
      <circle cx="18" cy="40" r="2" fill={accent} stroke={accent} />
    </>
  ),
  'legs-thick': (
    <>
      <path d="M24 10l16 42M32 53h16" />
      <path d="M24 21l6-2 9 22-6 2z" fill={accent} stroke={accent} />
      <path d="M14 58h36" stroke={dim} />
    </>
  ),
  'solar-grade': (
    <>
      <rect x="13" y="14" width="38" height="36" rx="3" />
      <path d="M25 14v36M39 14v36M13 26h38M13 38h38" stroke={dim} />
      <path d="M30 21l-7 13h8l-3 9 12-15h-8l3-7z" fill={accent} stroke={accent} />
    </>
  ),
  'solar-trim': (
    <>
      <path d="M16 20h32v26H16z" />
      <path d="M27 20v26M37 20v26M16 33h32" stroke={dim} />
      <path d="M8 20h5v26H8zM51 20h5v26h-5z" fill={accent} stroke={accent} />
      <path d="M32 46v8M24 56h16" />
    </>
  ),
  'solar-tandem': (
    <>
      <path d="M6 28l10-12h42l-10 12z" />
      <path d="M22 28l8-12M36 28l8-12" stroke={dim} />
      <path d="M6 38h42l10-12M6 48h42l10-12" stroke={accent} strokeWidth="2.5" />
      <path d="M6 28v20M48 28v20" stroke={dim} />
    </>
  ),
  'battery-solid': (
    <>
      <path d="M32 8l20 11v24L32 54 12 43V19z" />
      <path d="M12 19l20 11 20-11M32 30v24" stroke={dim} />
      <path d="M24 18l8 4 8-4-8-4z" fill={accent} stroke={accent} />
      <path d="M18 32v8M24 35v8M40 43v-8M46 40v-8" stroke={accent} strokeWidth="2.5" />
    </>
  ),
  'charge-plug': (
    <>
      <circle cx="32" cy="30" r="18" stroke={accent} />
      <circle cx="32" cy="30" r="11" />
      <circle cx="32" cy="30" r="4" fill={accent} stroke={accent} />
      <path d="M32 48v8M22 58h20" stroke={dim} />
      <path d="M17 30h4M43 30h4M32 15v4M32 41v4" stroke={accent} />
    </>
  ),
  'sample-box-2': (
    <>
      <path d="M8 28h22v22H8zM34 28h22v22H34z" />
      <path d="M6 22h26v6H6zM32 22h26v6H32z" />
      <circle cx="19" cy="40" r="4" fill={accent} stroke={accent} />
      <circle cx="45" cy="40" r="4" fill={accent} stroke={accent} />
      <path d="M29 12h6M32 9v6" stroke={accent} />
    </>
  ),
  'fairing-2': (
    <>
      <path d="M14 10h36v10H14z" />
      <path d="M18 20l-6 34M46 20l6 34" />
      <path d="M22 20l-7 24-3-1 3-23zM42 20l7 24 3-1-3-23z" fill={accent} stroke={accent} />
      <path d="M26 30h12M24 38h16M6 56h52" stroke={dim} />
    </>
  ),
  'rack-2': (
    <>
      <path d="M10 30h44M10 54h44M12 10v48M52 10v48" />
      <path d="M20 12v14M28 12v14M36 12v14M44 12v14" stroke={dim} />
      <path d="M20 36v14M28 36v14M36 36v14M44 36v14" stroke={accent} strokeWidth="2.5" />
    </>
  ),
  'rotors-carbon': (
    <>
      <circle cx="32" cy="32" r="3" fill={accent} stroke={accent} />
      <path d="M32 32C22 26 10 26 4 29c6 4 18 6 28 3zM32 32c10 6 22 6 28 3-6-4-18-6-28-3z" />
      <path d="M10 28l4 4M16 27l5 5M43 32l5 5M50 32l4 4" stroke={accent} />
      <path d="M14 46h36M20 52h24" stroke={dim} />
    </>
  ),
  'charge-converter': (
    <>
      <rect x="14" y="18" width="36" height="28" rx="4" />
      <path d="M8 27h6M8 37h6M50 27h6M50 37h6" />
      <path d="M20 31q3-9 6 0t6 0M36 29h8M36 35h8" stroke={accent} />
    </>
  ),
  'rotors-motors': (
    <>
      <ellipse cx="32" cy="21" rx="16" ry="6" />
      <path d="M16 21v20a16 6 0 0 0 32 0V21M32 21V9M27 9h10" />
      <path d="M22 30v11M29 32v11M36 32v11M43 30v11" stroke={accent} strokeWidth="3" />
    </>
  ),
  'scanner-2': (
    <>
      <rect x="22" y="8" width="20" height="10" rx="2" />
      <path d="M32 18v6" />
      <circle cx="32" cy="27" r="3.5" fill={accent} stroke={accent} />
      <path d="M18 36a20 7 0 0 0 28 0M10 44a30 10 0 0 0 44 0" stroke={accent} />
      <path d="M4 52a40 12 0 0 0 56 0" stroke={accent} />
    </>
  ),
  'scanner-3': (
    <>
      <path d="M26 8h12l3 10H23z" />
      <path d="M32 18v5" />
      <path d="M32 23l4 5-4 5-4-5z" fill={accent} stroke={accent} />
      <path d="M16 38a22 7 0 0 0 32 0M8 46a32 10 0 0 0 48 0M2 54a42 12 0 0 0 60 0" stroke={accent} />
    </>
  ),
  'sampler-1': (
    <>
      <rect x="23" y="10" width="18" height="16" rx="2" />
      <path d="M27 26v20l5 6 5-6V26" />
      <path d="M27 36l10-6M27 42l10-6M29 47l8-5" stroke={accent} />
      <path d="M12 55h40" stroke={dim} />
    </>
  ),
}
