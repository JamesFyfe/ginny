# Writing for Ginny

Use this guide for all player-facing text, including missions, menus, the HUD, upgrades, hints and notifications. Keep copy decisions here. See [Story](story.md) for what the team knows at each point and [Missions](missions.md) for what the game checks.

## Rules

- **Never use pronouns for Ginny or Percy.** Use Ginny, Percy, the helicopter, the rover, or the name of a part. Possessives such as “Percy's pad” are fine. Address the player directly for instructions. “Land on Percy's pad” usually reads better than repeating both names.
- **Protect surprises.** Write from what the team knows now. Keep future storms, rescues and discoveries out of early copy, including titles, sample labels and hints. Give clear warnings when a hazard is present.
- **Keep the science credible.** Distinguish observations from possible explanations. A trace of carbon is a finding. Whether life was present is a question.
- **Use the unnamed science team for story text.** “We” can mean the team and “you” can mean the player. Only name NASA or JPL in factual contexts such as real mission history, credits or an affiliation disclaimer. Never imply endorsement or attribute fictional dialogue or findings to either organisation.
- **Match the interface.** Start mission cards with the title, except while several missions are open: the switch list above already shows the title and any label. Only urgent events get an **Urgent** label above it; one that is a moment to enjoy, not a call for help, has its own (`tag`, “Tonight” on A picture of home) in a calmer colour. Omit location and chapter headings, including during free flight. Workshop cards show the full price in **Insight**. Leave out “X more” and keep the affordability highlight.
- Never tell the player where we are on Mars or what time of year it is.

## Mission copy

Give each piece of text one job. Read the card from top to bottom and cut repeated instructions.

| Field | What belongs here |
| --- | --- |
| Title | A short name for the task or subject. “A night in the canyon” leaves the morning's finding open. |
| Why (`why`) | Why the team picked this job now. Use regular type and aim for one or two sentences. Start with an observation, a question or a practical need. |
| Briefing (`briefing`) | Optional directions, identifying features or a useful tip. Never name a key or button. Omit the field when the steps are enough. |
| Steps (`shots[].label`) | Lead with a verb. Name the target and any essential condition the board won't add. Never name a key or button: the reading to the right of the step shows it. |
| Analysis (`sample.result`) | What Percy's lab found in the sample. |
| Debrief (`learned`) | What the evidence means. Answer the opening question as far as the evidence allows. The mission log shows it again under the Why, after any analysis. |

Write the analysis and debrief as one short paragraph. Sample missions show both together under **Percy's analysis**. Say so when the meaning is a hypothesis: “our best guess is that a river rounded these stones”. Other missions show the finding without a heading. Never claim a sample matches a site the team hasn't examined.

A sample mission that takes any patch of a material (`anyPatch`) never says where one is. Describe what to look for and the kind of ground it lies on.

**Keys and buttons go only in the reading to the right of a step**, next to the distance, and only when it is time to press them. Check on Percy shows C, then P once Percy is in the picture. The board draws them as key caps. Readings live in `src/scene/MissionBoard.tsx` and the `src/scene/readout*.ts` files: end one with the key (“P”, “4.2 m · P”, “Light on · L”) or write “Hold Space”. If a step needs a control that no reading shows, add it to the reading, not to the briefing or the step.

Use `{dist:site}` and `{dir:site}` for map directions. Give the next location relative to the previous one with `{dist:first>second}` and `{dir:first>second}`. Check the rendered card before adding height bands, live readings, delivery or sending steps. The board supplies these where applicable.

### Example — Lines in the sand

> Two dark lines wind across the sand ahead. What left those marks?

The briefing locates each line and the steps give the photo requirements. Save the name “dust devil tracks” and the explanation of how the marks formed for the debrief. The player makes a discovery without a warning about future weather.

## Recommendations for short text

- Prefer concrete details a player can recognise from the air. “Small tan stones at the foot of the hill” helps someone searching for a sample.
- Use plain language, sentence case and British spelling. Match the names of tools and controls in the UI. Write units consistently, as in `5–10 m` and `6 s`.
- In the workshop, describe the benefit first. Use fitting instructions to teach a new control. Keep prices and material counts in the fields the UI reads.
- Outside mission text, name keys the usual way: “press F”, “hold B”, “(M)”. While a gamepad is in use the game swaps in its buttons (`src/game/controlText.ts`), and only recognises those forms.
- Make a hint actionable. “Stop the rotors” tells the player how to proceed. Reserve notifications for changes the player might otherwise miss.
- Use a science-team message only when it adds an interpretation, connection or question beyond the debrief.

## Before merging

Read the title, Why, briefing and steps together, then read the analysis, debrief and any messages together. Check that the player can find the target, complete the task and discover the result in that order. Preview the card with live readings visible and check the mission log separately.

Mission text lives in [missions.json](../src/content/missions.json), with each mission's text at the top of its entry, its step labels in `shots` and its analysis in `sample`. Related copy lives in [finds.json](../src/content/finds.json), [messages.json](../src/content/messages.json), [upgrades.json](../src/content/upgrades.json) and [materials.json](../src/content/materials.json) and [fieldNotes.json](../src/content/fieldNotes.json). Check generated text in the relevant UI and game code too.
