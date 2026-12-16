# Upgrades

Updated Dec 15, 2026. Built upgrades are in `src/content/upgrades.json` (the code is right about their current numbers). Effects are applied in `src/game/upgrades.ts`.

Each upgrade is offered at Percy from the stop listed and stays on offer after. It costs Insight, and from tier 2 also one **material**: a sample Percy has already analysed ([percy.md](percy.md#lab)). Materials always come from required missions and are not used up, so one sample can feed several upgrades. Each upgrade is a GLB on a named attachment point, so buying it changes the model and the stats.

Rule of thumb: Insight from an area's required missions roughly pays for the next area's required upgrades. Optional missions buy the optional ones.

| Upgrade | id | Stop | Cost | Material | Effect | Needed for | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Battery I | `battery-1` | 0 | 30 | | 7 → 9 Wh, +0.08 kg | Float rock | Built |
| Antenna I | `antenna-1` | 0 | 30 | | Range 280 → 450 m, faster link | Secondary chain (optional) | Built |
| Sturdy legs | `legs-1` | 0 | 20 | | Legs take 2.5× the impact | | Built |
| Solar I | `solar-1` | 1 | 35 | | Panel 14 → 20 W peak | | Built |
| Efficient blades (Rotors I) | `rotors-1` | 1 | 45 | | 15% less hover power, 6% more thrust | | Built |
| Dust-shedding coat | `coating-1` | 1 | 25 | | 60% less panel dust | | Built |
| Carbon blade edges | `blades-tough` | 1 | 40 | | Blades survive clipping rocks | Pays off in the foothills | Built |
| Long blades | `rotors-long` | 2 | 70 | | 14% more thrust, 8% less hover power, +0.05 kg | | Built |
| Battery II | `battery-2` | 3 | 60 | Knolls pebbles (iron and manganese oxides for the electrodes) | 9 → 12 Wh | Quarry floor, the canyon | Planned |
| Drill sampler | `sampler-1` | 3 | 60 | Float rock (iron-nickel for the bit) | Rock cores; carry 2 samples | Quarry floor and later samples | Planned |
| Spectrometer | `spectrometer` | 4 | 50 | Quarry floor mud | Mineral readings, a new shot kind | Two benches | Planned |
| Solar II | `solar-2` | 4 | 60 | Knolls pebbles | Panel 20 → 28 W peak | | Planned |
| Camera II | `camera-2` | 5 | 40 | | Zoom: shot radius limits relax | Foresets helps | Planned |
| Rotors II | `rotors-2` | 5 | 60 | Float rock (iron for the motor magnets) | Less hover power, more thrust | The canyon | Planned |
| Gust damper | `gyro-1` | 6 | 50 | | Wind effect halved | The Narrows helps | Built |
| Landing light | `light-1` | 6 | 50 | Spherule glass (the lens) | Lights the ground ahead and below; dark shots | Alcove, night mission, Umbra, the pit | Planned |
| Antenna II | `antenna-2` | 7 | 70 | Plunge pool sediment | Longer range; relay from the volcano ledges | The climb | Planned |
| Battery III | `battery-3` | 8 | 90 | Sinter silica | 12 → 16 Wh | The climb | Planned |
| Ground radar | `radar-1` | 8 | 80 | | Buried ice and layers, a new shot kind | Dim Eye | Planned |
| Battery heater | `heater-1` | 9 | 60 | Dim Eye ice (salts for the insulation) | Halves the night heating drain | The climb helps | Planned |

Planned ids are suggestions; keep them if nothing else claims them.

## Required purchases on the main path

Battery I → Battery II, Drill sampler → Spectrometer → Rotors II → Landing light → Antenna II → Battery III, Ground radar. Everything else is optional and makes flying easier.
