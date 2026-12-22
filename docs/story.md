# Ginny: story

Updated Dec 21, 2026. Mission details are in [missions.md](missions.md); places in [map.md](map.md).

## The rule

Everything before the ending must be believable with current Mars science and imagery. A curious layperson should be able to look any finding up and find something like it. Where real geology looks strange to a layperson (a line of craters, a warm hole in the ground at night), the briefing or the analysis says why in plain words.

The findings build one expectation: **this place could have held microbial life**. The player should finish the volcano climb thinking the payoff is a microbe. The ending is a city. It must be a shock, so nothing before it hints at anyone being there.

## How the story is told

- **Why** lines open each briefing (`src/content/missionStory.json`): why the team picked this job now (a flight test, orbital imaging flagged it, Percy's find, the route needs scouting, the workshop needs the material).
- **Briefings** on the board: how to find the thing: what it looks like, rough direction and distance, and where it sits relative to nearby features or Percy. A scientist's voice.
- **Debriefs** when a mission completes: a centred window with what it paid and its **learned** line (same file): what this told us, one more step toward "this place could have held microbial life". For samples it complements Percy's analysis and never repeats it.
- **Percy's analysis results** on samples Ginny brings back, minutes later. These carry most of the discoveries. See [percy.md](percy.md#lab).
- **Percy's own finds** at its science stops, which open missions.
- **The science team** writes the briefings.
- **Messages from the science team** (`src/content/messages.json`, ten of them) are rare and only for story: a name for something, the meaning of a result, the next big question (the lake named at Stillwater, the tone explained as wind in a cavity). They arrive in the debrief of the mission that triggered them, or as a toast for a stop or a find, never as a wait.
- NASA and JPL may be named in factual places: the intro, credits (NASA/JPL-Caltech), a not-affiliated notice, facts about the real missions. They are never a speaking character: in-game messages come from an unnamed science team, so nothing puts fictional words, or the ending, in NASA's mouth or implies endorsement. No NASA or JPL logos anywhere.

## Spine

Impacts and wind → a river → a lake → organics → hot water → a warm sealed cave → a sound in the rock → the volcano that fed it all.

| Area | What the player learns | How |
| --- | --- | --- |
| Pad and Silt Flats | Ordinary ground: wind and impacts. The dark beads are impact glass from the big crater to the west; the line of craters points back to it | Spherule sample analysis; secondary chain briefing |
| Silt Flats | An iron meteorite lying on the surface. Percy uses it for the drill bit | Float rock picture; later the drill |
| Knolls | Rounded pebbles cemented in rock: a river flowed here | Percy finds the bed at a science stop; Ginny's pebble sample |
| Quarry | Layered walls, unnamed. The floor is fine mud in thin layers that settle only in still water | Wall strata photos; floor sample analysis |
| Stillwater | Clay below, carbonate above: two lake levels. The science team names it Lake Stillwater. You landed on its deep floor, and Quarry's layers are lake beds | Spectrometer on the benches; science team message |
| Kite Butte | Delta beds. A weak organic signal in mudstone that could still have come from meteorites | Foresets photo; mudstone analysis |
| Inlet Vallis | The river at full size: hundreds of beds in the walls, and the dry fall was a waterfall. Organics in the alcove were buried fast and are better kept, and more varied than meteorite material | Canyon section; plunge pool and alcove analyses |
| Sinter Terrace | Hot-spring silica where lava met water. On Earth this layered texture is built by microbial mats. **Percy's microphone records a faint repeating tone** during a laser shot | Sinter analysis; Percy's find |
| Umbra Tube | Skylights stay warm at night and breathe vapour: a warm, humid cave. Ice inside with salts and traces of organics, the best place yet for life. The tube is blocked at its far end under the foothills; its flow marks show it drained from the volcano | Night flight; Dim Eye ice sample; the choke |
| Foothills | Rough lava. Percy's last drive. The tone is strongest toward the summit | Scout and relay ridge |
| Cinder Mons | The longest, hardest climb, in stages, sleeping on ledges. Warm air rises from a vent in the summit crater. Following the tone down the vent ends the game | The climb; the source |

Dust-devil tracks on the flats are the first look at the process; the later dust devil is the same wind at work. Collection missions teach workshop materials; they do not add story beats unless the analysis already does ([resources.md](resources.md)).

## The tone

The one mystery thread. It must have a natural explanation the player believes until the end.

- **First heard** by Percy's SuperCam microphone at Sinter Terrace: a narrow, repeating tone under the laser clicks. The team's first guess is instrument noise.
- **It repeats.** Ginny's radio picks up the same pattern as faint interference, stronger to the east. The team's working explanation: wind resonating in an underground cavity, like a bottle. Orbital images already suggest a lava tube there. This is plausible and it sends the player to Umbra.
- **In the tube** each chamber makes it cleaner, which fits a resonance getting closer to its source. The sinter-like texture on the walls grows more regular on the same path. The team stays excited about life, not about the tone.
- **At the choke** the tube is blocked, but the tone carries on beyond it, and the tube's flow marks point up to Cinder Mons. The source is in the volcano.
- **On the summit** warm air rises from a vent in the crater floor, like the skylights. The tone is loudest there.

## The ending

The last mission descends into the summit vent following the tone. The sun is lost, then power. The helicopter goes down in the dark, is picked up, and the scene shows a city inside the volcano. Everyone who finishes sees it. There is one ending.

Staged in `src/scene/Ending.tsx` as a scripted sequence of about 73 s (timeline in `src/config/ending.ts`), skippable after a few seconds: down the shaft with the sky shrinking, the battery readout to zero and "Signal lost", a fall and black, a soft light that lifts Ginny, the lit city in its cavern, then the end card with credits and the science team's last message as radio silence.

Samples from the lake, the alcove, the sinter and the ice still pay Insight and their analyses still teach what they mean, so the city arrives after a full science story, not instead of one.
