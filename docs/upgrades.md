# Upgrades

Updated Dec 30, 2026. Built upgrades are in `src/content/upgrades.json`. Rules and effects are in `src/game/upgrades.ts`. Materials: [resources.md](resources.md).

An upgrade costs Insight and usually a few units of **materials** from Percy's store, which the install uses up. Buying it changes the model and the stats. See [Writing for Ginny](copy.md) for workshop descriptions and price labels.

Upgrades help; they do not gate. Only true tools are required by missions: the scoop, the drill, the spectrometer, the winch, the landing light and the ground radar. On stock hardware the long flights are split by charging stops ([missions.md](missions.md)).

## Lines and levels

Each part is a **line** of one to three levels (`upgradeLines`), fitted in order. The workshop shows the next level of each line, with a dot for each level. There are 25 upgrades.

A level opens when its `after` mission is complete **and Percy has had at least one unit of each material it takes** (`materialsFound`), from a sample or a find of Percy's own. So Sturdy legs, the Gust damper and the Double sample box wait for the first meteoric iron, the Lithium-sulfur pack for the first sulfur, and Efficient blades for the olivine Percy finds at the crater. A material used up since still counts, so running short never hides an upgrade: its details say what to bring, how much is in the store, and how far the nearest patch is from Percy (only what to look for until Percy identifies it or while a mission asks for it). `after` is a mission that has to do with the upgrade: the one that finds its material, or shows why it helps. A **tool** the current mission needs does not wait for its `after`, only for its material.

The mission complete window shows what the mission opened. An offer that opens any other way comes as an update ("New in the workshop: …", `logOffers`). Older saves keep what they own; parts that no longer exist are paid back (`retiredParts`).

Walked along the live mission path by `src/game/upgradeOffers.test.ts`:

- **Not a trip after every mission.** Someone who buys all they can catches up with the workshop now and then, for at most a quarter of the walk.
- **Few at once.** One event opens at most 2. A few open a little later, with their first material. `after` never names an urgent event, except the Boost motors, whose metal only the meteorite brings.

**Balance.** All upgrades cost 1515 Insight and missions pay 1357. Samples pay the rest: 10 for a new material, 5 for each one after. Mission samples bring one unit of a material; most levels past the first take two, so the good parts need trips of their own. Every level has to be felt in flight or save a wait. A small percentage is not a level. Early parts are cheap (5–35), and the price follows how much a part helps.

**Downsides.** Every upgrade costs a little in flight: weight, and hover power for electronics that run in the air, drag or gust push for parts that stick out. All are small beside the gain, and the workshop lists them after it (`statChanges`). With every heavy part and stock blades, Ginny still lifts the heaviest load (`winchLoad.test.ts`).

## The next upgrade

`src/game/goal.ts`. Once the first patch of basalt sand is home, the map marks the nearest patch of what one upgrade still needs. A small pointer appears over the patch within 300 m. The workshop has the rest. It is a tool a coming mission needs, else the one nearest to done. The pointer and map skip unfamiliar materials and anything an open mission asks the player to find.

When Percy is driving and no mission is open, the mission card reads **Free flying** and suggests the material to collect.

## Tools come first

The game rules refuse these, not only the window (`buyCheck`):

- While the current mission needs a tool that is not fitted, nothing else is for sale. The workshop says which tool, and lists it first.
- A buy that would leave too little Insight for a coming tool (counting what the missions before it pay), or use up its material, is refused with "Save up for the …". This counts tools on offer and any a mission within the next 3 needs (`workshopTuning.toolMissionsAhead`), even before they are on offer.

So the Drill sampler can always be bought with the Insight Martian blueberries pays (30).

In sandbox mode every upgrade on offer is free: no Insight, no materials, and nothing waits for a tool (`freeUpgrades`). What is on offer still follows the missions.

## Installing

Percy's arm takes `campaignTuning.installSeconds` of real time at the normal clock, counted from when its tool reaches Ginny; no fast-forward and no skip. The workshop window stays open and shows the progress. One more part can be picked meanwhile; it goes on when the arm is free, and is paid for then. On the arm, the gripper that takes samples brings the part itself over, in small if it is a big one, and always comes in on the side of Ginny that faces Percy. The part leaves its fingers and goes round to its place; leg and rotor parts stay in the fingers until they are on. A welding torch, on a bracket well to one side of the gripper with a bent head, then works round the joints in short bursts and draws back, and the gripper lets go. On the legs the arm does the two nearest. Where the tools go is worked out in `src/game/installWork.ts`; the numbers are `installTuning` and `welderTuning` in `src/config/rover.ts`.

