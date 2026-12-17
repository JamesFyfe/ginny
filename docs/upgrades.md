# Upgrades

Updated Dec 16, 2026. Built upgrades are in `src/content/upgrades.json` (the code is right about their current numbers). Effects are applied in `src/game/upgrades.ts`.

Each upgrade is offered at Percy from the stop listed and stays on offer after. It costs Insight, and from tier 2 also one **material**: a sample Percy has already analysed ([percy.md](percy.md#lab)). Materials always come from required missions and are not used up, so one sample can feed several upgrades. Each upgrade is a GLB on a named attachment point, so buying it changes the model and the stats.

Rule of thumb: Insight from an area's required missions roughly pays for the next area's required upgrades. Optional missions buy the optional ones.

| Upgrade | id | Stop | Cost | Material | Effect | Needed for | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Battery I | `battery-1` | 0 | 30 | | 10 → 13 Wh, +0.08 kg. A flat pack under the body, low and centred for balance | Float rock | Built |
| Antenna I | `antenna-1` | 0 | 30 | | Range 280 → 450 m, faster link | Secondary chain (optional) | Built |
| Sample scoop | `scoop-1` | 0 | 15 | | A small two-piece arm folded under Ginny's side, with a scoop cup at the tip. F swings it down to the ground, landed or from a low hover (under 0.6 m), and scoops loose grains and fragments. Without it there is no sampling at all | Spherule patch, Float rock | Built |
| Sturdy legs | `legs-1` | 0 | 20 | | Legs take 2.5× the impact; touchdowns settle instead of bouncing (`legDamping`) | | Built |
| Solar I | `solar-1` | 1 | 35 | | Panel 14 → 20 W peak | | Built |
| Charge link I | `charge-1` | 1 | 35 | | Percy charge 30 → 45 W | | Built |
| Efficient blades (Rotors I) | `rotors-1` | 1 | 45 | | 15% less hover power, 6% more thrust | | Built |
| Dust-shedding coat | `coating-1` | 1 | 25 | | 60% less panel dust | | Built |
| Carbon blade edges | `blades-tough` | 1 | 40 | | Blades survive clipping rocks | Pays off in the foothills | Built |
| Long blades | `rotors-long` | 2 | 70 | | 14% more thrust, 8% less hover power, +0.05 kg. The rotors are drawn 30% wider | | Built |
| Battery II | `battery-2` | 3 | 60 | Knolls pebbles (iron and manganese oxides for the electrodes) | 13 → 17 Wh, +0.06 kg | Quarry floor, the canyon | Built |
| Drill sampler | `sampler-1` | 3 | 60 | Float rock (iron-nickel for the bit) | Drill tool for rock cores; carry 1 → 2 samples | Quarry floor and later samples | Built |
| Spectrometer | `spectrometer` | 4 | 50 | Quarry floor mud | Mineral readings, a new shot kind | Two benches | Built |
| Solar II | `solar-2` | 4 | 60 | Knolls pebbles | Panel 20 → 28 W peak | | Built |
| Charge link II | `charge-2` | 4 | 60 | Knolls pebbles | Percy charge 45 → 60 W | | Built |
| Camera II | `camera-2` | 5 | 40 | | Zoom: picture reach and shot radii 1.4× | Foresets helps | Built |
| Rotors II | `rotors-2` | 5 | 60 | Float rock (iron for the motor magnets) | 12% less hover power, 8% more thrust; stacks with Rotors I and Long blades | The canyon | Built |
| Gust damper | `gyro-1` | 6 | 50 | | Wind effect halved | The Narrows helps | Built |
| Landing light | `light-1` | 6 | 50 | Spherule glass (the lens) | Lights the ground ahead and below; dark shots (toggle L) | Alcove, night mission, Umbra, the pit | Built |
| Antenna II | `antenna-2` | 7 | 70 | Plunge pool sediment | Range 1500 m (Percy on the foothills ridge hears the summit), faster link | The climb | Built |
| Battery III | `battery-3` | 8 | 90 | Sinter silica | 17 → 23 Wh, +0.08 kg | The climb | Built |
| Ground radar | `radar-1` | 8 | 80 | | Buried ice and layers, a new shot kind | Dim Eye | Built |
| Battery heater | `heater-1` | 9 | 60 | Dim Eye ice (salts for the insulation) | Halves the night heating drain | The climb helps | Built |

Material ids in `upgrades.json` are sample ids (`knoll-pebbles`, `float-rock`, `quarry-mud`, `spherule-glass`, `plunge-sediment`, `sinter-silica`, `dim-eye-ice`); the workshop names them, shows Percy's store and the filled sample tubes, and refuses a buy without its material. Every upgrade draws placeholder hardware on Ginny (`src/scene/Drone.tsx`); GLBs can replace them on the same attachment points.

With Battery I, Battery II and Rotors II (the main path), a pack cruises about 2.0 km (`upgrades.test.ts`). Solar I and II raise the panel (14 → 20 → 28 W). Charge link I and II raise what Percy feeds in while Ginny is parked in reach (30 → 45 → 60 W). Both are optional.

## Required purchases on the main path

Sample scoop, Battery I → Battery II, Drill sampler → Spectrometer → Rotors II → Landing light → Antenna II → Battery III, Ground radar. Everything else is optional and makes flying easier.
