# Upgrades

Updated Dec 21, 2026. Built upgrades are in `src/content/upgrades.json`. Effects are applied in `src/game/upgrades.ts`. Materials: [resources.md](resources.md).

Each upgrade is offered at Percy from the stop listed and stays on offer after. It costs Insight and often one or two units of **materials** from Percy's store, which the install uses up. Some early parts cost Insight only; from the Quarry on, every part needs a material. Buying it changes the model and the stats.

Upgrades help; they do not gate. Only true tools are required by missions: the scoop, the drill (rock and ice samples), the spectrometer (readings), the landing light (dark shots) and ground radar (radar passes). No mission needs a battery, rotor or antenna upgrade: on stock hardware the long flights are split by charging stops ([missions.md](missions.md)).

Each install takes Percy's arm `campaignTuning.installSeconds` (6 s) of real time at the normal clock; no fast-forward and no skip.

## Rules

- **Unique parts.** Each part has its own name, job and tradeoff.
- **Most parts stack.** Extra battery pack, Dense cells and Deep-cycle pack add watt-hours. Deep-cycle pack also speeds Percy charge. Mass is the brake. Mast adds range; amplifier and transmitter add link rate. Wider cells and better cells add panel peak. Charge lead and converter add Percy charge rate. Motor tune and the three rotor jobs stack. Panel wiper and Dust-shedding coat stack. Tools stay on/off.
- **Highest wins** for targets: zoom (Telephoto element 3×, Camera II 4×), carry, store slots, scanner range, and leg landing speed.
- **Dependencies only where the hardware needs them.** The Drill sampler needs the Sample scoop. Each Resource scanner tier needs the one before. Camera II does not need the Telephoto element.
- **Early shop.** Several cheap parts at the pad, Silt Flats and Knolls (about 180 Insight in all), some Insight-only, so early Insight always has a use. Softlock guard: the scoop and then the drill stay affordable when first needed, even after buying everything earlier (`content.test.ts`).

## Legs

Stock legs break at a 3 m/s vertical touchdown (`flightTuning.hardLandingSpeed`). **Thicker legs** raise it to 5 m/s, with light shock damping. **Sturdy legs** raise it to 7 m/s, add strong damping (bounces and tipping die out), and their wide pads bleed half the horizontal speed on the first touch. Fitted together, Sturdy's 7 m/s wins and the damping adds. The airframe's break-up speed rises with the legs, so they stay the weak point. The altitude readout turns orange low down when sinking faster than 70% of the fitted legs' speed (`legTuning`). There is no separate safe-touchdown speed: any landing under the limit is fine.

## Resource scanner

G sends a pulse (12 s recharge). A ring sweeps out from Ginny; each deposit within range whose material has been found or tagged, and still gives samples, gets a ground ring and a beacon in its material's colour, a ring on the compass and the map, for 45 s. Materials never met stay hidden. Range by tier: 150 m, 300 m, 500 m. An active pulse rather than an always-on display: it keeps the world clean, gives the player a moment of "ping" while searching, and stays clearly apart from the Multispectral filter, which outlines deposits in the onboard camera only. Rules in `src/game/scanner.ts`, tuning in `scannerTuning` (`src/config/exploration.ts`), the scene in `src/scene/ResourceScanner.tsx`.

## Built list

Offer stop: pad 0, Silt Flats 1, Knolls 2, Quarry 3, Stillwater 4, Kite Butte 5, canyon 6, canyon head 7, Sinter 8, Umbra 9.

