# Percy

Updated Dec 25, 2026. Percy is Perseverance: the rover Ginny works with. Built behaviour is in `src/config/rover.ts` and `src/game/rover.ts`; this doc marks what is **(target)**.

Goals: the player sees Percy **moving** for a fair share of the time they are awake (aim for 30–40% of waking daytime), Percy **finds things itself**, Percy **stores and analyses** what Ginny brings back, and Percy stays near the active mission so the player can use it as a landmark.

## Clock

- Awake, the game clock runs at `timeTuning.clockRate` (30×): a Mars minute is 2 s, daylight about 25 real minutes. Ginny's flight and her rotors' power draw stay in real seconds; the sun, Percy, charging, the radio and the lab run on the game clock. Sleep skips the rest (nights, mostly).
- The menu pauses everything. The workshop and the Resources window (R) do not hold the clock, and opening the workshop does not stop Percy.
- While Phobos crosses the sun, with that mission on the board, the clock eases down to 5× and back ([missions.md](missions.md#urgent-missions)).
- Percy drives only between 06:30 and 18:00 local time. Sleep-until-morning wakes 3 Mars minutes (6 real seconds) before 06:30, so Percy sets off just after Ginny is up, and is offered 3 Mars minutes after Percy has stopped at 18:00, a little before sunset (about 18:15). Night pauses driving and science.
- On-pace cruise is 0.75 m/s as seen on screen (`roverTuning.speed`). Pace follows the active mission's hold (`roverPaceTuning`); timed holds pace themselves (below). About 24 real minutes of drive window a sol, enough for about 1,060 m on pace.

## Driving

- **Timed holds (built, legs 0–2).** A mission with `holdAt` and `minutes` has Percy drive to its hold point (a fraction of the leg, or the nearest point to a site) and stop there, never past it. Percy aims to arrive at `timedLead` (0.8) of the mission's expected minutes after it opens, counting only drive-window time. Each step it sets speed from the gap left over the time left, less any science ahead, clamped to 0.35–1.9 m/s. Needing more than 1.0 m/s, it skips ordinary science; needing less than 0.35, it adds extra science stops. Finds always happen. An area's last mission holds at the next stop, so Percy pulls in about when the area is done. `src/game/pace.test.ts` checks an expected player waits about a minute at most, and a player at half the time under 2.5 minutes.
- **Mission hold (built).** Each mission has a place Percy should be while it is active, near enough to use as a landmark (`src/config/holds.ts`, keyed by mission id). Percy tracks how far ahead or behind that place it is.
  - **Ahead** (more than 80 m past the hold): drive at 0.45 m/s, and take extra science stops (`roverExtraScienceStops`) as well as the usual ones.
  - **Behind** (more than 80 m short of the hold, and that mission is already waiting on the board): drive at 0.95 m/s, and skip ordinary science stops. Finds still happen. Waiting on Percy is the worst case. Ordinary drives toward a hold whose mission is not open yet stay on pace, so the usual science still happens.
  - **On pace:** cruise at 0.75 m/s and the usual science stops.
- **Departure.** The first unfinished chain mission sets the destination. Its `stop` and `percyHold` in `missions.json` drive the plan. Percy leaves when the destination moves on, within its drive window. The route still has named parking places. Departure notices and the sleep prompt use the mission area.
- **Driving pictures.** For the ramp, Meet Percy and the a'a, Percy heads for the photo site and waits near the closest point on its track until the clip is in. It waits 40 m short of it (`roverTuning.photoWaitMetres`), and rolls on only while Ginny films it from within 150 m, so the clip shows Percy driving. When she stops, it stops. At night, or once it has gone as far as the site, it stands, and the clip still counts. With the clip in, it drives on into the loose rock and gets stuck, which opens the ramp rescue and holds it there. Dusty cameras holds it wherever the first storm left it. Sleep can skip the drive to a photo site and wakes for a rescue.
- **Daily drive (built).** Each leg is planned as about one sol. Percy drives up to a planned distance each sol, then parks ("Percy has parked for the sol") and goes on at 06:30. Science stops do not count against the distance. Built (`roverDailyDrive`): open ground 1,500 m a sol; rough scouted legs 1,000 m a sol; finish a leg rather than park within a quarter of a day's limit; the canyon leg is planned as two sols (`roverLegSols`). At 30× the drive window ends before the open-ground limit, and driven at on-pace speed the canyon leg takes three sols and the a'a leg two. Daily limits are the night-and-sol backstop; mission pace is the main control.
- **Scouting.** Rough stretches still need a scout flight: the butte toward the crater (Scout Percy's path: Percy stops well short of it, where both ways are still open, until both sides are photographed, then takes the clear north side), the a'a toward the foothills (Through the lava: Ginny finds the hollow ground with the radar). When those files reach Percy in the drive window, it rolls on. For the ramp Ginny sets two markers instead, and Percy steers by them.
- **One mission at a time.** Percy waits for every job in the area. If the next job needs a find, Percy makes it on the drive into that area or on arrival.
- **Yielding.** Percy stops short of Ginny when she is on the track ahead, low (built). It also never brings any part of itself nearer to her than `yieldClear` (0.75 m) while she stands beside it: it looks `yieldSweep` metres down its track for where a turn would swing a corner into her. Parked under it or on its folded deck, it stays put until she has gone. Never for her on its open pad, where she rides along (`yieldLimit` in `src/game/rover.ts`).
- **Canyon.** Percy cannot sit on the floor. Floor missions hold at the mouth (stop 6, canyon mouth) or on the rim (stop 7, canyon head) ([map.md](map.md#the-canyon)). Mouth: `the-gate`, `canyon-section`, `gypsum-veins`, `the-temple`. Rim: `alcove-organics`, `night-frost`, `narrows`.
- **Urgent.** Dust devil opens only while Ginny is landed and has not started the next mission. If the find happens in the air or after that mission has started, it waits until she is landed between missions. Stuck on the ramp may open mid-mission; Ginny can finish the current job first. Percy stays stuck until the rescue is done. Dusty cameras opens the same way once the first dust storm from the hills on has passed: Percy cannot see to drive until Ginny has blown its cameras clean. If it is stuck on the ramp or working a rock then, it finishes that first ([missions.md](missions.md#urgent-missions)).

## Deck pad

The pad stays folded, with nothing to land on and no hold by Percy, until the mission Land on the pad (`land-on-pad`) has opened (`padUnlocked`). After that:

Ginny lands on a thin round pad on Percy's rear deck (`roverPadTuning`: 1.98 m across, its top 1.9 m up, over the antennas and the RTG; set back and a little left of centre so her rotors keep about half a metre from the mast head). It folds away while she is far off and fans out as she comes back (`src/game/padDeploy.ts`, `padDeployTuning`). Folded, a short arm and a tube of about the same length lie stacked on the deck, joined at the far end and centred on the same line. To open, both rotate up to vertical, so the tube hangs along the arm from the joint; the tube swings up level; then a turntable spins the arm once round and the tube sweeps a full circle, fanning out the cloth behind it on twelve ribs. The cloth's dark rim runs 5 cm past the tube's cap, since a longer tube would fold into the RTG. Lights at four rib tips go green when it is open and Ginny is still in the air, and go dark once she has landed. It opens when she comes within 10 m and folds away once she is past 20 m (between the two it carries on with what it was doing). Distance is from the pad's centre in 3D, altitude included. Over it (a restart or a load) it is open at once. The mechanism is `public/models/deck_pad.glb`, built in Blender by `scripts/generate-pad.py` with Percy's own materials; the cloth is drawn in `src/scene/deckPad.ts`.

Open, the pad is a collision disc on Percy's body: its top lands like the ground (a hard or tilted landing crashes as anywhere), its sides and the rest of Percy stay solid. Folded, it is not there to land on: set down on the bare deck, Percy waits, and if the pad opens with her there it does not close on her but lifts her onto it (`padMayClose`). Parked or touching down on it she rides along: the physics moves her with every move and turn of the rover, legs, bumps and science stops included (`carry` in `src/game/physics.ts`, `src/game/roverPad.ts`). Lifting off she leaves it as she sits (no inherited speed). Takeoff does not stop Percy. Once she has gone past 10 m and comes back within 8 m, Percy eases to a stop (`stopRampSeconds`) and stays stopped until she lands or goes far enough for the pad to be put away. With her aboard it carries on with its drive and science. The game starts with her on the ground beside Percy.

**Guide light.** Low and slow, Ginny throws a green ring with a dot in its middle straight down, whatever her tilt, so the player can see whether she is over the pad (`guideLightTuning`, `src/scene/guideLight.ts`). It closes in as she sinks, to the width of her feet at touchdown. It is a real light, so it lies over the pad, Percy, rocks and slopes; the pad's shadow in it is worked out in its shader. It works over any ground, needs no upgrade or key, and is off in the onboard view so it is never in a picture. The landing light (L) is separate. Slow and within 8 m of the pad or the ground, the chase camera rises and leans down to keep the ring in the picture (`landingRoom`, the `landing*` numbers in `cameraTuning`); it stays level while she climbs or the player looks up.

Everything Ginny gets from Percy needs her **on the pad with the rotors stopped**: the charge, the hand-over, the workshop (E), panel cleaning and the save. Landed on the ground within `armRadius` (4.5 m), E or F only says "Land on Percy's pad." Hand-over needs no F: the arm takes the sample once she is parked with the rotors stopped ([resources.md](resources.md)).

Switches back to the old behaviour, kept in the code: `roverPadTuning.useFromPad: false` (use Percy landed within `armRadius` on the ground), `roverVisitTuning.holdForGinny: true` (waiting for Ginny) and `roverVisitTuning.comeOver: true` (coming over), described next.

- **Waiting for Ginny** (off: `holdForGinny`). Landed near Percy (`roverVisitTuning.radius`, 6 m), Ginny stops Percy where it is, driving or mid-science, and its mast watches her. It waits while she uses it (workshop, the arm's jobs, the few seconds after) or charges from it, and for `besideWaitSeconds` (30 real seconds) whenever she is not, before she calls it over or after she finishes; then it drives on or goes back to its rock, turning its head and easing off as after the workshop. Asleep beside it, it waits only while it charges her. The HUD counts the wait down ("Percy is waiting for you · drives on in 20 s").
- **Coming over** (off: `comeOver`). Only once she has opened the workshop, while it waits for her with the rotors stopped, Percy turns its nose to Ginny and drives up until she is `standoff` (2.8 m) ahead, so the robotic arm and the pad charger reach her from the front. Closer than `turnClear` it backs off before turning; it strays at most `maxOffset` from its route, and drives back onto it before it drives on (a sleep skips that drive). Going to her or leaving waits until the change has lasted `settleSeconds` (2.5 s), so spinning the rotors up and down leaves it sitting still; opening the workshop sends it at once. Turning in place, the corner wheels steer round its centre and every wheel rolls. Not at a science stop, where its arm is on the rock (`src/game/roverVisit.ts`).

## Wheel tracks

The route is planned as straight pieces, and Percy drives it with every corner rounded into a bend (`src/game/roundLine.ts`, `roverTuning.cornerReach`), always facing the way it is going. Only the turn out of its parked pose by the pad is made nearly on the spot. Distances are still measured along the straight pieces, so how much is rounded can change without moving a stop or a save.

Percy leaves two ruts behind it, up to its front wheels (`src/game/wheelTracks.ts`, `src/scene/wheelTrackNodes.ts`). It drives one fixed line, so they follow from its distance alone: nothing is saved, and a restart that puts Percy back takes them back. The terrain's vertices say where they lie along and across the line and the ground's shader draws them: packed dark soil, cleat marks close up, two thin lines from the air, fainter on bare rock and a little fainter with age. They lead to Percy, so they are worth following.

## Science stops

Once or twice a leg Percy parks to work a rock in front of its wheels: abrade, drill, or close-up (built, `roverScienceStops`). Each lasts `scienceMinutes` (60 game minutes, 2 real minutes awake), plus `stowSeconds` (25 real seconds) to fold the arm away. The stow is a timed rule in `src/game/rover.ts`: Percy drives on when it is up and never waits on the arm animation. The board says when it stops; the HUD says what it is doing. A shot with `roverWorking` only counts during one.

Science-stop rate follows mission pace: extra stops when Percy is ahead of the mission place, ordinary stops skipped when Percy is behind and the mission is waiting. Find stops are never skipped.

**Percy's finds.** Some science stops produce a find (`find` on `roverScienceStops`) when their work finishes, which opens a mission, shown as a notice ("Percy's abrasion shows rounded pebbles cemented in the rock"). A long sleep still makes every find it passes. The tone at the hot springs comes from the stop's own science. Finds sit on the drive relative to the mission that needs them. Built finds by leg:

| Leg | Find | Opens |
| --- | --- | --- |
| Flats → hills | Percy stops where the route splits (`route-split`, an event in `urgent.ts`, not a science stop) | Nothing: Scout Percy's path is already open, and holds Percy there |
| Flats → hills | Rounded pebbles in an abraded rock | Rounded pebbles |
| Crater → lake shore | A carbonate vein in a drill core | Carbonate vein |
| Canyon head → hot springs | Sinter-like texture in a close-up | Sinter texture (briefing context) |
| At the hot springs | **The tone** in SuperCam's microphone | The tone |
| Lava tube → foothills | The tone strongest toward the summit | Relay ridge context, The climb |

**Materials Percy finds.** Three science stops turn up a material instead, which Percy keeps: one unit goes straight into its store for the workshop, with no sample to fetch, if the store has room (`material` in `finds.json`). They are a bonus: each of these materials also has deposits ([resources.md](resources.md)).

| Drive | Find | Feeds |
| --- | --- | --- |
| On arrival at the crater rim | Olivine sand from an abrasion | Efficient blades, Long blades |
| Toward the canyon mouth | Hematite nodules from an abrasion | Gust damper |
| Canyon drive | Opal in a drill core | Better cells |

## How Percy and Ginny move

Drawing only: none of it changes the driving, the reach of the arms, the timings above or the flight model. Numbers are in `src/config/rover.ts` and `droneVisual.motion` (`src/config/tuning.ts`); the maths is in `src/game/motion.ts`, `rockerBogie.ts`, `scienceMotion.ts`, `mastLook.ts` and `craftMotion.ts`, with tests.

- **Suspension and wheels.** The rockers, bogies and differential bar follow the ground under each wheel, the four corner wheels steer into bends on their forks, and outer wheels roll farther. The body leans a little on starting and stopping. Stuck on the ramp, the left front wheel sinks, slips and throws dust: a try every 6 s in drive hours, so a 6 s clip always has one in it.
- **Mast.** The head turns on motors that speed up and slow down: panoramas while driving, a mosaic at science stops, a look at Ginny as she takes off or comes in, a nod once she has handed over a sample. The high-gain antenna follows Earth.
- **Science stops.** The drill sits down on its prongs, the bit spins and feeds in with grit coming off, then it draws back and a puff of gas clears the hole. The close-up camera focuses in and out.
- **Ginny.** Blades droop at rest, straighten and cone up with the lift, and change pitch with the collective; the discs lean with the stick. Her legs give on landing, the frame shakes as the rotors run up, and the antennas sway. The scoop digs and the drill bites in. The landing light takes half a second to warm up.
- **Status light** on the back edge of her panel: green blinks when landed, slow amber while charging, white double flashes in flight, quick red under 20% battery.
- **Fitting a part.** The gripper brings it over, it goes round to its place, and a torch reaching in from one side welds it on. The tools stay on the near side of Ginny.

## Lab

Built in `src/game/lab.ts`; tests in `lab.test.ts`.

- Ginny collects samples with **F** on a mission's `sample` shot or at a resource deposit ([resources.md](resources.md)), within reach of the material, from either camera view, landed, or with the drill also hovering under 0.6 m; her telescoping side arm slides out to the ground: the scoop (loose or soft material only) once the Sample scoop is fitted, the drill (rock and ice) with the Drill sampler (see [upgrades.md](upgrades.md)). She carries one at a time, two with the sampler. A full box or a missing drill is refused with a plain line. Each mission's sample is taken once; a deposit gives two or three. The HUD shows the sample box ("Sample box: Spherule glass (1/2)").
- **Hand-over:** land on Percy's pad with the rotors stopped. Percy's arm comes for the samples with no key press: it reaches over, a gripper on its turret slides out, closes on the tube and draws back with it (`gripperTuning`, `src/scene/gripper.ts`). Only then do the samples leave Ginny and complete the board's step, which reads "Percy is collecting the sample" meanwhile (`src/game/collect.ts`; after `collectTimeoutSeconds`, 20 s, they go over anyway). If she spins up or leaves first, they stay with her. One grab takes every carried sample the store has room for; with the store full it refuses with a hint to discard something in Resources (R). No sleep is offered while the arm collects. F stays for sampling on the ground.
- **Winch cargo:** parked on the pad with the rotors stopped for 4 s, Percy hangs the next mission's load on her winch, with no key press. No sleep is offered meanwhile ([missions.md](missions.md#winch-and-cargo)).
- **Analysis** takes `missionTuning.analysisRealSeconds` (25 s real time, from when Percy has it) for a **mission's** sample, and is the **last step** of a sample mission, with a progress bar on that step. The mission completes and pays Insight when the result comes back and its files are all in; the board is re-checked then, so a result can open the next mission. Any **other** sample is not analysed: it goes straight into the store at the hand-over and pays then. Every sample pays 10 or 5 Insight by how many of its material came before ([resources.md](resources.md#analysis)). The board and HUD show "Percy: analysing <sample>, 12 min", in Mars time like the clock. Sleep "until analysis is done" wakes right after the result.
- **Materials:** each sample adds a unit of its material to Percy's store, with what it keeps from its own finds. Installing a part spends the units in its recipe ([resources.md](resources.md)).
- Percy keeps sealed sample tubes like the real rover; the workshop shows how many are filled (`tubesFilled`).
- A crash puts everything back as it was at the last liftoff, carried samples included.

## Workshop

Parked on Percy's pad with the rotors stopped (E): buy upgrades (a Resources tab, also R, shows the store), which the arm installs at the normal clock (no fast-forward): `installSeconds` (8 real seconds) of work, counted from when its tool reaches Ginny (or after `installReachSeconds`, 14 s); the arm reaches out to Ginny and blows dust off the panel in a few seconds (the jet waits until the tool is there, or `cleanTiming.reachTimeout`); the visit writes the save (built). Opening the workshop does not stop Percy. For an install or a cleaning it eases to a stop over `stopRampSeconds` (1.2 real seconds), as it does when the pad opens; software goes by radio and does not stop it. Cleaning leaves the window open. The arm takes samples on its own once Ginny is parked with the rotors stopped. E opens the workshop at any time on the pad, even while the arm is busy: a part bought while it collects a sample or cleans shows as waiting for the arm and goes on straight after. A science stop's arm work gives way to the install and the cleaning.

Power: parked on the pad with the rotors stopped and the pack not full, Percy charges Ginny on its own. Percy's **pad charger** (a small pin that rises from the well in the middle of the open pad, `roverChargeArmTuning`) telescopes up, leans toward her if she is not centred, and plugs into the socket on Ginny's belly (`public/models/charge_port.glb`) over `chargeLinkSeconds` (3 real seconds). Only then does it share its RTG's power (`percyChargeWatts`, 10 W), day or night, until the pack is full; it lets go the moment the rotors turn, and plugs back in when they stop until she lifts off. The robotic arm keeps the workshop, cleaning and the hand-over: each move from the stow to a job, between jobs or home is one smooth curve with every joint turning at once. Jobs on Ginny move at 2.2–2.8 rad/s (`cleanSpeed`, `installSpeed`), science at a slow 0.35 (`scienceSpeed`). The curve is planned when the job starts (`src/game/armPath.ts`, a few hundredths of a second of work, spread over frames): the shortest it can find that keeps clear of Percy's body, the mast and its turning head, the pad and Ginny (`roverArmTuning.moveClearance`). Going home from a finished job it goes back the way it came. Where nothing clears everything it passes slightly through rather than stopping (`src/scene/Rover.tsx`). The HUD's battery block has one line above the bar: a bolt and the percentage on the left; on the right the panel's watts (the moon at night), the charger's watts and the time to full. Overnight the pack stays warm with no drain. Below the bar a worded row: Efficiency, with a solar panel icon (panel output as a share of peak), then equal bars for sunlight (the sun's height times dust in the air) and dust on the panel. Charging from the panel alone shimmers slowly; with Percy plugged in the same green races in fast stripes and the bolt beats faster, and pulses run up the pin. Far from Percy, only the panel charges: about 3 real minutes from empty in good sun on a clean panel, longer with dust or a low sun (`src/game/clock.test.ts`). Charge rate follows the stacked charge lead and converter ([upgrades.md](upgrades.md)).

Saves: a crash (or the restart key) puts the campaign back as it was at her last liftoff and Ginny where she took off: on the ground, or on Percy's pad if that is where she left, even if Percy has moved; it says so when the charge it restarts with is low. A save at Percy made after that liftoff is never undone. Every safe landing anywhere, and every liftoff, writes a **resume point** (`saveConfig.resumeKey`), so a reload puts Ginny back where she last sat with everything finished so far: on the ground, or on the pad wherever Percy is (`padYaw` on the spot). A crash also resets the resume point, so reloading cannot undo it. Landing on the pad writes the stored save.

## Never stuck

Built in `src/game/unstick.ts`, tuned in `src/config/unstick.ts`; tests in `unstick.test.ts` and `unstickRescue.test.ts`.

- **A spot is checked before she is put on it.** Every restart and every load asks the physics whether she can stand there now: clear of Percy where it is now, clear of rocks, on ground level enough, on the right side of the lava tube's roof (a spot keeps its height, `y`), and then flies it: from rest, full power has to take her up. If not, she goes to the nearest place that passes, searching outward to 120 m, then beside Percy, then its pad. The new spot replaces the bad one in the restart point, the save and the resume point (`moveSpawn`), so an old bad save heals the first time it is loaded. Restarting again without having got away looks farther out each time.
- **A watch while she is down** (`stepRescue`). Sunk into something, held at full power for 1.5 s (3 s when nothing can be seen holding her), or lying tipped with the rotors stopped for 2.5 s, she is lifted across to clear ground in a second, with one line to say so. It is not a crash and costs nothing. Percy stands still meanwhile.
- **Menu · Unstick Ginny** does the same on request, only on the ground, and only as far as the nearest clear ground at least 1.4 m away (farther if asked again before she has flown).

## Sleep

There is no sleep button. Parked on the ground, a prompt pops up top middle only when waiting would be long or there is nothing to do (`sleepOffers` in `src/game/sleep.ts`); Z or a click takes its first offer, and Z or Escape wakes:

- **through the storm**: a dust storm less than 30 s away or overhead, instead of every other offer ([plan.md](plan.md#dust-storms));
- **until Earth is up**: the picture of Earth is on the board, late in the day. It is the only sleep on offer then, and none is offered while Earth is up;
- **until just before the crossing**: Phobos is about to cross the sun and the mission is on the board. Any other sleep ends there as well, 20 real seconds before it, and no sleep is offered from then until it is over;
- **until morning**: from just after Percy has stopped for the day (18:03, a bit before sunset) through the night. The sleep wakes at 06:27, just before Percy starts driving. Offered at any hour while the weather station stands out;
- **until dark**: the mission's next step needs the night;
- **until Percy reaches …** (or parks): Percy is driving or about to, with no mission to fly or a photo waiting on Percy reaching its site. The name is the next mission area;
- **until the result**: nothing to fly and an analysis running;
- **until sent**: files left to send that would take at least `promptMinRealSeconds` (20 s) awake;
- **until charged**: a charge that would take at least that long, by day anywhere on the ground. When the pack cannot fill before sunset the sleep runs through the night into the next morning's sun, and the card says when it will be full. At night only on Percy's pad, after the morning offer;
- Z with nothing on offer says why. A sleep gathers speed over `sleepAnimEaseInSeconds` (1.6 s) and slows over the last second.
- While a sleep plays the camera stays on Ginny.
- Overnight the pack stays warm with no battery drain (see [missions.md](missions.md#night-and-cold)).

## In the finale

Percy cannot climb the volcano. It parks on the foothills relay ridge, which is what lets it hear Ginny on the upper ledges with the bigger mast (Summit panorama). It is the last thing the player sees on the surface before the vent.
