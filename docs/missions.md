# Missions

Updated Dec 18, 2026. Rules and every mission, by stop. Built missions are in `src/content/missions.json` (ids below), logic in `src/game/mission.ts`, site positions in `src/config/sites.ts`, urgent events in `src/config/urgent.ts`. Places: [map.md](map.md). What each finding means: [story.md](story.md). Rover schedule: [percy.md](percy.md).

## Rules (built unless marked)

- Every available mission is on the board; switch any time, in the air or on the ground. No accept step. Required missions are listed first, with an accent rule; missions not yet opened are tagged New. The shutter tries the picked mission first, then any other on offer; a picture counts for the first it fits, silently (the checklist ticks). A picture that fits nothing says why only when Ginny was lining up a shot, and names the mission of the shot nearest her (`nearestRefusal`). Each mission keeps its own pictures.
- The card shows a short briefing (one or two sentences; the objective replaces it after the first shot) and a checklist of step titles with a live readout beside the current one: what is left to do (distance, height, "Land", "C", "P"), nothing more. No step descriptions: a rule the readout cannot show goes in the step title (height bands are added automatically). "Take off" ticks only for a flight since the mission opened. A mission whose pictures all count from Percy's pad (`fromPad`, only Check on Percy) has no "Take off" step, and its send step reads "Send it to Percy", not "Land in radio range".
- A mission that completes holds on the board as **Mission complete** for `presentation.completeHoldMs` (3.5 s) before what it opened shows; its Insight flies from the card to the counter top left, which counts it in on arrival.
- Finished and expired missions fold into the **Mission log** under the board; each opens to its briefing.
- **Updates wait to be read.** The board, the HUD and the checklist show progress, so updates are few: awards, Percy reaching a stop or setting off, new upgrades on offer, analysis results, finds and the science team's messages. Nothing the player clearly just did themselves (an upgrade bought, a sample handed over, one step of a mission) gets an update. Each shows bottom left until dismissed (× or X, oldest first; "Dismiss all" for a pile) or for `updateTuning.expireSeconds` (20 s) on screen, and every one stays in **Menu · Log** with its sol and time (`log` in the campaign, saved; `logNotice` files each new notice). A key press that did nothing ("Land first", "too far") gets a short **hint** bottom centre instead: it fades after a few seconds and is not logged.
- A mission has one or more **shots**, optionally **ordered**. Photos use the drone camera (C, then P; mouse tilts it).
- Each picture becomes a file queued for Percy. The link runs only on the ground with the rotors stopped, in radio range. The panel does not charge while the rotors turn either. The switch list says "Sending" only while the link is really running, "To send" otherwise, and "In progress" for a mission under way.
- A mission completes when all its files reach Percy, or, for sample missions, when Percy's **analysis** returns as well. Insight is paid then, the same however long it took: there is no reward for speed. Extra Insight comes from optional missions.
- **Optional missions expire** so they do not pile up: one still untouched `lifeSols` after it opened (default `missionTuning.optionalLifeSols`, 1.5 sols), or one not finished once Percy has moved `lifeStops` stops past where it was offered (default 1), goes to the Mission log as expired. The card shows the time left. Required missions never expire.
- **Available** when Percy has reached the mission's stop, its required missions are complete, and its upgrades are owned.
- **A few missions at a time.** Every mission whose stop, requirements and upgrades are met is on the board, with no limit, but content chains most of a stop's missions (`requires`) so only two or three are open at once, fewest early on. Follow-ups open the moment what they need is done (`refreshMissions` in `src/game/campaign.ts`). Nothing waits on Earth. In the fiction, the team plans each stop ahead, contingencies included, and uplinks it while Percy drives. The light-time delay is never shown. The only planned waits are Percy's analyses, which the player sleeps through while charging. New missions appear on the board tagged New; no notice.
- **Required** missions are on the main path: they are a stop's departure missions or lead to them. **Optional** missions pay Insight and story colour; no stop waits on them. Every mission states `required` in the JSON and the board tags it Required or Optional; each stop's departure list is `src/config/departures.ts`.
- The only in-world marker is a thin dotted circle: around the area to land in for landings and samples, or one round the subject of a picture (half its size, at least `markerTuning.subjectRingMetres`). Pictures of Percy get none. The circle is draped on the drawn 1 m ground, so it follows slopes. Briefings give a landmark, a distance and a compass direction from the pad or Percy's stop.

