/** Recording clips with the onboard camera (docs/missions.md, "Clips"). */
export const videoTuning = {
  /** The longest take, real seconds. The recording then stops on its own. */
  maxSeconds: 30,
  /** The subject may slip out of the picture for this long, seconds, and the count goes on. */
  slipSeconds: 0.5,
  /** The kept clip: its longer side in pixels (640×360 on a wide screen), pictures a second, and bits a second. */
  width: 640,
  fps: 15,
  bitsPerSecond: 1_500_000,
  /** A clip bigger than this, bytes, keeps only its still. 30 s at the rate above is under 6 MB. */
  maxBytes: 16_000_000,
  /** What a clip is recorded as, best first: the browser takes the first it can. Safari has only MP4. */
  types: ['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'],
} as const
