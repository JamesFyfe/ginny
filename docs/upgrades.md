# Upgrades

Updated Dec 22, 2026. Built upgrades are in `src/content/upgrades.json`. Rules and effects are in `src/game/upgrades.ts`. Materials: [resources.md](resources.md).

An upgrade costs Insight and often one or two units of **materials** from Percy's store, which the install uses up. Buying it changes the model and the stats.

Upgrades help; they do not gate. Only true tools are required by missions: the scoop, the drill (rock and ice samples), the spectrometer (readings), the landing light (dark shots) and ground radar (radar passes). No mission needs a battery, rotor, antenna or zoom upgrade: on stock hardware the long flights are split by charging stops ([missions.md](missions.md)).

## What is on offer

Offers follow what the player has done, not where Percy is. An upgrade is on offer once:

- every material in its recipe has been met: a sample is in the box, the lab or the store, one was analysed before, or Percy found it; and
- its `after` mission, if it has one, is complete; and
- the parts in its `needs` are fitted.

A **tool** goes on offer 3 missions before the one that needs it (`workshopTuning.toolMissionsAhead`), whatever its recipe, so the player sees it coming.

An update names each new offer ("New in the workshop: …", `logOffers`). Older saves keep every part they own.

Two rules for the list, both walked along the live mission path by `src/game/upgradeOffers.test.ts`:

- **Always something to save for.** At every point there is an unowned upgrade on offer, even for a player who buys everything as soon as it is affordable, at the path's Insight and at 1.3 times it.
- **Few at once.** One event opens at most 2 upgrades; 3 is the hard limit. When one material would open more, give some an `after` mission or a `needs` part. `after` names a mission on the path, never an urgent event.

## Tools come first

The game rules refuse these, not only the window (`buyCheck`):

- While the current mission needs a tool that is not fitted, nothing else is for sale. The workshop says which tool, and lists it first.
- A buy that would leave too little Insight for a coming tool on offer (counting what the missions before it pay), or use up its material, is refused with "Save up for the …".

So the Drill sampler can always be bought with the Insight Hematite nodules pays (30).

## Installing

Percy's arm takes `campaignTuning.installSeconds` of real time at the normal clock, counted from when its tool reaches Ginny; no fast-forward and no skip. The workshop window stays open and shows the progress. One more part can be picked meanwhile; it goes on when the arm is free, and is paid for then. On the arm, the gripper that takes samples holds the part under Ginny while a welder beside it works round the joints in short bursts (`installTuning`, `welderTuning` in `src/config/rover.ts`), then the gripper lets go.

**Software** (`software` in `upgrades.json`; Motor tune is the only one) goes over the radio instead: `campaignTuning.uploadSeconds`, about as long as a part with the arm's reach. The arm stays put and Percy keeps driving.

**The window.** Everything that can be fitted now is at the top, under Ready to fit, in the order it had when the window opened. The rest is under Save up for, in folded groups (`src/game/workshopShelves.ts`). Before-and-after numbers are behind a Numbers link on each card, and Ginny's numbers, equipment and fitted parts are folded on the left, below the panel cleaning. Sections stay as the player left them.

A battery part comes charged: its watt-hours are added to the charge when it is fitted.

## Rules

- **Unique parts.** Each part has its own name, job and tradeoff.
- **Most parts stack.** Battery packs add watt-hours; mass is the brake. Mast adds range; amplifier and transmitter add link rate. Cell parts add panel peak. Charge parts add Percy charge rate. Rotor parts, fairings, dust parts and wind parts multiply.
- **Highest wins** for targets: zoom (stock 1×, Telephoto element 4×, Camera II 8×), store slots, scanner range, landing speed, and the sample box extra. Ginny carries 1 sample, 2 with the drill, plus 1 or 2 with a sample box: 4 at most.
- **Thrust keeps up with weight.** Steeper blades come early and need only Insight. A typical early loadout stays above stock thrust to weight (`upgradeOffers.test.ts`).

## Legs

