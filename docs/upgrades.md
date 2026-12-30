# Upgrades

Updated Dec 27, 2026. Built upgrades are in `src/content/upgrades.json`. Rules and effects are in `src/game/upgrades.ts`. Materials: [resources.md](resources.md).

An upgrade costs Insight and usually a few units of **materials** from Percy's store, which the install uses up. Buying it changes the model and the stats. See [Writing for Ginny](copy.md) for workshop descriptions and price labels.

Upgrades help; they do not gate. Only true tools are required by missions: the scoop, the drill, the spectrometer, the winch, the landing light and the ground radar. On stock hardware the long flights are split by charging stops ([missions.md](missions.md)).

## Lines and levels

Each part is a **line** of one to four levels (`upgradeLines`), fitted in order. The workshop shows the next level of each line, with a dot for each level. So there are 33 upgrades and never more than 18 in the list, usually five to nine.

A level opens when its `after` mission is complete. **Missing materials never hide it:** its details say what to bring, how much is in the store, and how far the nearest patch is from Percy (only what to look for until Percy identifies it or while a mission asks for it). A **tool** goes on offer 3 missions before the one that needs it (`workshopTuning.toolMissionsAhead`), so the player sees it coming.

The mission complete window shows what the mission opened. An offer that opens any other way comes as an update ("New in the workshop: …", `logOffers`). Older saves keep what they own; parts that no longer exist are paid back (`retiredParts`).

Walked along the live mission path by `src/game/upgradeOffers.test.ts`:

- **Always something to save for**, from the first patch of sand to the last offer.
- **Few at once.** One event opens at most 2; 3 is the hard limit, twice in the game. `after` never names an urgent event, except the Boost motors, whose metal only the meteorite brings.

**Balance.** All upgrades cost 1528 Insight and missions pay 1357. Samples pay the rest: 10 for a new material, 5 for each one after. Mission samples bring one unit of a material; most levels past the first take two, so the good parts need trips of their own. Every level has to be felt in flight or save a wait. A small percentage is not a level.

## The next upgrade

`src/game/goal.ts`. Once the first patch of basalt sand is home, the map marks the nearest patch of what one upgrade still needs. A small pointer appears over the patch within 300 m. The workshop has the rest. It is a tool a coming mission needs, else the one nearest to done. The pointer and map skip unfamiliar materials and anything an open mission asks the player to find.

When Percy is driving and no mission is open, the mission card reads **Free flying** and suggests the material to collect.

## Tools come first

The game rules refuse these, not only the window (`buyCheck`):

- While the current mission needs a tool that is not fitted, nothing else is for sale. The workshop says which tool, and lists it first.
- A buy that would leave too little Insight for a coming tool on offer (counting what the missions before it pay), or use up its material, is refused with "Save up for the …".

So the Drill sampler can always be bought with the Insight Martian blueberries pays (30).

In sandbox mode every upgrade on offer is free: no Insight, no materials, and nothing waits for a tool (`freeUpgrades`). What is on offer still follows the missions.

## Installing

Percy's arm takes `campaignTuning.installSeconds` of real time at the normal clock, counted from when its tool reaches Ginny; no fast-forward and no skip. The workshop window stays open and shows the progress. One more part can be picked meanwhile; it goes on when the arm is free, and is paid for then. On the arm, the gripper that takes samples brings the part itself over, in small if it is a big one, and always comes in on the side of Ginny that faces Percy. The part leaves its fingers and goes round to its place; leg and rotor parts stay in the fingers until they are on. A welding torch, on a bracket well to one side of the gripper with a bent head, then works round the joints in short bursts and draws back, and the gripper lets go. On the legs the arm does the two nearest. Where the tools go is worked out in `src/game/installWork.ts`; the numbers are `installTuning` and `welderTuning` in `src/config/rover.ts`.

**Software** (`software` in `upgrades.json`; the Long-range scanner is the only one) goes over the radio instead: `campaignTuning.uploadSeconds`, about as long as a part with the arm's reach. The arm stays put and Percy keeps driving.

