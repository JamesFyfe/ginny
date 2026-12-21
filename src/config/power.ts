/** Pack size and panel ratings; weather and dust are runtime inputs, not here. */

import type { BatteryConfig } from '../game/power.ts'

export const powerTuning = {
  capacityWh: 10,
  panelPeakWatts: 14,
  taper: 0.85,
} satisfies BatteryConfig
