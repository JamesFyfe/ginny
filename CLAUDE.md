# Ginny

A browser game: fly a Mars helicopter (Ginny) beside the rover Percy on science missions. Vite, React, TypeScript, three.js WebGPU through react three fiber, Zustand.

## Before you start

Read [docs/plan.md](docs/plan.md), including its "Rules for agents", then only the doc for your task. [docs/README.md](docs/README.md) says which doc owns what.

- **(target)** in a doc marks something the code does not do yet. Do not describe it as built.
- If a doc and the code disagree, the code is right about what the game does now.
- Do not read `docs/map.svg` (2.5 MB). Read `docs/map.md` and `src/config/map.ts`.

## Commands

```bash
npm run dev
npm test                                  # every test, about 30 s; before merging or pushing to main
npx vitest run src/game/flight.test.ts    # one file, the usual choice
npm run lint                              # oxlint; it already prints warnings, so add no new ones
npm run build                             # type check and build; the tests do not type check
```

Before calling a code change done, run the test files that cover it, the lint and the build. Skip the tests if none cover it. Run every test only before merging or pushing to `main`, or when a change reaches widely across `src/game`, `src/config` or `src/content`.

## Where things go

| Path | Holds |
| --- | --- |
| `src/game` | Game rules in plain TypeScript, separate from rendering. Tests sit beside the code |
| `src/config` | Tuning numbers and the map layout. Never put these in components |
| `src/content` | Missions, upgrades, materials and messages as JSON |
| `src/scene` | Rendering, HUD and menus |
| `src/state` | Zustand stores and saves |
| `src/audio` | The score and sound, shared with `music-player/` |
| `scripts` | Generators for models, stars, the route and the map picture |

## Easy to miss

- After changing the relief or one of Percy's stops, run `node scripts/plan-route.ts`. It rewrites `src/config/route.json`; do not edit that by hand.
- After changing the map layout, run `node scripts/map-preview.ts` to redraw `docs/map.svg`.
- After changing what the opening scene shows before Ginny is set down (the landing, the skycrane, Percy, the sky, the ground there), run `node scripts/record-landing.mjs` to record its video again. How is at the top of the script.
- Read [docs/copy.md](docs/copy.md) before writing any text the player sees. Two rules that are easy to break: never use pronouns for Ginny or Percy, and never give away later storms, rescues or discoveries.
- When a change makes a doc wrong, fix the doc in the same change.
- Pushing to `main` deploys the live game, and the deploy does not run the tests. Work on a branch unless told otherwise.
