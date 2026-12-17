# Upgrades

Updated Dec 17, 2026. Built upgrades are in `src/content/upgrades.json` (the code is right about their current numbers). Effects are applied in `src/game/upgrades.ts`.

Each upgrade is offered at Percy from the stop listed and stays on offer after. It costs Insight, and from tier 2 also one **material**: a sample Percy has already analysed ([percy.md](percy.md#lab)). Materials always come from required missions and are not used up, so one sample can feed several upgrades. Each upgrade is a GLB on a named attachment point, so buying it changes the model and the stats.

Few upgrades are on offer early: one at the pad, one or two a stop until Quarry. Each takes Percy's arm `campaignTuning.installSeconds` (6 s) of real time at the normal clock; no fast-forward and no skip. Insight from an area's required missions pays for the next area's required upgrades, and the scoop and the drill stay affordable however the earlier stops were spent (`content.test.ts`). Optional missions buy the optional ones.

| Upgrade | id | Stop | Cost | Material | Effect | Needed for | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Sample scoop | `scoop-1` | 0 | 15 | | A telescoping arm stowed inside the body; only a small knob shows. F slides it out to the ground, landed or from a low hover (under 0.6 m), and scoops loose grains, pebbles and soft sediment. It cannot cut rock. Without it there is no sampling at all | Spherule patch | Built |
| Battery I | `battery-1` | 1 | 30 | | 10 → 13 Wh, +0.08 kg. A flat pack under the body, low and centred for balance | | Built |
| Antenna I | `antenna-1` | 2 | 30 | | Range 280 → 450 m, faster link | | Built |
| Sturdy legs | `legs-1` | 2 | 20 | | Legs take 2.5× the impact; touchdowns settle instead of bouncing (`legDamping`) | | Built |
| Efficient blades (Rotors I) | `rotors-1` | 3 | 45 | | 15% less hover power, 6% more thrust | | Built |
| Dust-shedding coat | `coating-1` | 3 | 25 | | 60% less panel dust | | Built |
| Battery II | `battery-2` | 3 | 60 | Knolls pebbles (iron and manganese oxides for the electrodes) | 13 → 17 Wh, +0.06 kg | Quarry floor, the canyon | Built |
| Drill sampler | `sampler-1` | 3 | 40 | | A coring drill on the sample arm that cuts rock and ice; carry 1 → 2 samples | Quarry floor and every rock or ice sample after | Built |
| Solar I | `solar-1` | 4 | 35 | | Panel 14 → 20 W peak | | Built |
| Charge link I | `charge-1` | 4 | 35 | | Percy charge 10 → 20 W | | Built |
| Spectrometer | `spectrometer` | 4 | 50 | Quarry floor mud | Mineral readings, a new shot kind | Two benches | Built |
| Long blades | `rotors-long` | 5 | 70 | | 14% more thrust, 8% less hover power, +0.05 kg. The rotors are drawn 30% wider | | Built |
| Camera II | `camera-2` | 5 | 40 | | Zoom: picture reach and shot radii 1.4× | Foresets helps | Built |
| Rotors II | `rotors-2` | 5 | 60 | Knolls pebbles (iron for the motor magnets) | 12% less hover power, 8% more thrust; stacks with Rotors I and Long blades | The canyon | Built |
| Charge link II | `charge-2` | 6 | 60 | Knolls pebbles | Percy charge 20 → 30 W | | Built |
| Gust damper | `gyro-1` | 6 | 50 | | Wind effect halved | The Narrows helps | Built |
| Landing light | `light-1` | 6 | 50 | Spherule glass (the lens) | Lights the ground ahead and below; dark shots (toggle L) | Alcove, night mission, Umbra, the pit | Built |
| Solar II | `solar-2` | 7 | 60 | Knolls pebbles | Panel 20 → 28 W peak | | Built |
| Antenna II | `antenna-2` | 7 | 70 | Plunge pool sediment | Range 1500 m (Percy on the foothills ridge hears the summit), faster link | The climb | Built |
| Battery III | `battery-3` | 8 | 90 | Sinter silica | 17 → 23 Wh, +0.08 kg | The climb | Built |
| Ground radar | `radar-1` | 8 | 80 | | Buried ice and layers, a new shot kind | Dim Eye | Built |
| Battery heater | `heater-1` | 9 | 60 | Dim Eye ice (salts for the insulation) | Halves the night heating drain | The climb helps | Built |

Material ids in `upgrades.json` are sample ids (`knoll-pebbles`, `quarry-mud`, `spherule-glass`, `plunge-sediment`, `sinter-silica`, `dim-eye-ice`); the workshop names them, shows Percy's store and the filled sample tubes, and refuses a buy without its material. Every upgrade draws placeholder hardware on Ginny (`src/scene/Drone.tsx`); GLBs can replace them on the same attachment points.

With Battery I, Battery II and Rotors II (the main path), a pack cruises about 2.0 km (`upgrades.test.ts`). Solar I and II raise the panel (14 → 20 → 28 W). Charge link I and II raise what Percy feeds in while Ginny is parked in reach (10 → 20 → 30 W). Both are optional.

## Required purchases on the main path

Sample scoop → Battery II, Drill sampler → Spectrometer → Rotors II → Landing light → Antenna II → Battery III, Ground radar. Everything else is optional and makes flying easier.