### Urgent missions

Things that happen on Percy's drive and want Ginny now: Percy needs help, or something worth seeing will not last. Built: the rescue Stuck on the Stair (stop 6) and the fleeting Dust devil (stop 3). Planned: the storm front (below).

- **Fixed points, not random.** Each is an event at a set place on a leg (`urgentEvents` in `src/config/urgent.ts`: a leg plus a site whose nearest route point it takes, or a fraction of the leg), like Percy's finds. Reaching it makes a find (`src/content/finds.json`), and the urgent mission lists that find in `finds`. Percy only drives inside the daytime drive window, so events always fire by day, and Ginny is usually near Percy when they happen. The places make sense (Percy sinks in the loose talus on the steep ramp, not on flat silt), and the headless playthrough meets them like any other find.
- **No interruption.** The player's picked mission stays picked. The find's text is the update (Percy calling for help), and the mission is pinned at the top of the board with an **Urgent** tag and its own colour (`--ui-urgent`), rescues first. The player switches when ready. The shutter tries the picked mission first, then urgent ones, then the rest, so a picture that fits a rescue and another mission (Percy on the Stair) counts for the rescue.
- **A sleep wakes** when an urgent mission opens (`sleepStep`), so a fleeting event is not slept through.
- **Rescues (Percy needs help)** have no timer: Percy waits. Percy stops at the event (`RoverState.stuck`, set by `simulateRover`) and does not drive, turn toward Ginny or show any drive estimate until every rescue its find opened is complete; then `freeRover` lets it go ("Percy is free. It drives on."). The urgency comes from the story stopping. A timer would mostly punish a player who happened to be mid-charge 2 km away. Rescues are `required`, pay **no Insight** (Percy moving again is the reward; any science comes from a follow-up, as with the silica), and never expire. They are not departure missions: Percy is out on a leg.
- **Fleeting events (opportunities)** are optional and pay Insight. They have a short real timer: `lifeSols` of a few game hours (0.1 sol ≈ 2.4 h, about 7 real minutes at 20×), counted from when the event opened them, **started or not**. Unless every shot is in by then, they go to the Mission log as expired like any optional mission. The card shows "Gone in …". There is no reward for speed: `bonusSols` was dropped, and Insight is the same however long the event took.
- In the JSON: `"urgent": "rescue"` (needs `required: true`, `insight: 0`, `finds`) or `"urgent": "fleeting"` (needs `required: false`, `lifeSols`, `finds`). Content tests check that every event's find opens an urgent mission at that leg's stop, with no `requires`.

| Event | Kind | Where | Mission | Status |
| --- | --- | --- | --- | --- |
| Stuck on the Stair | Rescue | Leg 6, the route point nearest Stair middle | `stuck-stair` | Built |
| Dust devil | Fleeting | Leg 3 (Quarry rim → Stillwater), 70% along | `dust-devil` | Built |
| Storm front | Fleeting | Before Sinter's long exposed flights (stop 7 or 8) | `storm-front` | Planned |

**Dust devil** (`src/game/dustDevil.ts`, tuning `dustDevilTuning`). A column that forms near Percy when the event fires and drifts across its track behind it over the mission's life, wandering a little; it builds up and breaks up over the first and last 6%. It is a pure function of the clock and the mission's `availableAt`, so a reload or a sleep lands on the same devil. Up to `reach` (120 m) it adds a swirl with some inflow to the breeze, peaking at 24 m/s at the core's edge and pushing four times harder than the breeze. That is felt, and it has to be flown against. In the air inside the core (7 m) Ginny is torn apart (crash cause `wind`; not in the sandbox). Pictures frame it with `"frame": "dust-devil"`. The graphic is a placeholder: two spinning, see-through cones of streaked dust (`src/scene/DustDevil.tsx`).