**The window.** Three tabs: Upgrades, Ginny (the numbers, equipment and fitted lines, only to read) and Resources. Upgrades is one list with the picked upgrade's details beside it: before-and-after numbers, cost, and where to find what is missing. Ready to fit is on top, in the order it had when the window opened. Below it, Still to collect for: the rest, the nearest to done first (`src/game/workshopShelves.ts`). The bottom bar shows what the arm is doing, or the solar panel's dust and the offer to clean it.

It works the same on both devices (`src/scene/windowControls.ts`), as does the Resources window: up and down pick a row, and every action has a button of its own, printed on it. Nothing needs a highlight moved to it.

| | Keyboard | Gamepad |
| --- | --- | --- |
| Pick | ↑ ↓ or W S, or click | D-pad or left stick |
| Install, or cancel the one waiting | Enter | ✕ |
| Clean the panel on Ginny, switch Store and Field journal in Resources | C | △ |
| Discard one unit (Resources) | F | □ |
| Change tab | Q E | L1 R1 |
| Scroll the details | Mouse wheel | Right stick |
| Close | Esc | ○ |

A battery part comes charged: its watt-hours are added to the charge when it is fitted.

## Rules

- **Most levels stack.** Battery parts add watt-hours; mass is the brake. Cell parts add panel peak, charge parts add Percy charge rate. Rotor levels multiply.
- **Highest wins** for targets: zoom (stock 1×, then 4× and 8×), store slots, scanner range, landing speed, and the sample box extra. Ginny carries 1 sample, 2 with the drill, plus 1 or 2 with a sample box: 4 at most.
- **Thrust keeps up with weight.** Steeper blades come early and need only Insight. A typical early loadout stays above stock thrust to weight.

## Legs

Stock legs break at a 3 m/s vertical touchdown (`flightTuning.hardLandingSpeed`). **Thicker legs** raise it to 5 m/s, with light shock damping. **Sturdy legs** raise it to 7 m/s, add strong damping, and their wide pads take 85% of the horizontal speed on the first touch and stop what is left within centimetres. Damped legs kill the bounce and the slide but leave Ginny free to rock down flat: with a foot down and no power held the rotor eases off, so a landing at an angle is level in under a second. Fitted together, Sturdy's 7 m/s wins and the damping adds. The airframe's break-up speed rises with the legs, so they stay the weak point. The altitude readout turns orange low down when sinking faster than 70% of the fitted legs' speed (`legTuning`). There is no separate safe-touchdown speed: any landing under the limit is fine. In assisted flight every leg is steadied against tipping over with a foot down (`legTuning.assistedTipDamping`), and after a firm touchdown with no power held the rotor eases off, so a bounce or a little drift does not end on its side.

## Resource scanner

