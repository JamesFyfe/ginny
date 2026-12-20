# Percy

Updated Dec 19, 2026. Percy is Perseverance: the rover Ginny works with. Built behaviour is in `src/config/rover.ts` and `src/game/rover.ts`; this doc marks what is **(target)**.

Goals: the player sees Percy **moving** for a fair share of the time they are awake (aim for 30–40% of waking daytime), Percy **finds things itself**, and Percy **analyses** what Ginny brings back.

## Clock

- Awake, the game clock runs at `timeTuning.clockRate` (20×): a Mars minute is 3 s, daylight about 38 real minutes. Ginny's flight and her rotors' power draw stay in real seconds; the sun, Percy, charging, the radio and the lab run on the game clock. Sleep skips the rest (nights, mostly).
- The clock holds while the workshop is open, and the menu pauses everything. The Resources window (R) does not hold it.
- Percy drives at 0.75 m/s as seen on screen (`roverTuning.speed`, game units), only between 06:30 and 18:00 local time. Sleep-until-morning wakes 30 Mars minutes after sunrise (about 06:16), so Percy starts shortly after Ginny is up; 18:00 is a little before sunset (about 18:15). About 35 real minutes and 1.6 km a sol. Night pauses driving and science.

## Driving

- **Departure.** A stop's departure missions are listed in [missions.md](missions.md). When the last one completes inside the drive window, Percy sets off **at once**; outside it, at 06:30 next sol. Leaving a stop starts a fresh day's plan. Stops can also set a `departSol`, which none use now.
- **Daily drive.** Each leg is planned as about one sol, so Percy is driving for a large share of the waking day (about 3 real hours over the whole route, about an hour of it the canyon) and waits are short. Percy drives up to a planned distance each sol, then parks for the sol ("Percy has parked for the sol") and goes on at 06:30. It also parks for the night if the window closes on it mid-leg. Science stops do not count against the distance. Built (`roverDailyDrive` in `src/config/rover.ts`):
  - open ground: 1,500 m a sol, above every open leg;
  - rough ground (scouted legs): 1,000 m a sol, so the a'a leg (about 1.1 km) still fits;
  - it finishes a leg rather than park within a quarter of a day's limit of the stop;
  - the canyon leg is 3 km, more than a window holds, so it is planned as two sols (`roverLegSols`): Percy reaches the canyon head while the player flies the canyon.
  With today's route every leg takes 1 sol and the canyon 2 (pad to foothills).