| Upgrade | id | Stop | Cost | Materials | Effect | Needed for |
| --- | --- | --- | --- | --- | --- | --- |
| Backup cell | `backup-cell` | 0 | 15 | | +2 Wh, +0.01 kg. A spare cell Percy carried; the workshop tutorial (Spare cell) fits it | |
| Sample scoop | `scoop-1` | 0 | 10 | | Scoop loose material; carries 1 | Spherule patch, loose deposits |
| Thicker legs | `legs-thick` | 1 | 20 | 1 basalt sand | Max landing speed 5 m/s, light damping; +0.03 kg | |
| Extra battery pack | `battery-pack` | 1 | 15 | 1 basalt sand | +3 Wh, +0.08 kg. Stacks | |
| Resource scanner I | `scanner-1` | 1 | 20 | | G pulse circles known deposits within 150 m; +0.005 kg | |
| Motor tune | `motor-tune` | 1 | 25 | | 5% less hover power, 2% less thrust | |
| Low-noise amplifier | `radio-lna` | 1 | 14 | | Link rate ×1.5, range +120 m | |
| Sample rack | `rack-1` | 2 | 12 | 2 basalt sand | Store 8 → 10 | |
| Bigger mast | `antenna-mast` | 2 | 10 | 1 spherule glass | Range +1250 m. Summit link from the relay ridge | |
| Panel wiper | `panel-wiper` | 2 | 16 | | 30% less panel dust; +0.005 kg | |
| Telephoto element | `camera-tele` | 2 | 22 | 1 spherule glass | Zoom to 3× | |
| Sturdy legs | `legs-1` | 3 | 45 | 1 river pebbles | Max landing speed 7 m/s, strong damping, pads bleed drift on touchdown | |
| Efficient blades | `rotors-1` | 3 | 45 | 1 olivine sand | 15% less hover power, 6% more thrust | |
| Dust-shedding coat | `coating-1` | 3 | 25 | 1 clay | 60% less panel dust | |
| Dense cells | `battery-dense` | 3 | 50 | 1 hematite | +4 Wh, +0.04 kg. Stacks | |
| Drill sampler | `sampler-1` | 3 | 40 | 1 hematite | Drill; carry 2. Needs scoop | Quarry floor and later rock or ice |
| Wider cells | `solar-wide` | 4 | 35 | 2 spherule glass | Panel +6 W | |
| Charge lead | `charge-lead` | 4 | 35 | 1 magnetite | Percy charge +8 W, +0.01 kg | |
| Resource scanner II | `scanner-2` | 4 | 40 | 1 magnetite | Scanner range 300 m. Needs I | |
| Spectrometer | `spectrometer` | 4 | 50 | 1 clay | Mineral readings | Two benches |
| Long blades | `rotors-long` | 5 | 70 | 2 olivine sand | 14% more thrust, 8% less hover power | |
| Camera II | `camera-2` | 5 | 40 | 1 spherule glass, 1 carbonate | Zoom to 4× | |
| Stronger motors | `rotors-motors` | 5 | 60 | 2 magnetite | 12% less hover power, 8% more thrust | |
| Stronger transmitter | `antenna-power` | 6 | 70 | 1 gypsum | Faster link, holds up further out. Stacks with the mast. Summit send | |
| Charge converter | `charge-converter` | 6 | 60 | 2 magnetite | Percy charge +12 W. Stacks with the lead | |
| Gust damper | `gyro-1` | 6 | 50 | 1 hematite | Wind halved | |
| Landing light | `light-1` | 6 | 50 | 1 opal | Dark shots | Alcove, night, Umbra |
| Multispectral filter | `filter-1` | 6 | 45 | 1 gypsum | Deposit outlines | |
| Better cells | `solar-grade` | 7 | 60 | 2 opal | Panel +8 W. Stacks with wider cells | |
| Resource scanner III | `scanner-3` | 7 | 60 | 1 gypsum | Scanner range 500 m. Needs II | |
| Deep-cycle pack | `battery-deep` | 8 | 90 | 1 opal, 1 olivine sand | +4 Wh, Percy charge +8 W, +0.06 kg. Stacks | |
| Ground radar | `radar-1` | 8 | 80 | 1 opal | Radar passes | Polygonal ground and Dim Eye |
| Battery heater | `heater-1` | 9 | 60 | 1 ice | +1 Wh usable in flight from insulation | |

Stock pack 10 Wh, panel 14 W, Percy charge 10 W, radio 280 m. The three packs together give 21 Wh, or 22 Wh with the heater. The mast reaches 1530 m and covers the climb from the relay ridge, including the height difference. The 4 MB summit panorama takes under four game hours to send with the mast, under one with the transmitter fitted as well. With stock radio, descend to send. Wider and better cells: 28 W. Lead, converter and deep-cycle pack: 38 W.

Installed flight parts draw placeholder hardware on Ginny (`src/scene/Drone.tsx`); the scanner is a puck with a glowing dome on the panel, wider per tier. The Sample rack sits on Percy's deck and has no model yet. Motor tune, the amplifier, wiper and telephoto have no model yet.

Heavier loadouts raise the rotor speed needed to hover. Assisted recovery allows for the weight while full thrust stays the same. Old saves carry their purchases over to the corresponding parts.

A stock pack cruises about 1.15 km. Extra battery pack, Dense cells and Stronger motors cruise about 2 km (`upgrades.test.ts`).

## Required purchases on the main path

Sample scoop → Drill sampler → Spectrometer → Landing light → Ground radar. Everything else is optional help.