**G** works from any view. The black boulder calibrates the magnetometer. Within 25 m, including height, it can flag unnamed magnetic deposits. A requested mission sample still gets priority. A ring sweeps out from Ginny. The scanner looks for [materials Percy has noticed or identified](missions.md#discovering-a-material) with samples left. Clues appear as **Unknown deposit** with a faint neutral dotted outline and tick. Known materials get a name, a coloured outline and tick, and a compass ring in the same colour. Unknown deposits get a grey ring.

Highlights and compass rings last 30 s. The nearest match for an open mission, or the nearest hit if there is no match, is the one named beside the compass. The map marks this patch only if known. **T** in the onboard camera [tags a deposit](resources.md#resources-window-and-tagging) to keep it highlighted and on the compass after the scan fades. A live label works even beyond camera range.

Each material has a bright **scan colour** of its own (`scanColour` in `materials.json`), since the real colours of the dark sands are nearly the same; the Resources window shows it beside the name. The update counts the finds by material. It recharges for 8 s. Hills, crater walls and the roof of the lava tube hide what is behind them, so a scan from higher up finds more. The Resource scanner reaches 100 m, the Long-range scanner 200 m. Pair it with the Spectrometer to detect unknown patches even before a clue.

The player is told how it works by an update when it is fitted (`howTo`), its workshop card, and a line on the HUD that stays while a scanner is fitted: G Scan, grayed out while it recharges. Rules in `src/game/scanner.ts`, tuning in `scannerTuning` (`src/config/exploration.ts`), the scene in `src/scene/ResourceScanner.tsx`. The Long-range scanner also outlines known deposits in the drone camera, in the same colours (`mineralFilter`). The Resource scanner is fitted in a mission of its own just before the first sample mission, at a price the first missions cover along with the scoop, because sample missions name no patch.

## Boost motors

Hold **J**, the right mouse button or the gamepad's left stick pressed in for up to 5 real seconds of extra power (`src/game/boost.ts`, tuning in `src/config/boost.ts`). Thrust goes up 40%, the rotors answer faster, and assisted flight leans further, so Ginny climbs hard or gathers speed. It drains the battery well beyond what the thrust alone costs. After a full burst the motors cool for 15 s, and the HUD line under the scanner's shows what is left. They cost one pallasite, the only one in the game.

## Built list

| Line | Upgrade | id | Cost | Materials | Opens after | What the card says |
| --- | --- | --- | --- | --- | --- | --- |
| Sampling tools | Sample scoop | `scoop-1` | 10 |  | start | Land and press F to scoop loose material. Land on Percy's pad to unload. |
|  | Drill sampler | `sampler-1` | 30 | 1 hematite spherules | `butte-lookout` | Drills rock and ice, landed or from a low hover. The box holds one more sample. |
| Sample box | Bigger sample box | `sample-box-1` | 20 |  | `basalt-sand` | Carries 1 extra sample each trip. |
|  | Double sample box | `sample-box-2` | 30 | 1 basalt sand, 1 meteoric iron | `the-gate` | Carries 2 extra samples each trip: 4 at once with the drill. |
| Scanner | Resource scanner | `scanner-1` | 5 |  | `ventifacts` | Press G to scan within 100 m. Follow Percy's clues to unknown deposits. Known materials show their names and colours. |
|  | Long-range scanner | `scanner-2` | 45 |  | `ripples` | Scan 200 m. With the spectrometer fitted, spot unfamiliar deposits without waiting for a clue. |
| Camera | Telephoto lens | `camera-tele` | 22 | 1 impact glass | `spherule-patch` | Zooms to 4×, so mission photos count from 4 times as far away. |
|  | Long lens | `camera-2` | 45 | 1 impact glass, 1 carbonate | `shore-hill` | Zooms to 8×, so mission photos count from 8 times as far away. |
| Spectrometer | Spectrometer | `spectrometer` | 45 |  | `quarry-floor` | Reads what a rock is made of: land beside it and press P. |
| Winch | Winch | `winch-1` | 35 | 1 magnetite sand | `ripples` | Hold B to lower a load on a 12 m line. Let go to wind it in. |
| Light | Landing light | `light-1` | 50 | 1 opal | `percy-stair` | Press L to light the ground. Needed in caves and at night. |
| Radar | Ground radar | `radar-1` | 75 |  | `sinter-texture` | The radar switches on automatically when Ginny flies low and slow. Ice shows as a bright band and hollows as dark arches. |
| Battery | Backup cell | `backup-cell` | 15 |  | start | Adds 2 Wh of battery capacity. |
|  | Extra battery pack | `battery-pack` | 18 | 2 basalt sand | `basalt-sand` | A basalt fibre case holds spare cells from Earth. Adds 3 Wh for 25% more flight time on the stock battery. |
|  | Dense cells | `battery-dense` | 50 | 2 hematite spherules | `quarry-floor` | Adds 5 Wh in a small pack. |
|  | Lithium-sulfur pack | `battery-solid` | 165 | 2 sulfur, 1 water ice | `dim-eye` | Adds 8 Wh. Percy uses purified water to coat the electrodes and dries them before assembly. |
| Solar panel | Wider cells | `solar-wide` | 40 | 2 impact glass | `quarry-floor` | Adds 8 W of solar power, for charging far from Percy. |
|  | Layered cells | `solar-tandem` | 125 | 2 opal | `olivine-sand` | Silica protects stacked cells from Earth. Adds 16 W for three times the stock panel power with Wider cells. |
| Pad charger | Charge lead | `charge-lead` | 40 |  | `ripples` | A spare high-current cable doubles charging speed on the pad. |
|  | Charge converter | `charge-converter` | 80 | 2 magnetite sand, 1 clay | `stair-scout` | Percy charges Ginny twice as fast again. |
| Panel coat | Dust-shedding coat | `coating-1` | 25 | 1 clay | `quarry-floor` | Dust builds up on the panel at a third of the speed. |
| Rotors | Steeper blades | `blade-pitch` | 20 |  | `route-bend` | 15% more thrust: faster climbs, and room for heavier parts. |
|  | Efficient blades | `rotors-1` | 45 | 1 basalt sand, 1 olivine sand | `butte-lookout` | Polished basalt composite blades cut hover power by 18%. |
|  | Stronger motors | `rotors-motors` | 75 | 2 magnetite sand, 1 hematite spherules | `delta-front` | 12% more thrust for 15% less hover power. |
|  | Composite blades | `rotors-carbon` | 150 | 1 carbonate, 2 basalt sand, 1 impact glass | `polygons` | Glass and basalt fibres on magnesium hubs give 15% more thrust for 15% less hover power. |
| Body | Smooth fairing | `fairing-1` | 30 | 2 impact glass | `float-rock` | Cuts drag by 28%: a higher top speed for the same power. |
| Boost | Boost motors | `boost-1` | 40 | 1 pallasite | `meteorite` | Hold J or the right mouse button for 5 s of extra power. It drains the battery fast. |
| Wind control | Gust damper | `gyro-1` | 40 | 1 meteoric iron | `wall-strata` | A stabilising flywheel cuts wind drift by more than half. |
| Legs | Thicker legs | `legs-thick` | 18 | 1 basalt sand | `route-bend` | Raises the safe landing speed from 3 to 5 m/s. |
|  | Sturdy legs | `legs-1` | 35 | 1 meteoric iron | `rounded-pebbles` | Raises the safe landing speed to 7 m/s, and wide pads stop a sideways slide. |
| Radio | Bigger mast | `antenna-mast` | 15 | 1 impact glass | `spherule-patch` | Extends radio range by 1,250 m, so files can be sent from much further out. |
|  | Stronger transmitter | `antenna-power` | 70 | 1 magnetite sand | `gypsum-veins` | A new power converter triples file speed and keeps the link fast further out. |
| Percy's store | Sample rack | `rack-1` | 20 | 2 basalt sand | `butte-lookout` | Percy's store holds 16 units instead of 8. |

Stock pack 10 Wh, panel 14 W, Percy charge 10 W, radio 280 m. Every battery part together gives 28 Wh, every cell part 38 W, every charge part 40 W. The mast reaches 1530 m and covers the climb from the relay ridge, including the height difference. The 4 MB summit panorama takes under four game hours to send with the mast, under one with the transmitter fitted as well. With stock radio, descend to send.

**Models.** Every upgrade with something to bolt on has its own model, made by `scripts/generate-upgrades.py`: Ginny's in `ginny_parts.glb`, named by upgrade id and modelled where they sit, and the Sample rack's eight tubes on Percy's deck. `src/scene/upgradeParts.ts` fits them; panel parts hang on the solar panel and leg parts on the legs, so they break off together. The Long lens takes the Telephoto lens's place. Efficient and Composite blades are paint, the Dust-shedding coat is a sheen on the cells, and the Long-range scanner is only a program. Nothing may hang under the belly's charge socket.

Heavier loadouts raise the rotor speed needed to hover. The hands-off rotor limit stays at 90% until that is too little to hover, then rises just enough (`hoverRotorCap`). Full thrust stays the same.

A stock pack cruises about 1.15 km. Extra battery pack, Dense cells and Stronger motors cruise about 2 km (`upgrades.test.ts`).

## Required purchases on the main path

Resource scanner → Sample scoop → Drill sampler → Spectrometer → Winch → Landing light → Ground radar. Everything else is optional help.