- **Scouting.** Only rough legs need a scout flight: Knolls → Quarry rim (fracture pavement), canyon mouth → canyon head (the Stair and the rim), Umbra → foothills (a'a). A scout mission photographs the next stretch of track. When those files reach Percy in the drive window, it rolls straight away. Ordinary legs open when the departure missions are done.
- **Mission density.** On slow legs (the three rough legs and the long plateau leg), each stop has 2–3 missions flyable while Percy drives, including drive-by shots of Percy moving. The player should rarely wait with nothing to do; when they do, the sleep prompt offers "until Percy reaches …".
- **Yielding.** Percy stops short of Ginny when she is on the track ahead, low (built). Never for her on its pad (`yieldOnBody`).

## Deck pad

Ginny lands on a thin round pad on Percy's rear deck (`roverPadTuning`: 1.62 m across, its top 1.9 m up, over the antennas and the RTG). It folds away while she is far off and fans out as she comes back (`src/game/padDeploy.ts`, `padDeployTuning`). Folded, a short arm and a tube of about the same length lie stacked on the deck, joined at the far end and centred on the same line. To open, both rotate up to vertical, so the tube hangs along the arm from the joint; the tube swings up level; then a turntable spins the arm once round and the tube sweeps a full circle, fanning out the cloth behind it on twelve ribs. Lights at four rib tips go green when it is open. It opens when she comes within 10 m and folds away once she is past 20 m (between the two it carries on with what it was doing). Distance is from the pad's centre in 3D, altitude included. Over it (a restart or a load) it is open at once. The mechanism is `public/models/deck_pad.glb`, built in Blender by `scripts/generate-pad.py` with Percy's own materials; the cloth is drawn in `src/scene/deckPad.ts`.

Open, the pad is a collision disc on Percy's body: its top lands like the ground (a hard or tilted landing is damage or a crash as anywhere), its sides and the rest of Percy stay solid. Folded, it is not there to land on. Parked or touching down on it she rides along: the physics moves her with every move and turn of the rover, legs, bumps and science stops included (`carry` in `src/game/physics.ts`, `src/game/roverPad.ts`). Lifting off she leaves it as she sits (no inherited speed). Takeoff does not stop Percy. Once she has gone past 10 m and comes back within 5 m, Percy eases to a stop (`stopRampSeconds`) and stays stopped until she lands or goes far enough for the pad to be put away. With her aboard it carries on with its drive and science. The game starts with her on the pad.

Everything Ginny gets from Percy needs her **on the pad with the rotors stopped**: the charge, the hand-over (F), the workshop (E), panel cleaning and the save. Landed on the ground within `armRadius` (4.5 m), E or F only says "Land on Percy's pad."

Switches back to the old behaviour, kept in the code: `roverPadTuning.useFromPad: false` (use Percy landed within `armRadius` on the ground), `roverVisitTuning.holdForGinny: true` (waiting for Ginny) and `roverVisitTuning.comeOver: true` (coming over), described next.

- **Waiting for Ginny** (off: `holdForGinny`). Landed near Percy (`roverVisitTuning.radius`, 6 m), Ginny stops Percy where it is, driving or mid-science, and its mast watches her. It waits while she uses it (workshop, the arm's jobs, the few seconds after) or charges from it, and for `besideWaitSeconds` (30 real seconds) whenever she is not, before she calls it over or after she finishes; then it drives on or goes back to its rock, turning its head and easing off as after the workshop. Asleep beside it, it waits only while it charges her. The HUD counts the wait down ("Percy is waiting for you · drives on in 20 s").
- **Coming over** (off: `comeOver`). Only once she has opened the workshop, while it waits for her with the rotors stopped, Percy turns its nose to Ginny and drives up until she is `standoff` (2.8 m) ahead, so the robotic arm and the pad charger reach her from the front. Closer than `turnClear` it backs off before turning; it strays at most `maxOffset` from its route, and drives back onto it before it drives on (a sleep skips that drive). Going to her or leaving waits until the change has lasted `settleSeconds` (2.5 s), so spinning the rotors up and down leaves it sitting still; opening the workshop sends it at once. Turning in place, the corner wheels steer round its centre and every wheel rolls. Not at a science stop, where its arm is on the rock (`src/game/roverVisit.ts`).

## Science stops

Once or twice a leg Percy parks to work a rock in front of its wheels: abrade, drill, or close-up (built, `roverScienceStops`). Each lasts `scienceMinutes` (40 game minutes, 2 real minutes awake), plus `stowSeconds` (25 real seconds) to fold the arm away. The stow is a timed rule in `src/game/rover.ts`: Percy drives on when it is up and never waits on the arm animation. The board says when it stops; the HUD says what it is doing. A shot with `roverWorking` only counts during one.

**Percy's finds.** Some science stops produce a find (`find` on `roverScienceStops`) when their work finishes, which opens a mission, shown as a notice ("Percy's abrasion shows rounded pebbles cemented in the rock"). A long sleep still makes every find it passes. The tone at Sinter comes from the stop's own science: on arrival Percy works the terrace for a few minutes, day or night and before any departure, so the find is in long before Sinter texture completes. Finds by leg:

| Leg | Find | Opens |
| --- | --- | --- |
| Silt Flats → Knolls | Rounded pebbles in an abraded rock | Rounded pebbles |
| Quarry → Stillwater | A carbonate vein in a drill core | Carbonate vein |
| Canyon head → Sinter | Sinter-like texture in a close-up | Sinter texture (briefing context) |
| At Sinter | **The tone** in SuperCam's microphone | The tone |
| Umbra → foothills | The tone strongest toward the summit | Relay ridge context, The climb |

**Materials Percy finds.** Three science stops turn up a material instead, which Percy keeps: one unit goes straight into its store for the workshop, with no sample to fetch, if the store has room (`material` in `finds.json`). They are a bonus: each of these materials also has deposits ([upgrades.md](upgrades.md#materials)).

| Leg | Find | Feeds |
| --- | --- | --- |
| Knolls → Quarry rim | Olivine sand from an abrasion | Efficient blades, Long blades |
| Kite Butte → canyon mouth | Hematite nodules from an abrasion | Gust damper |
| Canyon mouth → canyon head | Opal in a drill core | Solar II |

## Lab

Built in `src/game/lab.ts`; tests in `lab.test.ts`.

- Ginny collects samples with **F** on a mission's `sample` shot or at a resource deposit ([upgrades.md](upgrades.md#materials)), inside its circle, landed or hovering under 0.6 m, from either camera view; her telescoping side arm slides out to the ground: the scoop (loose or soft material only) once the Sample scoop is fitted, the drill (rock and ice) with the Drill sampler (see [upgrades.md](upgrades.md)). She carries one at a time, two with the sampler. A full box or a missing drill is refused with a plain line. Each mission's sample is taken once; a deposit gives two or three. The HUD shows the sample box ("Sample box: Spherule glass (1/2)").
- **Hand-over:** land on Percy's pad with the rotors stopped and press **F** to open the sample box. Percy's arm reaches back over the deck to Ginny's body and takes every carried sample its store has room for; with the store full it refuses with a hint to discard something in Resources (R). Nothing is handed over without the key press.
- **Analysis** takes the mission's `minutes` (5–60 game minutes), 10 for a deposit, and is the **last step** of a sample mission. A deposit's first analysis pays 10 Insight; later ones only fill the store. The mission completes and pays Insight when the result comes back and its files are all in; the board is re-checked then, so a result can open the next mission. The award and the result wait on screen as updates until dismissed, and stay in Menu · Log. The board and HUD show "Percy: analysing <sample>, 15 min". Sleep "until analysis is done" wakes right after the result.
- **Materials:** each analysed sample adds a unit of its material to Percy's store (6 slots, 10 with the Sample rack), with what it keeps from its own finds. Every upgrade but the scoop uses one or two units, used up by the install ([upgrades.md](upgrades.md#materials)).
- Percy keeps sealed sample tubes like the real rover; the workshop shows how many are filled (`tubesFilled`).
- A crash puts everything back as it was at the last liftoff, carried samples included.

## Workshop

Parked on Percy's pad with the rotors stopped (E): buy upgrades (a Resources tab, also R, shows the store), which the arm installs in a few real seconds at the normal clock (no fast-forward); the arm reaches out to Ginny and blows dust off the panel in a few seconds (the jet waits until the tool is there, or `cleanTiming.reachTimeout`); **Repair legs** clears leg damage for Insight scaled with it (`legRepairTuning`: 30 at 100%, at least 5) and 1 basalt sand from the store, fitted by the arm like an upgrade, refused with a plain line when short; the visit writes the save (built). The workshop shows the damage and the repair cost. Repair is never required. F on the pad hands samples over; E opens the workshop.

Power: parked on the pad with the rotors stopped and the pack not full, Percy charges Ginny on its own. Percy's **pad charger** (a small pin that rises from the well in the middle of the open pad, `roverChargeArmTuning`) telescopes up, leans toward her if she is not centred, and plugs into the socket on Ginny's belly (`public/models/charge_port.glb`) over `chargeLinkSeconds` (3 real seconds). Only then does it share its RTG's power (`percyChargeWatts`, 10 W), day or night, until the pack is full; it lets go the moment the rotors turn, and plugs back in when they stop until she lifts off. The robotic arm keeps the workshop, cleaning and the hand-over: for those jobs it stays up and yaws back toward Ginny on the pad, instead of unfolding down in front of the rover. The HUD's battery block has one line above the bar: a bolt and the percentage on the left; on the right the panel's watts (the moon at night), the charger's watts, the heater's draw at night and the time to full. Below the bar a worded row: Efficiency, with a solar panel icon (panel output as a share of peak), then equal bars for sunlight (the sun's height times dust in the air) and dust on the panel. Charging from the panel alone shimmers slowly; with Percy plugged in the same green races in fast stripes and the bolt beats faster, and pulses run up the pin (faster with each Charge link), so a visit is also a quick recharge: an empty pack fills in under 2 real minutes on Percy's pad, about 70 s with Charge link I and about 45 s with both links and Solar II. Far from Percy, only the panel charges: about 5 real minutes from empty in good sun on a clean panel, longer with dust or a low sun (`src/game/clock.test.ts`).

Saves: a crash (or the restart key) puts the campaign back as it was at her last liftoff and Ginny on Percy's pad, wherever that puts Percy; it says so when the charge it restarts with is low. A save at Percy made after that liftoff is never undone. Every safe landing anywhere, and every liftoff, writes a **resume point** (`saveConfig.resumeKey`), so a reload puts Ginny back where she last sat with everything finished so far: on the ground, or on the pad wherever Percy is (`padYaw` on the spot). A crash also resets the resume point, so reloading cannot undo it. Landing on the pad writes the stored save.

## Sleep

There is no sleep button. Parked on the ground, a prompt pops up top middle only when waiting would be long or there is nothing to do (`sleepOffers` in `src/game/sleep.ts`); Z or a click takes its first offer, and Z or Escape wakes:

- **until morning**: from half an hour before Percy's drive window closes (a bit before sunset), or after dark. The sleep wakes 30 Mars minutes after sunrise, and Percy starts driving shortly after that;
- **until Percy reaches …** (or parks): nothing on the board to fly and Percy driving or about to, Ginny aboard or not;
- **until the result**: nothing to fly and an analysis running;
- **until sent**: files left to send that would take at least `promptMinRealSeconds` (20 s) awake;
- **until charged**: a charge that would take at least that long; at night only on Percy's pad, after the morning offer.
- **Time-lapse:** while time skips, the camera pulls out to a high three-quarter view framing Percy (and Ginny near it, or riding on it) and circles slowly: the sun crosses and Percy drives its leg, then the view eases back to Ginny at wake. Not for installs or very short sleeps (`timeLapseTuning` in `src/config/campaign.ts`).
- Night flight and sleeping on exposed volcano ledges cost charge for battery heating (see [missions.md](missions.md#night-and-cold)).

## In the finale

Percy cannot climb Cinder Mons. It parks on the foothills relay ridge (stop 10), which is what lets it hear Ginny on the upper ledges with Antenna II (the optional Summit panorama). It is the last thing the player sees on the surface before the vent.