Stock legs break at a 3 m/s vertical touchdown (`flightTuning.hardLandingSpeed`). **Thicker legs** raise it to 5 m/s, with light shock damping. **Sturdy legs** raise it to 7 m/s, add strong damping, and their wide pads take 85% of the horizontal speed on the first touch and stop what is left within centimetres. Damped legs kill the bounce and the slide but leave Ginny free to rock down flat: with a foot down and no power held the rotor eases off, so a landing at an angle is level in under a second. Fitted together, Sturdy's 7 m/s wins and the damping adds. The airframe's break-up speed rises with the legs, so they stay the weak point. The altitude readout turns orange low down when sinking faster than 70% of the fitted legs' speed (`legTuning`). There is no separate safe-touchdown speed: any landing under the limit is fine.

## Resource scanner

Separate from the camera: **G** works from any view. A ring sweeps out from Ginny, and **every** deposit within range **and in sight** that still has samples is marked for 90 s, whether or not the player has met its material: a ground ring and a tall beacon in the material's colour, a ring on the compass, and a ring on the map. It recharges for 8 s. Hills, crater walls and the roof of the lava tube hide what is behind them, so a scan from higher up finds more. Range by tier: 100 m, 250 m, 500 m.

The player is told how it works by an update when it is fitted (`howTo`), its workshop card, and a line on the HUD that stays while a scanner is fitted: G, ready or recharging, and what the last scan found. Rules in `src/game/scanner.ts`, tuning in `scannerTuning` (`src/config/exploration.ts`), the scene in `src/scene/ResourceScanner.tsx`. The Multispectral filter is a different thing: it outlines deposits in the drone camera only.

## Built list

In workshop order, roughly the order they open.

