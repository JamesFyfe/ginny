import type { RadioConfig } from '../config/radio.ts'

/** Bytes queued for the rover; mission code sets when a photo exists. */
export type Transfer = {
  bytesTotal: number
  bytesSent: number
}

export function linkBytesPerSecond(distanceMetres: number, config: RadioConfig): number {
  if (
    !Number.isFinite(distanceMetres) ||
    distanceMetres < 0 ||
    distanceMetres > config.maxRangeMetres
  ) {
    return 0
  }
  const ratio = distanceMetres / config.falloffMetres
  return config.nearBytesPerSecond / (1 + ratio ** 2)
}

/** Link-rate shares, best first, that light each signal bar. */
const signalSteps = [0.5, 0.15, 0.04, 0] as const

export const signalMaxBars = signalSteps.length

/**
 * Signal bars, 0 to signalMaxBars, from the link rate as a share of its best,
 * so they track what a transfer actually gets. 0 is out of range.
 */
export function signalBars(distanceMetres: number, config: RadioConfig): number {
  const share = linkBytesPerSecond(distanceMetres, config) / config.nearBytesPerSecond
  if (share <= 0) return 0
  return signalSteps.length - signalSteps.findIndex((step) => share > step)
}

export function stepTransfer(
  transfer: Transfer,
  dtSeconds: number,
  distanceMetres: number,
  config: RadioConfig,
): Transfer {
  const rate = linkBytesPerSecond(distanceMetres, config)
  let bytesSent = transfer.bytesSent
  if (dtSeconds > 0 && rate > 0) {
    bytesSent = Math.min(transfer.bytesTotal, bytesSent + rate * dtSeconds)
  } else {
    bytesSent = Math.min(bytesSent, transfer.bytesTotal)
  }
  return {
    bytesTotal: transfer.bytesTotal,
    bytesSent,
  }
}

export function transferRemainingSeconds(
  transfer: Transfer,
  distanceMetres: number,
  config: RadioConfig,
): number | null {
  const remaining = transfer.bytesTotal - transfer.bytesSent
  if (remaining <= 0) {
    return 0
  }
  const rate = linkBytesPerSecond(distanceMetres, config)
  if (rate <= 0) {
    return null
  }
  return remaining / rate
}

export function transferDone(transfer: Transfer): boolean {
  return transfer.bytesTotal > 0 && transfer.bytesSent >= transfer.bytesTotal
}

export function beginTransfer(bytesTotal: number): Transfer {
  return { bytesTotal, bytesSent: 0 }
}