**Software** (`software` in `upgrades.json`; the Long-range scanner is the only one) goes over the radio instead: `campaignTuning.uploadSeconds`, about as long as a part with the arm's reach. The arm stays put and Percy keeps driving.

**The window.** Three tabs: Upgrades, Resources and Ginny (the numbers, equipment and fitted lines, only to read). Upgrades is one list with the picked upgrade's details beside it: before-and-after numbers, cost, and where to find what is missing. Ready to fit is on top, in the order it had when the window opened. Below it, Still to collect for: the rest, the nearest to done first (`src/game/workshopShelves.ts`). The bottom bar shows what the arm is doing, or the solar panel's dust and the offer to clean it.

It works the same on both devices (`src/scene/windowControls.ts`), as do the Resources window and the mission log: up and down pick a row, and every action has a button of its own, printed on it. Nothing needs a highlight moved to it.

| | Keyboard | Gamepad |
| --- | --- | --- |
| Pick | ↑ ↓ or W S, or click | D-pad or left stick |
| Install, or cancel the one waiting | Enter | ✕ |
| Clean the panel on Ginny | C | △ |
| Discard one unit (Resources) | F | □ |
| Change tab | Q E | L1 R1 |
| Scroll the details | Mouse wheel | Right stick |
| Close | Esc | ○ |

A battery part comes charged: its watt-hours are added to the charge when it is fitted.

## Rules

- **Most levels stack.** Battery parts add watt-hours; mass is the brake. Cell parts add panel peak, the Charge converter adds Percy charge rate. Rotor levels multiply.
- **Highest wins** for targets: zoom (stock 1×, 4× with the Telephoto lens), scanner range, landing speed and the sample box. Ginny carries 1 sample, 2 with the Bigger sample box, 4 with the Double.
- **Thrust keeps up with weight.** Efficient blades add 22% and come at the butte. A typical early loadout stays above stock thrust to weight.

## Legs

Stock legs break at a 3 m/s vertical touchdown (`flightTuning.hardLandingSpeed`). **Sturdy legs** raise it to 7 m/s, add strong damping, and their wide pads take 85% of the horizontal speed on the first touch and stop what is left within centimetres. Damped legs kill the bounce and the slide but leave Ginny free to rock down flat: with a foot down and no power held the rotor eases off, so a landing at an angle is level in under a second. The airframe's break-up speed rises with the legs, so they stay the weak point. The altitude readout turns orange low down when sinking faster than 70% of the fitted legs' speed (`legTuning`). There is no separate safe-touchdown speed: any landing under the limit is fine. In assisted flight every leg is steadied against tipping over with a foot down (`legTuning.assistedTipDamping`), and after a firm touchdown with no power held the rotor eases off, so a bounce or a little drift does not end on its side.

## Resource scanner

