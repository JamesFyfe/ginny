# Percy

Updated Dec 16, 2026. Percy is Perseverance: the rover Ginny works with. Built behaviour is in `src/config/rover.ts` and `src/game/rover.ts`; this doc marks what is **(target)**.

Goals: the player sees Percy **moving** for a fair share of the time they are awake (aim for 30–40% of waking daytime), Percy **finds things itself**, and Percy **analyses** what Ginny brings back.

## Clock

- Awake, game time runs at real time (a Mars hour is about 1 h 1.65 min). Sleeping skips time. Flights are real-time; charging takes game hours, so most game time passes asleep.
- Percy drives at 0.45 m/s (about 1 mph), only between 09:00 and 16:00 local time. Night pauses driving and science.

## Driving

- **Departure.** A stop's departure missions are listed in [missions.md](missions.md). When the last one completes inside the drive window, Percy sets off **at once**; outside it, at 09:00 next sol. Leaving a stop starts a fresh day's plan. Stops can also set a `departSol`, which none use now.
- **Daily drive.** Percy drives a planned distance each sol, then parks for the sol ("Percy has parked for the sol"), like a real rover team's plan, and goes on at 09:00. It also parks for the night if the window closes on it mid-leg. Science stops do not count against the distance. Built (`roverDailyDrive` in `src/config/rover.ts`):
  - open ground: 600 m a sol (doc range 500–600), about 22 minutes of driving;
  - rough ground (scouted legs): 250 m a sol (range 150–300);
  - it finishes a leg rather than park within a quarter of a day's limit of the stop;
  - the canyon leg is the exception: 3 km, planned as one sol's drive (`roverLegSols`), so Percy reaches the canyon head while the player flies the two canyon flights.
  A long sleep therefore can't jump Percy a kilometre. With today's route the legs take 1, 2, 2, 1, 1, 1, 1, 1, 1 and 5 sols (pad to foothills).
- **Scouting.** Only rough legs need a scout flight: Knolls → Quarry rim (fracture pavement), canyon mouth → canyon head (the Stair and the rim), Umbra → foothills (a'a). A scout mission photographs the next stretch of track. When those files reach Percy in the drive window, it rolls straight away. Ordinary legs open when the departure missions are done.
- **Mission density.** On slow legs (the three rough legs and the long plateau leg), each stop has 2–3 missions flyable while Percy drives, including drive-by shots of Percy moving. The player should rarely wait with nothing to do; when they do, "sleep until Percy parks" covers it.
- **Yielding.** Percy stops short of Ginny when she is on the track ahead, low (built).
- Percy holds still while the workshop is open (built).

## Science stops

Once or twice a leg Percy parks to work a rock in front of its wheels: abrade, drill, or close-up (built, `roverScienceStops`). Each lasts 3–6 game minutes, which is real minutes while awake, plus `stowSeconds` to fold the arm away. The stow is a timed rule in `src/game/rover.ts`: Percy drives on when it is up and never waits on the arm animation. The board says when it stops; the HUD says what it is doing. A shot with `roverWorking` only counts during one.

**Percy's finds.** Some science stops produce a find (`find` on `roverScienceStops`) when their work finishes, which opens a mission, shown as a notice ("Percy's abrasion shows rounded pebbles cemented in the rock"). A long sleep still makes every find it passes. The tone at Sinter comes from the stop's own science: on arrival Percy works the terrace for a few minutes, day or night and before any departure, so the find is in long before Sinter texture completes. Finds by leg:

| Leg | Find | Opens |
| --- | --- | --- |
| Silt Flats → Knolls | Rounded pebbles in an abraded rock | Rounded pebbles |
| Quarry → Stillwater | A carbonate vein in a drill core | Carbonate vein |
| Canyon head → Sinter | Sinter-like texture in a close-up | Sinter texture (briefing context) |
| At Sinter | **The tone** in SuperCam's microphone | The tone |
| Umbra → foothills | The tone strongest toward the summit | Relay ridge context, The climb |

## Lab

Built in `src/game/lab.ts`; tests in `lab.test.ts`.

- Ginny collects samples with **F** on a mission's `sample` shot, inside its circle, landed or hovering under 0.6 m, from either camera view; her side arm reaches down for it: the scoop once the Sample scoop is fitted, the drill with the Drill sampler (see [upgrades.md](upgrades.md)). She carries one at a time, two with the sampler. A full box or a missing drill is refused with a plain line. Each mission's sample is taken once. The HUD shows the sample box ("Sample box: Spherule glass (1/2)").
- **Hand-over:** land beside Percy within arm's reach (`armRadius`) with the rotors stopped and press **F** to open the sample box. Percy's arm reaches to Ginny's body and takes every carried sample. Nothing is handed over without the key press.
- **Analysis** takes the mission's `minutes` (5–60 game minutes) and is the **last step** of a sample mission. The mission completes and pays Insight (bonus rule as usual) when the result comes back and its files are all in; the board is re-checked then, so a result can open the next mission. The award and the result wait on screen as updates until dismissed, and stay in Menu · Log. The board and HUD show "Percy: analysing <sample>, 15 min". Sleep "until analysis is done" wakes right after the result.
- **Materials:** analysed samples go into Percy's store. From tier 2, upgrades need one named sample as well as Insight ("Percy is refining the iron from the float rock"). Every required material comes from a required mission, so the player always has it.
- Percy keeps sealed sample tubes like the real rover; the workshop shows how many are filled (`tubesFilled`).
- A crash restores the last save point, carried samples included.

## Workshop

Parked within reach of Percy's arm (`armRadius`, about 4.5 m from its centre; the pad is inside it) with the rotors stopped (F): buy upgrades, which the arm installs; the arm reaches out to Ginny and blows dust off the panel in a few seconds (the jet waits until the tool is there, or `cleanTiming.reachTimeout`); the visit sets a save point (built). F beside Percy hands samples over first when Ginny carries any; the next F opens the workshop.

Power: parked within arm's reach with the rotors stopped, Percy shares its RTG's power with Ginny (`percyChargeWatts`, 30 W), day or night, so a visit is also a quick recharge. Charge link I and II raise that rate ([upgrades.md](upgrades.md)). Far from Percy, only the panel charges.

Saves: the save point at Percy is what a crash restores (it says so when the charge it restarts with is low). Separately, every safe landing anywhere writes a **resume point** (`saveConfig.resumeKey`), so a reload puts Ginny back where she last landed with everything finished so far. A crash also resets the resume point, so reloading cannot undo it.

## Sleep

- Options: **until charged**, **until morning** (only from 16:00 or after dark), **until Percy parks** (when it is driving or will drive; it ends when Percy reaches its stop, hits its daily limit or the window closes), and **until the analysis is done** when one is running, plus send and the time slider.
- **Time-lapse:** while time skips, the camera pulls out to a high three-quarter view framing Percy (and Ginny near it) and circles slowly: the sun crosses and Percy drives its leg, then the view eases back to Ginny at wake. Not for installs or very short sleeps (`timeLapseTuning` in `src/config/campaign.ts`).
- Night flight and sleeping on exposed volcano ledges cost charge for battery heating (see [missions.md](missions.md#night-and-cold)).

## In the finale

Percy cannot climb Cinder Mons. It parks on the foothills relay ridge (stop 10), which is what lets it hear Ginny on the upper ledges with Antenna II. It is the last thing the player sees on the surface before the vent.
