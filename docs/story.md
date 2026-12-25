# Ginny: story

Updated Dec 24, 2026. Mission details are in [missions.md](missions.md); places in [map.md](map.md).

## The rule

Everything before the ending must be believable with current Mars science and imagery. A curious layperson should be able to look any finding up and find something like it. Where real geology looks strange to a layperson (a hill of tilted beds, a warm hole in the ground at night), the briefing or the analysis says why in plain words.

The findings build one expectation: **this place could have held microbial life**. The player should finish the volcano climb thinking the payoff is a microbe. The ending is a city. It must be a shock, so nothing before it hints at anyone being there.

## How the story is told

- **Why** lines open each briefing (`src/content/missionStory.json`): why the team picked this job now (a flight test, orbital imaging flagged it, Percy's find, the route needs scouting, the workshop needs the material).
- **Briefings** are optional. Keep directions and practical tips here, actions in the checklist and discoveries in the debrief. Leave later events a surprise.
- **Debriefs** when a mission completes: a centred window with what it paid and its **learned** line (same file): what this told us, one more step toward "this place could have held microbial life". For samples it complements Percy's analysis and never repeats it.
- **Percy's analysis results** on samples Ginny brings back, minutes later. These carry most of the discoveries. See [percy.md](percy.md#lab).
- **Percy's own finds** at its science stops, which open missions.
- **The science team** writes the briefings.
- **Messages from the science team** (`src/content/messages.json`, ten of them) are rare and only for story: a name for something, the meaning of a result, the next big question (the ancient lake at the shore, the tone explained as wind in a cavity). They arrive in the debrief of the mission that triggered them, or as a toast for a stop or a find, never as a wait.
- NASA and JPL may be named in factual places: the intro, credits (NASA/JPL-Caltech), a not-affiliated notice, facts about the real missions. They are never a speaking character: in-game messages come from an unnamed science team, so nothing puts fictional words, or the ending, in NASA's mouth or implies endorsement. No NASA or JPL logos anywhere.

## Spine

Impacts and wind → a river → a lake → organics → hot water → a warm sealed cave → a sound in the rock → the volcano that fed it all.

| Area | What the player learns | How |
| --- | --- | --- |
| Pad | Windblown sand carves grooves that line up with fresh streaks in the dust | Read the wind |
| The flats | The dark beads are impact glass from the big crater to the west. A meteorite with hardly a spot of rust, even where sand covered it: this ground has been dry since it fell. Rounded pebbles cemented in rock: a river | Spherule analysis; the black boulder; Percy's find and Ginny's pebbles |
| The hills | From the top of the butte: a gap in the scarp to the north. If a river came from there, this plain was its lake | The view from the butte |
| The crater | A cross-section of the plain: layers all the way down, the lowest of them fine mud that settles only in still water | Wall photos; floor sample analysis |
| The lake shore | Clay at the foot of the Shore hill, carbonate on its cap: deep water, then shallow. The science team concludes that a lake filled the basin. You landed on its floor | Spectrometer readings; science team message |
| The delta | Tilted beds: the river met the lake here. A weak organic signal in the mudstone that could still have come from meteorites | The old delta |
| The canyon | The river at full size: hundreds of floods in the walls with quiet years between, and salt water in the rock long after. Organics in the shaded alcove are better kept, and more varied than meteorite material | Canyon section; veins; rock tower; alcove and plunge pool analyses |
| The hot springs | Hot-spring silica where lava met water. On Earth this layered texture is built by microbial mats. **Percy's microphone records a faint repeating tone** during a laser shot | Sinter analysis; Percy's find |
| The lava tube | Skylights stay warm at night and breathe vapour (Ginny's probe): a warm, humid cave. Ice inside with salts and traces of organics, the best place yet for life. The tube is blocked at its far end under the foothills; its flow marks show it drained from the volcano | Night flight; the lava tube ice sample; the cave-in; the three microphones |
| Foothills | Rough lava over small hollow tubes, some fallen in. Percy's last drive. The tone is strongest toward the summit | Radar survey and relay ridge |
| The volcano | The longest, hardest climb, in stages, sleeping on ledges. Warm air rises from a vent in the summit crater. Following the tone down the vent ends the game | The climb; the source |

Dust-devil tracks by the pad are the first look at the wind; the later dust devil is the same wind at work. Each area asks one question on the mission card (`src/content/chapters.json`), and its last mission answers it or hands it on. Collection missions teach workshop materials; they do not add story beats unless the analysis already does ([resources.md](resources.md)).

## The tone

The one mystery thread. It must have a natural explanation the player believes until the end.

- **First heard** by Percy's SuperCam microphone at the hot springs: a narrow, repeating tone under the laser clicks. The team's first guess is instrument noise.
- **It can be heard.** From that find on, Ginny's radio plays it whenever she is parked with the rotors stopped: a low note every 1.6 s in a wash of static, louder with the view turned toward it. A Faint tone / Clear tone meter on the HUD shows the same with the sound off. It comes from two places that add up, the lava tube's far end and the summit vent (`src/config/tone.ts`, `src/game/tone.ts`), so it grows and loses its static on the way to each. The rotors drown it out except in the tube and near the summit. Parked in one place for a while, it sinks into the background. The ending uses the same note and beat.
- **It repeats.** Ginny's radio picks up the same pattern as faint interference, stronger to the east. The team's working explanation: wind resonating in an underground cavity, like a bottle. Orbital images already suggest a lava tube there. This is plausible and it sends the player to the lava tube.
- **In the tube** each chamber makes it cleaner, which fits a resonance getting closer to its source. The sinter-like texture on the walls grows more regular on the same path. The team stays excited about life, not about the tone.
- **At the cave-in** the tube is blocked, but the tone carries on beyond it, and the tube's flow marks point up to the volcano. The source is in the volcano.
- **Three ears.** Three microphones on the plateau round the cave-in each give a bearing. On the map the three lines cross on the volcano's summit. If there is another way into the hollow, it is at the top. Still only a cave with wind in it.
- **On the summit** warm air rises from a vent in the crater floor, like the skylights. The tone is loudest there.

## Music

The music keeps the rule too: it may be lonely, curious or awed, but it never hints at anyone being there.

- It plays about half the time: pieces of about two minutes, each followed by a silence of roughly the same length.
- Each area has its own mood (lake, canyon, plateau, tube, volcano), with a night mood on open ground. A pluck layer comes in with airspeed.
- Before the ending it only quotes the opening of the theme: a rising fourth, then two steps up.
- In the ending it is silent on the way down, so the tone stands alone, and in the dark. One held chord plays as the light lifts Ginny, and it resolves onto the city, the first time the whole theme is heard.

## The ending

The last mission descends into the summit vent following the tone. The sun is lost, then power. The helicopter goes down in the dark, is picked up, and the scene shows a city inside the volcano. Everyone who finishes sees it. There is one ending.

Staged in `src/scene/Ending.tsx` as a scripted sequence of about 73 s (timeline in `src/config/ending.ts`), skippable after a few seconds: down the shaft with the sky shrinking, the battery readout to zero and "Signal lost", a fall and black, a soft light that lifts Ginny, the lit city in its cavern, then the end card with credits and the science team's last message as radio silence.

Samples from the lake, the alcove, the sinter and the ice still pay Insight and their analyses still teach what they mean, so the city arrives after a full science story, not instead of one.