**Storm front (planned).** This is the first storm forecast (plan item 5, `src/content/storms.json`). As a fleeting event, the forecast comes in on a leg, the team asks for the front photographed from height, and then Ginny must land at Percy before it arrives. To build: a storm in `storms.json` with an arrival time; a frame for the front (a moving wall like the devil, far off and wide); a final arrive shot at Percy that must land before the front does (an `arrive` shot with a deadline, or `lifeSols` set to the arrival); and, when it hits, `campaignTuning.weather` dropping the panel's charge, plus wind and dust for Ginny if she is still out.

### Shot conditions

| Condition | Meaning | Status |
| --- | --- | --- |
| `site` + `radius` | Within a horizontal radius of a named site, or of the rover: landings, samples, readings and photos with no subject (`"frame": "none"`). The onboard camera's zoom scales the radius of photos taken in the air, and the reach of framed ones (below) | Built |
| `minAgl` / `maxAgl` | Height band above the ground | Built |
| `landed` | Taken on the ground after a clean landing; not from Percy's deck pad | Built |
| `frame` | Subject within 21° of the middle of the view (more for a big subject close up: up to half its angular radius outside), judged as it looks on screen, so zooming in narrows it. Air photos with a site frame that site by default (`"frame": "none"` turns it off, for walls shot at set heights); `"rover"` frames Percy. The site's subject point is `subjectHeight` above its ground (default `missionTuning.subjectHeight`) | Built |
| reach, close-up or whole | A framed picture has **no zone to stand in**. It counts from anywhere the subject is in frame, in sight (the ground does not rise across the line to it) and within reach: `missionTuning.reachMetres` base + per-size × the subject's size (`siteSize` in `src/config/sites.ts`; Percy 3 m), or the shot's `maxRange`, times zoom^0.25 (`zoomReachScale` in `src/game/zoom.ts`: 1.19× at the stock 2×, 1.41× at Camera II's 4×). Close up (within 4 m + its size) or far enough back to fit it all in (1.07 × its size × the zoom) both count; `"whole": true` takes only the latter (the pedestal crater, the Temple cap, First Light). A picture of Percy with a `site` and `radius` (Percy on the Stair) needs Percy within that radius of the site | Built |
| `standOff` | With a framed site: the camera stays at least this far from the centre of every solid rock at the site (Ventifacts, 5 m) | Built |
| `overhead` | With a frame, looking down at least 50° | Built |
| `arrive` | No picture: landing inside the circle completes the shot, no file | Built |
| `climb` | With `arrive`: the flight that ends in the landing must first reach this height (`peakAgl`, reset on the ground). With no site it lands anywhere | Built |
| `roverWorking` | Percy is at a science stop with its arm on a rock | Built |
| `roverDriving` | A picture of Percy while it is rolling along its route | Built |
| `orLanded` | An air photo that also counts taken on the ground | Built |
| `fromPad` | A landed picture that also counts sitting on Percy's deck pad (other landed shots refuse the pad: "Hop down off Percy's pad"). A mission of only these needs no flight (Check on Percy) | Built |
| `sample` | In the circle, landed or hovering with her feet under `missionTuning.sampleReachAgl` (0.6 m): **F** slides Ginny's telescoping side arm out to the ground: the Sample scoop takes only loose or soft material (grains, pebbles, sediment); rock and ice need the Drill sampler. No file. Carried until Ginny lands on Percy's pad, stops the rotors and presses **F** to open the sample box; the arm takes it if Percy's store has room and the analysis runs `minutes` (5–60 game minutes). The sample adds a unit of its `material` to the store. Refused with full hands or without the tool. F away from any mission sample takes a resource deposit's instead ([upgrades.md](upgrades.md#materials)) | Built |
| `instrument` | A reading instead of a photo, taken with P (file is a "reading"). Needs the instrument. Spectrometer readings are `landed`; radar passes are flown | Built |
| `night` | Sun at or below the horizon. Ordinary photos are allowed at night too | Built |
| `light` | Landing light fitted and switched on (L) | Built |
| `side` | With `"frame": "rover"`: which side of Percy the camera stands on, relative to its heading: `front`, `front-left`, `left`, `rear-left`, `rear`, `rear-right`, `right`, `front-right`, each ±35° (`framing.sideHalfAngle`). It judges where the camera is, not where it looks; directly over Percy (within 1.5 m) is no side. The board's readout says "Go to front left". Rescues use it for their set views | Built |
| `"frame": "dust-devil"` | The dust devil in the picture while it lasts (reach, close-up or whole as usual; size 20 m, framed 25 m up). Refused once it has broken up | Built |

### Night and cold

- At night the ground is dark and photos come out black without the **landing light** (L toggles it once fitted; it lights the ground ahead and below). Below about -4° sun a picture without it keeps only faint starlight; with it, the lit middle of the frame shows. Flying at night is allowed; nothing charges until sunrise.
- Parked at night (sun below the horizon, rotors stopped), the battery spends a little on heating, like the real Ingenuity: `heatingTuning` in `src/config/power.ts`. A night is about 11.9 h; the lake floor costs about 0.8 Wh, so a full 10 Wh pack wakes near 92%. It scales with ground height from +350 m to three times that at +1000 m, so a ledge night costs about 2.5 Wh (a full Battery III, 23 Wh, wakes near 89%). The Battery heater halves it. The HUD's charge line names the heater and its draw whenever it runs. Never a failure: the pack clamps at empty and the panel charges it after sunrise.
- Parked on Percy's pad, Percy's RTG tops Ginny up (`percyChargeWatts`), day or night. Night missions are waited for on the fast clock: the sleep prompt only offers the morning.

## Playtime budget

| Stops | Area | Required | Optional | Required min | Optional min |
| --- | --- | --- | --- | --- | --- |
| 0–1 | Silt Flats | 5 | 5 | 14 | 15 |
| 2 | Knolls | 2 | 2 | 12 | 6 |
| 3 | Quarry | 2 | 3 | 18 | 9 |
| 4–5 | Stillwater, Kite Butte | 3 | 3 | 20 | 8 |
| 6–7 | Inlet Vallis | 6 | 5 | 44 | 12 |
| 8 | Sinter | 2 | 2 | 12 | 5 |
| 9 | Umbra | 4 | 2 | 20 | 5 |
| 10 | Foothills, Cinder Mons | 2 | 2 | 40 | 5 |
| | **Total** | **26** | **23** | **~3 h** | **~1 h** |

Real minutes awake, including reading, retries and charging stops (a minute or two each at 20×), not time skipped asleep. Aim for about one sol per area.

**Insight rule** (checked in `src/content/content.test.ts`): base Insight from required missions at stops 0..N pays for every required upgrade needed at stops 0..N+1. Required base Insight by stop: 60, 55, 60, 95, 60, 110, 245, 90, 140, 290, 120. A second check: each sample tool (scoop at stop 1, drill at stop 3) is affordable when first needed even if the player bought every upgrade offered at earlier stops. A third, the **softlock guard**: arriving at any stop with 0 Insight and an empty store, the player can afford the upgrades that stop's required missions need from the deposits within `storeTuning.reachMetres` (550 m) of it (first analyses pay 10 Insight each) plus that stop's required missions that do not need them. Required upgrades are only tools: scoop, drill, spectrometer, landing light, ground radar; no mission needs a battery, rotor or antenna upgrade.

## Stop 0: Landing pad (built)

Percy is parked beside the landing pad, and Ginny starts on its deck pad ([percy.md](percy.md#deck-pad)). Teaches the camera first, from where Ginny sits on the pad with no flight, then a 5 m hop, landing on a mark among the rocks, low flight and dust.

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Check on Percy | `test-flight` | R | Percy in the picture from where Ginny sits on its deck pad (`fromPad`): is it in good shape after landing? **No flight at all**: no take-off step, and the briefing and checklist never ask her to take off or land in radio range; the file sends where she sits | | 15 |
| Five-metre hop | `five-metre-hop` | R | Climb to 5 m, then land anywhere, Percy's pad included (arrive) | Check on Percy | 10 |
| Land on the mark | `first-hop` | R | Land within 3 m of the mark 46 m north (arrive). Rocks scatter there like anywhere else | Five-metre hop | 15 |
| Ventifacts | `ventifacts` | R | The biggest cluster of the wind-cut rocks dotted round the pad, 85 m north-east, in the picture, under 10 m up and at least 5 m from the rocks. Panel dust builds | Land on the mark | 20 |
| Percy on the move | `percy-on-the-move` | O | Percy in the picture while it drives (`roverDriving`). Expires two stops on | Five-metre hop | 20 |
| Dust-devil tracks | `dust-devil-tracks` | O | Three shots along the tracks west, each track in the picture, in order | Ventifacts | 26 |

**Departs** when Check on Percy and Five-metre hop are done; Land on the mark and Ventifacts stay open as it drives off. Only the Sample scoop on offer.

## Stop 1: Silt Flats (built)

About 530 m north-west of the pad, on the way to the Knolls and about 285 m short of them, between a hummock and the pedestal crater; the spherule hummock, pedestal crater and float rock sit around it. Briefings use `{dist:…}`/`{dir:…}` templates, so their directions follow the map. Teaches tight landings, the first sample and hand-over, and land-sleep-continue (optional).

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Spherule patch | `spherule-patch` | R | Sample only: within 4 m of the biggest of the dark stains, 65 m from Percy beside a hummock, scoop the loose grains (F), landed or hovering low. Analysis (15 min): impact glass from the big crater to the west | Stop 1, Sample scoop | 25 |
| Float rock | `float-rock` | R | Picture only: the lone dark boulder 190 m from the stop in the picture, landed or in the air (`orLanded`). Too hard for the scoop | Spherule patch | 30 |
| Pedestal crater | `pedestal-crater` | O | Whole crater in the picture from above (whole), 150 m from the stop | Spherule patch | 33 |
| Secondary chain | `secondary-chain` | O | Two chain craters in the picture, in order: the third from the east (about 400 m, past stock radio range) and the westmost (about 530 m, past Antenna I's range; out and back is more than one charge). The briefing says in a sentence what made them and to recharge out there | Float rock | 50 |

**Departs** when Spherule patch and Float rock are done. Battery I on offer; it uses basalt sand, so the first thing the scoop fetches after the spherules may be a sand drift.

## Stop 2: Knolls

Teaches landing on high ground and slopes. First water evidence.

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Rounded pebbles | `rounded-pebbles` | R | Opened by Percy's find on the leg. Photograph the pebble bed on two knoll flanks, then land on a knoll top and scoop loose pebbles. Analysis: river-rounded; a river flowed here | Find `pebbles` | 35 |
| Why the route bends | `route-bend` | R | **Scout.** Photograph the fracture pavement on the straight line west toward Quarry, its edge, and the rim track the route bends onto, three shots in order, each in the picture. All three lie along Percy's next leg | Rounded pebbles | 25 |
| Island tops | `island-tops` | O | Land on three knoll summits (arrive), any order | Rounded pebbles | 38 |
| Boulder tracks | `boulder-tracks` | O | Two shots along boulder tracks on a knoll slope | Why the route bends | 26 |

The pebble beds, the knoll top and the boulder track have placeholder stones (`siteScatters` in `src/config/sites.ts`) until they get models.

**Departs** when Rounded pebbles and Why the route bends are done; slow rough leg. Antenna I, Sturdy legs and the Sample rack on offer.

## Stop 3: Quarry rim

Teaches descending into a bowl, climbing out, and holding a precise height.

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Wall strata | `wall-strata` | R | The east wall at three heights, in order. The team holds off naming them until Stillwater | Stop 3 | 35 |
| Quarry floor | `quarry-floor` | R | About 420 m out and 68 m down: land on the floor's east side, drill a sample, charge in the sun, climb out. Analysis: thin layers of fine mud that settle only in still water | Wall strata, Drill sampler | 60 |
| Lobate ejecta | `lobate-ejecta` | O | Two overhead shots of the south-east ejecta lobes | Wall strata | 38 |
| The pit | `quarry-pit` | O | Return mission: photograph inside the 30 m pit on the floor with the light on | Landing light | 50 |
| Dust devil | `dust-devil` | O | **Urgent, fleeting.** Opened by the dust-devil event on the leg to Stillwater. Two pictures of the dust devil before it breaks up (about 7 real minutes): the whole column (within 220 m), then close in, under 15 m up, within 70 m. Fierce wind near it, and its core destroys Ginny. Expires two stops on | Find `dust-devil` | 40 |

**Departs** when Wall strata and Quarry floor are done. Battery II, Drill sampler, Efficient blades and Dust-shedding coat on offer.

## Stop 4: Stillwater shore

Teaches the spectrometer, telling two benches apart, and the first storm forecast.

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Two benches | `two-benches` | R | Spectrometer readings landed on the lower (+14 m) and upper (+18 m) benches. Clay below, carbonate above. The science team names the lake; you landed on its deep floor | Spectrometer | 60 |
| Carbonate vein | `carbonate-vein` | O | Opened by Percy's find. Three shots following the vein along the bench, in order | Stop 4 | 45 |
| Ripple wavelength | `ripples` | O | Low hover in Slipface Hollow, 2–5 m up, two shots, then scoop the ripple sand. Analysis: basalt sand rich in magnetite, the material for both Charge links | Two benches, Sample scoop | 38 |
| Inverted channel | `inverted-channel` | O | Land on the ridge, drill the cemented capping rock | Two benches, Drill sampler | 45 |

**Departs** when Two benches is done. Spectrometer, Solar I and Charge link I on offer.

## Stop 5: Kite Butte

Teaches a set-piece photo from an exact position and heading, and a tight landing on a butte top.

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Foresets | `foresets` | R | The delta beds from a set spot, height and heading (framed) | Stop 5 | 50 |
| Butte-top mudstone | `butte-mudstone` | R | Land on the butte top, drill. Analysis: a weak organic signal that could still have come from meteorites | Foresets, Drill sampler | 60 |

**Departs** when both are done. Camera II, Rotors II and Long blades on offer.

## Stops 6–7: Inlet Vallis

The set piece. At least two flights through the canyon, charging on the Sunbar at midday. Percy cannot see into the canyon, so files wait. Percy drives the Stair and the South Rim to stop 7 while you fly, so flight two ends at Percy.

### Stop 6: Canyon mouth

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| The Gate | `the-gate` | R | The layered walls from inside, 15–40 m above the floor, within 60 m of the Gate marker. Fly back into sight of Percy to send | Stop 6 | 40 |
| The Stair | `stair-scout` | R | **Scout.** Three shots up the talus ramp, in order | The Gate | 35 |
| Canyon section | `canyon-section` | R | Land on the Sunbar (arrive), then the north wall at four heights in order. On a stock pack, stop at the Temple's foot to charge on the way. Files send at stop 7 or back at the mouth | The Gate | 80 |
| Alcove organics | `alcove-organics` | R | Land within 6 m of the alcove, photograph inside with the light on, drill. Analysis: organics buried fast, better kept and more varied than meteorite material | Canyon section, Landing light, Drill sampler | 90 |
| The Temple | `the-temple` | O | The butte's cap from overhead, then its foot from 3–15 m up, in order | The Gate | 62 |
| Fin Yard | `fin-yard` | O | Two shots along the yardangs, 10–30 m up | The Stair | 31 |
| Percy on the Stair | `percy-stair` | O | Drive-by: Percy on the ramp while it climbs, framed | The Stair | 38 |
| Night frost | `night-frost` | O | **Night.** After dark, photograph frost on the shaded floor with the light on, land on the Sunbar | Landing light | 75 |
| Stuck on the Stair | `stuck-stair` | R | **Urgent, rescue.** Opened when a wheel sinks into the talus half way up the Stair; Percy stops there until it is done. Three pictures of Percy, any order: the front-left wheel from its front left (under 6 m up, or landed), from behind, and from up the slope ahead (10 m up or higher). No Insight | Find `stuck-stair` | 0 |

**Departs** when The Gate and The Stair are done; slow rough leg. Canyon section is not a departure mission because its files usually reach Percy at stop 7. Gust damper, Landing light, Charge link II and the Multispectral filter on offer.

### Stop 7: Canyon head

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Threading the Narrows | `narrows` | R | Two shots in the slot, 5–30 m above the floor (the entrance, the dry fall from below), then land in the plunge pool and scoop. Climb about 205 m to Percy. Analysis: waterfall sediments | Canyon section | 90 |
| Meet Percy | `meet-percy` | O | Rendezvous: be landed at the marked spot on the plateau before Percy arrives on its drive to Sinter | Stop 7 | 38 |

**Departs** when Canyon section, Alcove organics and Threading the Narrows are done. Antenna II and Solar II on offer.

## Stop 8: Sinter Terrace

Long exposed flights; storms matter here.

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Sinter texture | `sinter-texture` | R | Close-up landed, then drill. Analysis: hot-spring silica with layering that on Earth is built by microbial mats | Stop 8 | 80 |
| The tone | `the-tone` | R | Opened by **Percy's find**: its microphone records a repeating tone. Land at three marked spots around Sinter so Ginny's radio can sample the interference. It is strongest to the east, over a suspected lava tube | Sinter texture | 60 |
| Two channels | `two-channels` | O | Overhead shots of the lava channel and Inlet Wash side by side | Sinter texture | 50 |
| Polygonal ground | `polygons` | O | Radar pass over the polygons: shallow ice | Ground radar | 62 |

**Departs** when both required missions are done. Battery III and Ground radar on offer.

## Stop 9: Umbra

Flying inside the tube between skylights, charging in their light. The night mission.

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| Warm skylights | `warm-skylights` | R | **Night.** Photograph First Light and Middle Eye after dark with the light on: they stay warm and breathe vapour. Land and wait for dawn | Landing light | 80 |
| Dim Eye | `dim-eye` | R | Fly the tube from Middle Eye to Dim Eye, radar pass, land in the skylight light, drill the ice. Analysis: ice with salts and traces of organics. The tone is clearer | Warm skylights, Ground radar, Drill sampler | 90 |
| The choke | `the-choke` | R | Fly on past Dim Eye to the collapse; photograph it and the flow marks. The tone carries on beyond; the tube drained from Cinder Mons | Dim Eye | 70 |
| Foothills scout | `foothills-scout` | R | **Scout.** Three shots of the a'a track toward the relay ridge | The choke | 50 |
| First Light | `first-light` | O | Scout the first skylight from its rim, overhead | Stop 9 | 43 |
| Percy in the a'a | `percy-aa` | O | Drive-by: Percy crossing the flow field, framed | Foothills scout | 38 |

**Departs** when Dim Eye, The choke and Foothills scout are done; slow rough leg. Battery heater on offer.

## Stop 10: Foothills and Cinder Mons

Percy parks on the relay ridge. The longest, hardest flying in the game.

| Mission | id | R/O | Shots | Needs | Insight |
| --- | --- | --- | --- | --- | --- |
| The climb | `the-climb` | R | Land on each ledge in order (arrive): Lava Bench, Spatter Cone rim, Collapse Shelf, Shoulder, summit rim. Sleep and charge on ledges between flights. No files, so no relay needed | | 120 |
| The source | `the-source` | R | Descend into the summit vent following the tone. Arrival plays the ending | The climb | — |
| Summit panorama | `summit-panorama` | O | A panorama landed on the summit rim, sent through Percy's relay from up there | The climb, Antenna II | 60 |
| Side cone | `side-cone` | O | Land on a side cone's rim in the foothills | Stop 10 | 50 |