| Upgrade | id | Cost | Materials | Opens | Effect |
| --- | --- | --- | --- | --- | --- |
| Sample scoop | `scoop-1` | 10 |  | start | Scoop loose material; carries 1 |
| Backup cell | `backup-cell` | 15 |  | start | +2 Wh, +0.01 kg. A spare cell Percy carried; the workshop tutorial (Spare cell) fits it |
| Steeper blades | `blade-pitch` | 18 |  | Sample scoop fitted | 12% more thrust. The early thrust upgrade |
| Bigger sample box | `sample-box-1` | 20 |  | Sample scoop fitted | Carries 1 extra sample |
| Extra battery pack | `battery-pack` | 15 | 1 basalt sand | materials | +2 Wh, +0.01 kg, the same as the Backup cell |
| Thicker legs | `legs-thick` | 20 | 1 basalt sand | materials | Max landing speed 5 m/s, light damping; +0.03 kg |
| Resource scanner I | `scanner-1` | 20 |  | after `basalt-sand` | Scanner range 100 m; +0.005 kg |
| Bigger mast | `antenna-mast` | 10 | 1 spherule glass | materials | Range +1250 m. Summit link from the relay ridge |
| Telephoto element | `camera-tele` | 22 | 1 spherule glass | materials | Zoom to 4×; mission photos count from 4 times as far |
| Motor tune | `motor-tune` | 25 |  | after `float-rock` | 5% less hover power. Software: sent by radio |
| Low-noise amplifier | `radio-lna` | 14 |  | after `float-rock` | Link rate ×1.5, range +120 m |
| Edge cells | `solar-trim` | 24 |  | after `pedestal-crater` | Panel +3 W |
| Panel wiper | `panel-wiper` | 16 |  | after `secondary-chain` | 30% less panel dust; +0.005 kg |
| Smooth fairing | `fairing-1` | 30 |  | after `secondary-chain` | 15% less drag |
| Sturdy legs | `legs-1` | 45 | 1 river pebbles | materials | Max landing speed 7 m/s, strong damping, pads stop sideways drift on touchdown |
| Double sample box | `sample-box-2` | 35 | 1 river pebbles | Bigger sample box fitted | Carries 2 extra samples (in place of 1) |
| Efficient blades | `rotors-1` | 45 | 1 olivine sand | materials | 15% less hover power, 6% more thrust |
| Sample rack | `rack-1` | 12 | 2 basalt sand | after `boulder-tracks` | Store 8 → 12 |
| Wider charge contacts | `charge-plug` | 28 |  | after `rounded-pebbles` | Percy charge +5 W |
| Tail fin | `wind-fin` | 35 |  | after `boulder-tracks` | 25% less gust push |
| Drill sampler | `sampler-1` | 30 | 1 hematite nodules | Sample scoop fitted | Drill; the box holds 1 more. Needed for the crater floor and later rock or ice |
| Dense cells | `battery-dense` | 50 | 1 hematite nodules | materials | +4 Wh, +0.02 kg |
| Dust-shedding coat | `coating-1` | 25 | 1 clay | materials | 60% less panel dust |
| Spectrometer | `spectrometer` | 50 | 1 clay | materials | Mineral readings. Needed for Two benches |
| Wider cells | `solar-wide` | 35 | 2 spherule glass | after `two-benches` | Panel +6 W |
| Camera II | `camera-2` | 40 | 1 spherule glass, 1 carbonate | materials | Zoom to 8×; mission photos count from 8 times as far |
| Charge lead | `charge-lead` | 35 | 1 magnetite sand | materials | Percy charge +8 W, +0.01 kg |
| Resource scanner II | `scanner-2` | 40 | 1 magnetite sand | Resource scanner I fitted | Scanner range 250 m |
| Stronger motors | `rotors-motors` | 60 | 2 magnetite sand | after `foresets` | 12% less hover power, 8% more thrust |
| Long blades | `rotors-long` | 70 | 2 olivine sand | after `butte-mudstone` | 14% more thrust, 8% less hover power; +0.05 kg |
| Gust damper | `gyro-1` | 50 | 1 hematite nodules | after `the-gate` | Wind halved |
| Charge converter | `charge-converter` | 60 | 2 magnetite sand | after `stair-scout` | Percy charge +12 W |
| Stronger transmitter | `antenna-power` | 70 | 1 gypsum | materials | Faster link, holds up further out. Summit send |
| Multispectral filter | `filter-1` | 45 | 1 gypsum | materials | Deposit outlines in the drone camera |
| Landing light | `light-1` | 50 | 1 opal | materials | Dark shots. Needed for the alcove, the night mission and the lava tube |
| Better cells | `solar-grade` | 60 | 2 opal | materials | Panel +8 W |
| Resource scanner III | `scanner-3` | 60 | 1 gypsum | Resource scanner II fitted; after `alcove-organics` | Scanner range 500 m |
| Leg fairings | `fairing-2` | 75 | 1 carbonate | Smooth fairing fitted; after `night-frost` | Another 15% less drag |
| Ground radar | `radar-1` | 80 | 1 opal | after `meet-percy` | Radar passes. Needed for Polygonal ground and the ice patch |
| Second sample rack | `rack-2` | 40 | 1 clay, 1 gypsum | Sample rack fitted; after `narrows` | Store 12 → 16 |
| Deep-cycle pack | `battery-deep` | 90 | 1 opal, 1 olivine sand | after `the-tone` | +4 Wh, Percy charge +8 W, +0.06 kg |
| Carbon blades | `rotors-carbon` | 160 | 1 carbonate, 1 magnetite sand | after `two-channels` | 12% more thrust, 10% less hover power. Long goal |
| Layered cells | `solar-tandem` | 140 | 1 opal, 1 hematite nodules | after `polygons` | Panel +10 W. Long goal |
| Battery heater | `heater-1` | 60 | 1 water ice | materials | +1 Wh usable in flight from insulation |
| Solid-state pack | `battery-solid` | 180 | 1 water ice, 1 olivine sand | after `dim-eye` | +6 Wh, +0.04 kg. Long goal |

"Materials" under Opens: as soon as its materials have been met.

Stock pack 10 Wh, panel 14 W, Percy charge 10 W, radio 280 m. Every battery part together gives 29 Wh, every cell part 41 W, every charge part 43 W. The mast reaches 1530 m and covers the climb from the relay ridge, including the height difference. The 4 MB summit panorama takes under four game hours to send with the mast, under one with the transmitter fitted as well. With stock radio, descend to send.

Installed flight parts draw placeholder hardware on Ginny (`src/scene/Drone.tsx`). The sample racks sit on Percy's deck and have no model yet. The amplifier, wiper and telephoto have no model yet.

Heavier loadouts raise the rotor speed needed to hover. Assisted recovery allows for the weight while full thrust stays the same.

A stock pack cruises about 1.15 km. Extra battery pack, Dense cells and Stronger motors cruise about 2 km (`upgrades.test.ts`).

## Required purchases on the main path

Backup cell → Sample scoop → Drill sampler → Spectrometer → Landing light → Ground radar. Everything else is optional help.
