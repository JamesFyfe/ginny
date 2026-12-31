/** Helicopter–rover radio link. Rate falls off with squared distance. */
export type RadioConfig = {
  nearBytesPerSecond: number
  falloffMetres: number
  maxRangeMetres: number
}

export const radioTuning = {
  /** Bytes per second at distance 0. */
  nearBytesPerSecond: 40_000,
  /** Metres. Path loss uses (distance / falloff) squared. Far out the rate goes by near × falloff². */
  falloffMetres: 21.24,
  /** Beyond this the link carries nothing. */
  maxRangeMetres: 280,
} as const satisfies RadioConfig