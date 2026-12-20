# Upgrades

Updated Dec 18, 2026. Built upgrades are in `src/content/upgrades.json` (the code is right about their current numbers). Effects are applied in `src/game/upgrades.ts`.

Each upgrade is offered at Percy from the stop listed and stays on offer after. It costs Insight and, all but the scoop, one or two units of **materials** from Percy's store, which the install uses up ([Materials](#materials)). Each upgrade is a GLB on a named attachment point, so buying it changes the model and the stats.

Upgrades help; they do not gate. Only true tools are required by missions: the scoop, the drill (rock and ice samples), the spectrometer (readings), the landing light (dark shots) and ground radar (radar passes). No mission needs a battery, rotor or antenna upgrade: on stock hardware the long flights are split by charging stops (see [missions.md](missions.md)).

Few upgrades are on offer early: one at the pad, one to three a stop until Quarry. Each takes Percy's arm `campaignTuning.installSeconds` (6 s) of real time at the normal clock; no fast-forward and no skip. Insight from an area's required missions pays for the next area's required upgrades, the scoop and the drill stay affordable however the earlier stops were spent, and a player arriving anywhere with nothing can still afford that stop's required tools from nearby deposits (`content.test.ts`). Optional missions and deposits pay for the rest.

| Upgrade | id | Stop | Cost | Materials | Effect | Needed for | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Sample scoop | `scoop-1` | 0 | 15 | | A telescoping arm stowed inside the body; only a small knob shows. F slides it out to the ground, landed or from a low hover (under 0.6 m), and scoops loose grains, pebbles and soft sediment. It cannot cut rock. Carries 1 sample. Without it there is no sampling at all | Spherule patch, loose deposits | Built |
| Battery I | `battery-1` | 1 | 30 | 1 basalt sand | 10 → 13 Wh, +0.08 kg. A flat pack under the body, low and centred for balance | | Built |
| Antenna I | `antenna-1` | 2 | 30 | 1 spherule glass | Range 280 → 450 m, faster link | | Built |
| Sturdy legs | `legs-1` | 2 | 20 | 1 river pebbles | Safe touchdown 0.8 → 1.4 m/s, half the leg damage, a leg breaks at 3.9 m/s instead of 3 (`safeTouchdownBonus`, `legDamageScale`, `legStrengthScale`); touchdowns settle instead of bouncing (`legDamping`) | | Built |
| Sample rack | `rack-1` | 2 | 25 | 2 basalt sand | Percy's store 6 → 10 units (`storeSlots`) | | Built |
| Efficient blades (Rotors I) | `rotors-1` | 3 | 45 | 1 olivine sand | 15% less hover power, 6% more thrust | | Built |
| Dust-shedding coat | `coating-1` | 3 | 25 | 1 clay | 60% less panel dust | | Built |
| Battery II | `battery-2` | 3 | 60 | 1 river pebbles, 1 hematite | 13 → 17 Wh, +0.06 kg | | Built |
| Drill sampler | `sampler-1` | 3 | 40 | 1 hematite | A coring drill on the sample arm that cuts rock and ice; carry 1 → 2 samples | Quarry floor and every rock or ice sample after | Built |
| Solar I | `solar-1` | 4 | 35 | 2 spherule glass | Panel 14 → 20 W peak | | Built |
| Charge link I | `charge-1` | 4 | 35 | 1 magnetite | Percy charge 10 → 20 W | | Built |
| Spectrometer | `spectrometer` | 4 | 50 | 1 clay | Mineral readings, a new shot kind | Two benches | Built |
| Long blades | `rotors-long` | 5 | 70 | 2 olivine sand | 14% more thrust, 8% less hover power, +0.05 kg. The rotors are drawn 30% wider | | Built |
| Camera II | `camera-2` | 5 | 40 | 1 spherule glass | Top zoom 2× → 4× (`maxZoom`): pictures and tags reach farther zoomed in ([missions.md](missions.md#shot-conditions)) | Foresets helps | Built |
| Rotors II | `rotors-2` | 5 | 60 | 2 magnetite | 12% less hover power, 8% more thrust; stacks with Rotors I and Long blades | The canyon helps | Built |
| Charge link II | `charge-2` | 6 | 60 | 2 magnetite | Percy charge 20 → 30 W | | Built |
| Gust damper | `gyro-1` | 6 | 50 | 1 hematite | Wind effect halved | The Narrows helps | Built |
| Landing light | `light-1` | 6 | 50 | 1 opal | Lights the ground ahead and below; dark shots (toggle L) | Alcove, night missions, Umbra, the pit | Built |
| Multispectral filter | `filter-1` | 6 | 45 | 1 gypsum | The drone camera rings every deposit in identify range and in sight, in its material's colour (`mineralFilter`, `src/scene/DepositFilter.tsx`); not in photos | | Built |
| Solar II | `solar-2` | 7 | 60 | 2 opal | Panel 20 → 28 W peak | | Built |
| Antenna II | `antenna-2` | 7 | 70 | 2 gypsum | Range 1500 m (Percy on the foothills ridge hears the summit), faster link | Summit panorama | Built |
| Battery III | `battery-3` | 8 | 90 | 1 opal, 1 olivine sand | 17 → 23 Wh, +0.08 kg | The climb helps | Built |
| Ground radar | `radar-1` | 8 | 80 | 1 opal | Buried ice and layers, a new shot kind | Dim Eye | Built |
| Battery heater | `heater-1` | 9 | 60 | 1 ice | Halves the night heating drain | The climb helps | Built |

Every upgrade draws placeholder hardware on Ginny (`src/scene/Drone.tsx`); GLBs can replace them on the same attachment points. The Sample rack sits on Percy's deck and has no model yet.

A stock pack cruises about 1.15 km. With Battery I, Battery II and Rotors II, a pack cruises about 2.0 km (`upgrades.test.ts`). Solar I and II raise the panel (14 → 20 → 28 W). Charge link I and II raise what Percy feeds in through its pad charger while Ginny is parked on its pad (10 → 20 → 30 W). Both are optional.

## Materials

Built: `src/content/materials.json` (names and text), `src/game/materials.ts`, the store in `src/game/lab.ts`, deposits in `src/config/deposits.ts` and `src/game/deposits.ts`.

- **Eleven materials**, each where the geology fits: basalt sand (common, almost everywhere), spherule glass (Silt Flats), river pebbles (Knolls, plunge pool), hematite nodules (old lake floor), magnetite sand (ripple crests), clay (lower Stillwater bench, Quarry floor, Kite Butte), carbonate (upper bench), olivine sand (between Ember Table's flows, foothills), gypsum (canyon wall veins), opal (canyon, Sinter, First Light), water ice (inside Umbra Tube).
- **Percy's store** counts units: 6 slots, 10 with the Sample rack. Every analysed sample adds 1 unit of its material (`storeTuning`): mission samples name theirs (`sample.material` in `missions.json`), deposits are their material, and Percy's three material finds (olivine sand, hematite, opal) add one each if there is room. Room is kept for samples still in the lab. A hand-over that would not fit is refused with a hint; the Resources window discards units.
- **Deposits** (33): spots Ginny samples with F, with no mission, scoop for loose ones and drill for rock and ice. Each gives 2 samples (sand drifts 3), then shows nothing. The sample goes through the hand-over and a 10-minute analysis. The **first analysis of each deposit pays 10 Insight**, so nobody is stuck short of a required tool (the softlock test in `content.test.ts`). Placeholder stones in the material's colour mark each one (`src/scene/Deposits.tsx`).
- **Resources window** (R anywhere, and a tab in the workshop; the clock keeps running): every material with a placeholder swatch, what it is, how it forms, where it is found, which upgrades (and the leg repair, for basalt sand) use it and how many, the count in the store against its slots, and a discard button. Materials not found yet show as a silhouette with a hint; a tagged one shows named, "Identified, not sampled yet".
- **Tagging and waypoints** (`src/game/waypoints.ts`, `src/config/exploration.ts`): in the drone camera, T on a deposit near the middle of the picture, in sight, within 60 m + 5 × its size (100 m) times the zoom, identifies its material and sets a waypoint on it. At most 3, in three colours, on the compass and the map; a fourth is refused ("3 waypoints set: remove one on the map (M)"). A click on the map removes one, and a deposit sampled out loses its own. Saved with the campaign.
- The workshop card lists each material an upgrade uses with what the store holds, and refuses a buy without them.

## Required purchases on the main path

Sample scoop → Drill sampler → Spectrometer → Landing light → Ground radar. Everything else is optional and makes flying easier.
