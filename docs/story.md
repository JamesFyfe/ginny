# Ginny: story

Updated Dec 24, 2026. Mission details are in [missions.md](missions.md); places in [map.md](map.md).

## The rule

Everything before the ending must be believable with current Mars science and imagery. A curious layperson should be able to look any finding up and find something like it. Where real geology looks strange to a layperson (a hill of tilted beds, a warm hole in the ground at night), the briefing or the analysis says why in plain words.

The findings build one expectation: **this place could have held microbial life**. The player should finish the volcano climb thinking the payoff is a microbe. The ending is a city. It must be a shock, so nothing before it hints at anyone being there.

## How the story is told

- **Mission cards** introduce the team's question or practical need. See [Writing for Ginny](copy.md) for the voice, naming rules and examples.
- **Debriefs** show the reward and the `learned` line from [missions.json](../src/content/missions.json). Together the findings build a case that this place could have held microbial life.
- **Percy's analysis results** on the mission samples Ginny brings back, in the debrief. These carry most of the discoveries. See [percy.md](percy.md#lab).
- **Percy's finds** at science stops open missions.
- **Messages from the science team** (`src/content/messages.json`, ten of them) are rare and only for story: a name for something, the meaning of a result, the next big question (the ancient lake at the shore, the tone explained as wind in a cavity). They arrive in the debrief of the mission that triggered them, or as a toast for a stop or a find, never as a wait.
- For attribution and logo requirements, see [Assets](plan.md#assets) and the [copy rules](copy.md#rules).

## Spine

Impacts and wind → a river → a lake → organics → a lake that shrank while the river cut its canyon → hot water → a warm sealed cave → a sound in the rock → the volcano that fed it all.

| Area | What the player learns | How |
| --- | --- | --- |
| Pad | The two dark lines are dust devil tracks. Swirling air lifted pale dust and exposed darker sand. | Lines in the sand |
| The flats | The glass beads may have formed in a meteorite impact. A meteorite with hardly a spot of rust, even where sand covered it: the ground may have stayed dry since it fell. Rounded pebbles cemented in rock: a river | Spherule analysis; the black boulder; Percy's find and Ginny's pebbles |
| The hills | From the top of the butte: a gap in the scarp to the north. If a river came from there, this plain was its lake | The view from the butte |
| The crater | A cross-section of the plain: layers all the way down, the lowest of them fine mud that settles only in still water | Wall photos; analysis of the mud at the foot of the wall |
| The lake shore | Clay at the foot of the Shore hill, carbonate on its cap: the bench may mark a shoreline, though groundwater could also have formed the carbonate | Spectrometer readings; science team message |
| The delta | Tilted beds: the river met the lake here. A weak organic signal in the mudstone that could still have come from meteorites | The old delta |
| The canyon | The river at full size: lake mud low in the walls, then hundreds of floods with quiet years between, and salt water in the rock long after. The floor lies below the old shoreline, so the lake fell before the river cut this deep. Organics in the mud shaded by the north wall are more abundant, perhaps due to better preservation | Canyon section; veins; rock tower; shaded mud and plunge pool analyses |
| The hot springs | Hot-spring silica along a crack beside the river. The valley carries on above the springs, so rain or melting snow fed the river first. On Earth this layered texture can form with or without microbial mats. **Percy's microphone records a faint repeating tone** during a laser shot | Sinter analysis; Percy's find |
| The lava tube | Skylights stay warm at night and breathe vapour (Ginny's probe): a warm, humid cave. Ice inside with salts and traces of organics, the best place yet for life. The tube is blocked at its far end under the foothills; its flow marks show it drained from the volcano | Night flight; the lava tube ice sample; the cave-in; the three microphones |
| Foothills | Rough lava over small hollow tubes, some fallen in. Percy's last drive. The tone is strongest toward the summit | Radar survey and relay ridge |
| The volcano | The longest, hardest climb, in stages, sleeping on ledges. Warm air rises from a vent in the summit crater. Following the tone down the vent ends the game | The climb; the source |

Dust-devil tracks by the pad give a first look at the wind. The later encounter shows a dust devil in motion, leaving a track of the same kind. Each area's missions explore a shared question through their **why** lines and debriefs. Collection missions teach workshop materials and add story beats only through their analyses ([resources.md](resources.md)).

## The tone

The one mystery thread. It must have a natural explanation the player believes until the end.

- **First heard** by Percy's SuperCam microphone at the hot springs: a narrow, repeating tone under the laser clicks. The team's first guess is instrument noise.
- **It can be heard.** From that find on, Ginny's radio picks it up whenever she is parked with the rotors stopped, and a silent Faint tone / Clear tone meter on the HUD shows it from kilometres away, higher with the view turned toward it. It is only heard aloud near where it comes from, deep in the tube and near the summit crater, and at the listening stops of The tone (`toneAloud`): a low note every 1.6 s in a wash of static. It comes from two places that add up, the lava tube's far end and the summit vent (`src/config/tone.ts`, `src/game/tone.ts`), so it grows and loses its static on the way to each. The rotors drown it out except in the tube and near the summit. Parked in one place for a while, it sinks into the background. The ending uses the same note and beat.
- **It repeats.** Ginny's radio picks up the same pattern as faint interference, stronger to the east. The team's working explanation: wind resonating in an underground cavity, like a bottle. Orbital images already suggest a lava tube there. This is plausible and it sends the player to the lava tube.
- **In the tube** each chamber makes it cleaner, which fits a resonance getting closer to its source. The sinter-like texture on the walls grows more regular on the same path. The team stays excited about life, not about the tone.
- **At the cave-in** the tube is blocked, but the tone carries on beyond it, and the tube's flow marks point up to the volcano. The source is in the volcano.
- **Three ears.** Three microphones on the plateau round the cave-in each give a bearing. On the map the three lines cross on the volcano's summit. If there is another way into the hollow, it is at the top. Still only a cave with wind in it.
- **On the summit** warm air rises from a vent in the crater floor, like the skylights. The tone is loudest there.

## Music

The music keeps the rule too: it may be lonely, curious or awed, but it never hints at anyone being there.

- The songs are recordings by Scott Buckley, in a shuffled order wherever Ginny is.
- It plays about a third of the time: each song is followed by a silence of roughly twice its length.
- It stops while Ginny sleeps and picks up where it was on waking.
- In the ending it is silent on the way down, so the tone stands alone, and in the dark. Aurora comes in as the light lifts Ginny and plays on through the city and the end card.

## The ending

The last mission descends into the summit vent following the tone. The sun is lost, then power. The helicopter goes down in the dark, is picked up, and the scene shows a city inside the volcano. Everyone who finishes sees it. There is one ending.

Staged in `src/scene/Ending.tsx` as a scripted sequence of about 73 s (timeline in `src/config/ending.ts`), skippable after a few seconds: down the shaft with the sky shrinking, the battery readout to zero and "Signal lost", a fall and black, a soft light that lifts Ginny, the lit city in its cavern, then the end card with credits and the science team's last message as radio silence.

Samples from the lake, the canyon, the sinter and the ice still pay Insight and their analyses still teach what they mean, so the city arrives after a full science story, not instead of one.
