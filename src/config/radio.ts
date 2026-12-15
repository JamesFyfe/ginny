/** Helicopter–rover radio link. Rate falls off with squared distance. */
export type RadioConfig = {
  nearBytesPerSecond: number
  falloffMetres: number
  maxRangeMetres: number
}

export const radioTuning = {
  /** Bytes per second at distance 0. */
  nearBytesPerSecond: 80_000,
  /** Metres. Path loss uses (distance / falloff) squared. */
  falloffMetres: 15,
  /** Beyond this the link carries nothing. */
  maxRangeMetres: 280,
} as const satisfies RadioConfig