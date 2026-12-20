import type { ReactNode } from 'react'
import type { UpgradePart } from '../game/upgrades.ts'

/**
 * A small line drawing for each upgrade part, for the workshop cards. Drawn on a
 * 64 × 64 grid: light strokes for the hardware, the accent for what is new.
 */
export function UpgradeArt({ part }: { part: UpgradePart }) {
  return (
    <svg className="upgrade-art" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id="upgrade-art-bg" cx="50%" cy="35%" r="75%">
          <stop offset="0" stopColor="#3a2a22" />
          <stop offset="1" stopColor="#15100d" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="64" height="64" rx="10" fill="url(#upgrade-art-bg)" />
      <g fill="none" stroke="var(--art-line)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {drawings[part] ?? drawings.camera}
      </g>
    </svg>
  )
}

const accent = 'var(--art-accent)'
const dim = 'var(--art-dim)'

const drawings: Partial<Record<UpgradePart, ReactNode>> = {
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
  sampler: (
    <>
      <path d="M10 14h44" />
      <rect x="24" y="14" width="16" height="12" rx="2" />
      <path d="M32 26v16l-3 4 3 4 3-4-3-4" stroke={accent} />
      <path d="M8 54h48" stroke={dim} />
      <path d="M26 50c2 2 10 2 12 0" stroke={dim} />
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
}