**G** works from any view. The black boulder calibrates the magnetometer. Within 25 m, including height, it can flag unnamed magnetic deposits. A requested mission sample still gets priority. A ring sweeps out from Ginny. The scanner looks for [materials Percy has noticed or identified](missions.md#discovering-a-material) with samples left. Clues appear as **Unknown deposit** with a faint neutral dotted outline and tick. Known materials get a name, a coloured outline and tick, and a compass ring in the same colour. Unknown deposits get a grey ring.

Highlights and compass rings last 30 s. The nearest match for an open mission, or the nearest hit if there is no match, is the one named beside the compass. The map marks this patch only if known. **T** in the onboard camera [tags a deposit](resources.md#resources-window-and-tagging) to keep it highlighted and on the compass after the scan fades. A live label works even beyond camera range.

Each material has a bright **scan colour** of its own (`scanColour` in `materials.json`), since the real colours of the dark sands are nearly the same; the Resources window shows it beside the name. The update counts the finds by material. It recharges for 8 s. Hills, crater walls and the roof of the lava tube hide what is behind them, so a scan from higher up finds more. The Resource scanner reaches 100 m, the Long-range scanner 200 m. Pair it with the Spectrometer to detect unknown patches even before a clue.

The player is told how it works by an update when it is fitted (`howTo`), its workshop card, and a line on the HUD that stays while a scanner is fitted: G Scan, grayed out while it recharges. Rules in `src/game/scanner.ts`, tuning in `scannerTuning` (`src/config/exploration.ts`), the scene in `src/scene/ResourceScanner.tsx`. The Long-range scanner also outlines known deposits in the drone camera, in the same colours (`mineralFilter`). The Resource scanner is fitted in a mission of its own just before the first sample mission, at a price the first missions cover along with the scoop, because sample missions name no patch.

## Boost motors

Hold **J**, the right mouse button or the gamepad's left stick pressed in for up to 5 real seconds of extra power (`src/game/boost.ts`, tuning in `src/config/boost.ts`). Thrust goes up 40%, the rotors answer faster, and assisted flight leans further, so Ginny climbs hard or gathers speed. It drains the battery well beyond what the thrust alone costs. After a full burst the motors cool for 15 s, and the HUD line under the scanner's shows what is left. They cost one pallasite, the only one in the game.

## The gift

What Ginny comes back from the vent with (`src/config/gift.ts`): far more speed, thrust, battery, solar power, radio range, zoom and scanner range, much stronger legs, and paint that glows green (`src/scene/giftGlow.ts`). It is owned like an upgrade under the id `gift`, on top of whatever is fitted, but the workshop never lists it. A game finished before the gift existed gets it on loading.

## Built list

| Line | Upgrade | id | Cost | Materials | Opens after | Downsides | What the card says |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Sampling tools | Sample scoop | `scoop-1` | 10 |  | start | 10 g | Land and press F to scoop loose material. Land on Percy's pad to unload. |
|  | Drill sampler | `sampler-1` | 30 | 1 hematite spherules | `martian-blueberries` | 30 g | Drills rock and ice, landed or from a low hover. |
| Sample box | Bigger sample box | `sample-box-1` | 20 |  | `rounded-pebbles` | 5 g | Carries 2 samples each trip. |
|  | Double sample box | `sample-box-2` | 45 | 1 basalt sand, 1 meteoric iron | `the-canyon-mouth` | 10 g, 2% more drag | Carries 4 samples each trip. |
| Scanner | Resource scanner | `scanner-1` | 5 |  | `lines-in-the-sand` | 5 g | Press G to scan within 100 m. Follow Percy's clues to unknown deposits. Known materials show their names and colours. |
|  | Long-range scanner | `scanner-2` | 40 |  | `the-lakes-edge` | 2% more hover power | Scan 200 m. With the spectrometer fitted, spot unfamiliar deposits without waiting for a clue. The stronger signal draws a little power. |
| Camera | Telephoto lens | `camera-tele` | 15 | 1 impact glass | `black-beads` | 5 g | Zooms to 4×, so mission photos count from 4 times as far away. |
| Spectrometer | Spectrometer | `spectrometer` | 45 |  | `the-oldest-mud` | 20 g | Reads what a rock is made of: land beside it and press P. |
| Light | Landing light | `light-1` | 40 | 1 opal | `percy-on-the-ramp` | 10 g | Press L to light the ground. Needed in caves and at night. |
| Radar | Ground radar | `radar-1` | 80 |  | `the-hot-springs` | 30 g | The radar switches on automatically when Ginny flies low and slow. Ice shows as a bright band and hollows as dark arches. |
| Winch | Winch | `winch-1` | 35 | 1 magnetite sand | `dark-dunes` | 15 g | Hold B to lower a load on a 12 m line. Let go to wind it in. |
| Battery | Extra battery pack | `battery-pack` | 25 | 2 basalt sand | `black-sand` | 15 g | Adds 5 Wh, half as much again as the stock battery. A basalt fibre case holds spare cells from Earth. |
|  | Lithium-sulfur pack | `battery-solid` | 260 | 2 sulfur, 1 water ice | `under-the-skylights` | 40 g | Adds 10 Wh. Percy uses purified water to coat the electrodes and dries them before assembly. |
| Solar panel | Wider cells | `solar-wide` | 35 | 2 impact glass | `black-beads` | 8 g, 4% more drag, 5% more gust push | Adds 8 W of solar power, for charging far from Percy. Percy packed spare cells, and impact glass makes their cover. The bigger panel catches more air. |
|  | Layered cells | `solar-tandem` | 150 | 2 opal | `the-hot-springs` | 10 g | Silica protects stacked cells from Earth. Adds 16 W for three times the stock panel power with Wider cells. |
| Pad charger | Charge converter | `charge-converter` | 80 | 2 magnetite sand, 1 clay | `the-old-delta` | 10 g | Percy charges Ginny four times as fast on the pad. |
| Rotors | Efficient blades | `rotors-1` | 50 | 1 basalt sand, 1 olivine sand | `the-view-from-the-butte` | 15 g | Polished basalt composite blades, set steeper, give 22% more thrust and cut hover power by 18%. |
|  | Stronger motors | `rotors-motors` | 100 | 2 magnetite sand, 1 hematite spherules | `a-way-up` | 30 g | 12% more thrust for 15% less hover power, for a little more weight. |
|  | Composite blades | `rotors-carbon` | 210 | 1 carbonate, 2 basalt sand, 1 impact glass | `green-sand` | 10 g, 8% more gust push | Glass and basalt fibres on magnesium hubs give 15% more thrust for 15% less hover power. The broad blades catch more wind. |
| Boost | Boost motors | `boost-1` | 80 | 1 pallasite | `a-new-crater` | 20 g | Hold J or the right mouse button for 5 s of extra power. It drains the battery fast. |
| Body | Smooth fairing | `fairing-1` | 25 | 2 basalt sand | `scout-percys-path` | 10 g | Cuts drag by 28%: a higher top speed for the same power. The thin shell is woven from basalt fibre. |
| Wind control | Gust damper | `gyro-1` | 35 | 1 meteoric iron | `the-crater-wall` | 20 g, 3% more hover power | A spinning flywheel takes more than half the push out of a gust. Its motor draws a little power. |
| Legs | Sturdy legs | `legs-1` | 30 | 1 meteoric iron | `the-black-boulder` | 25 g, 4% more drag | Raises the safe landing speed from 3 to 7 m/s, and wide pads stop a sideways slide. |
| Radio | Bigger mast | `antenna-mast` | 20 | 1 impact glass | `the-view-from-the-butte` | 10 g, 3% more drag | Extends radio range by 1,250 m, so files can be sent from much further out. |
|  | Stronger transmitter | `antenna-power` | 50 | 1 magnetite sand | `the-river-layer-by-layer` | 10 g, 2% more hover power | Triples file speed and keeps the link fast further out. It draws a little power in flight. |

Stock pack 10 Wh, panel 14 W, Percy charge 10 W, radio 280 m. Both battery parts together give 25 Wh, both cell parts 38 W, the Charge converter 40 W. The three ways to charge faster are spread out: Wider cells on the flats, the Charge converter at the delta, Layered cells at the hot springs. The mast reaches 1530 m and covers the climb from the relay ridge, including the height difference. The 4 MB summit panorama takes under four game hours to send with the mast, under one with the transmitter fitted as well. With stock radio, descend to send.

**Models.** Every upgrade with something to bolt on has its own model, made by `scripts/generate-upgrades.py`: Ginny's in `ginny_parts.glb`, named by upgrade id and modelled where they sit. `src/scene/upgradeParts.ts` fits them; panel parts hang on the solar panel and leg parts on the legs, so they break off together. Efficient blades use the pitch links modelled as `blade-pitch`. Composite blades are paint, and the Long-range scanner is only a program. Nothing may hang under the belly's charge socket.

Heavier loadouts raise the rotor speed needed to hover. The hands-off rotor limit stays at 90% until that is too little to hover, then rises just enough (`hoverRotorCap`). Full thrust stays the same.

A stock pack cruises about 1.15 km. Extra battery pack and Efficient blades cruise about 2 km (`upgrades.test.ts`).

## Required purchases on the main path

Resource scanner → Sample scoop → Drill sampler → Spectrometer → Winch → Landing light → Ground radar. Everything else is optional help.
