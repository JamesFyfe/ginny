# Docs index

Read only the doc for the job. Each one owns its subject; the others link to it instead of repeating it.

| Doc | Owns | Read it when |
| --- | --- | --- |
| [plan.md](plan.md) | Pillars, playtime and flight targets, tech stack, agent rules, build status | Always first; it is short |
| [copy.md](copy.md) | Player-facing writing rules, recommendations and examples | Writing or reviewing any in-game text |
| [story.md](story.md) | The believability rule, what each area reveals, the tone, the ending | Writing briefings, messages, analysis results, or the ending |
| [map.md](map.md) | World frame, layout, heights, the canyon, foothills, volcano, tube, craters | Terrain, sites, `src/config/map.ts`, `scripts/draw-map.py` |
| [percy.md](percy.md) | The rover: drive rules, mission pace, landmark hold, science stops, lab, workshop, sleep | Rover, time, sleep, sample or workshop code |
| [missions.md](missions.md) | Mission rules, finding the target, shot conditions, every mission by area, purpose | Mission content or `src/game/mission.ts` |
| [upgrades.md](upgrades.md) | Unique stacking parts, costs, effects | Workshop, `src/content/upgrades.json`, balance |
| [resources.md](resources.md) | Materials, deposits, Percy's store, sampling, tagging, teaching missions | Resources, deposits, `src/content/materials.json`, `src/config/deposits.ts` |

## Source of truth

- Built numbers live in code, mainly `src/config/*.ts` and `src/content/*.json`. If a doc and built code disagree, the code is right about what the game does now; the doc is right about where it is going. Docs mark targets the code does not meet yet with **(target)**.
- Docs hold intent and targets. Do not copy config values into docs unless a target differs from them.
- `docs/map.svg` is a picture of the map for people, rendered from `src/config/map.ts` through the game's own height function: `node scripts/map-preview.ts`. Agents should read map.md and `map.ts` instead; the picture costs tokens and says less.
