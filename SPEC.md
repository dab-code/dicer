# Spec: dicer-3d — 3D Dice Roller for TTRPGs

## Objective
3D dice roller and solo-play table for tabletop RPG players, on the web and as an Android
app. Select any combination of d4/d6/d8/d10/d12/d20/d100 plus a flat modifier, throw them
with real physics on a 3D table, and read each die's result from its settled orientation.
Per-term rules (keep highest/lowest, exploding, reroll 1s, success pools), advantage/
disadvantage and saved presets are supported. A Tools mode adds a coin, a card deck and
yes/no oracles. Success: the reported value always matches the visible top face, rolls
feel natural, and a 20-die roll runs at ~60 fps on a mid-range phone.

## Tech Stack
TypeScript ~5.6, Vite ^6, Three.js ^0.170, @dimforge/rapier3d-compat ^0.14, Vitest ^3.
Android wrapper: Capacitor ^8 (@capacitor/android, core, haptics, status-bar).
No UI framework, no backend. Sound is synthesized with WebAudio (no audio files).

## Commands
Dev:   npm run dev
Build: npm run build
Test:  npm test            (vitest run)
Watch: npm test -- --watch
Android: npm run android:sync | android:run | android:open

## Project Structure
src/core    → pure domain logic: types, notation, history, random; rules (keep/explode/
              reroll 1s/success/adv-dis), presets, deck (shuffle, discard), oracle, coin read
src/dice    → geometry data, face reader (pure), render geometry, textures (colorways,
              finishes plastic/metal/resin/stone), factory
src/physics → Rapier world, throw mechanics, settle detection, impact strength (pure)
src/input   → shake and flick detection (pure: samples in, strength/direction out)
src/scene   → renderer, table, result emphasis, lock rings, tool meshes (coin, deck, card)
src/app     → roll controller; sound (WebAudio), impact feedback; tools/ = tools controller
src/native  → guarded Capacitor calls (haptics, status bar); no-ops on web
src/ui      → picker (+ rule toggles, presets), dock, tools panel, results, history, settings
Tests co-located as *.test.ts next to the module they cover.

## Interaction
- Roll button, shake (devicemotion, setting "Shake to roll") or a flick on the empty
  table run the main action. In Tools mode they run the selected tool.
- Tap a settled die: reroll it. Long-press a settled die: lock it (amber ring).
  A roll of the same request throws only unlocked dice.
- Tap the deck: draw a card. Tap the settled coin: flip again.
- Dice | Tools switch in the dock sheet; the main button follows the mode and the tab.
- Settings: sound, haptics, shake. Haptics only on native (Capacitor).

## Code Style
- Strict TS (`strict: true`); no `any` in src/core and src/dice pure modules.
- Pure modules (core/, input/, geometryData, faceReader, settle, impact) import neither
  Three.js nor Rapier — they take/return plain data ({x,y,z,w} quats, number magnitudes).
- Named exports; one concern per file; camelCase functions, PascalCase types.

Example:
  export function readFace(spec: DieGeometryData, q: Quat): number | 'cocked' {
    const sign = spec.readsDownFace ? -1 : 1;
    ...
  }

## Testing Strategy
Vitest, node environment. Unit-test everything pure: geometry invariants (face counts,
value multisets, opposite-face sums, unit outward normals), faceReader randomized
round-trips (rotate face i up → expect value i, all faces, all 7 specs), notation/total
math incl. d100 edge cases, settle state machine on synthetic velocity streams, history
store, UV bounds. Also: rules (order of reroll/explode/keep/success, normalization),
presets (limits, parse of bad data), deck (shuffle, draw, discard, reset), oracle tables,
coin read (heads/tails/edge), shake and flick detectors, impact strength, throw mechanics.
Not unit-tested: rendering, sound, haptics, tools controller. Physics feel, sound and
gestures verified manually (`?debug` overlay prints each die's read value) and on device.

## Boundaries
- Always: run `npm test` before considering a task done; keep pure modules free of
  three/rapier imports; dispose meshes/bodies on clear; guard native calls (web is a no-op).
- Ask first: adding dependencies beyond the listed ones; changing the physics engine;
  adding backend/network features.
- Never: predetermine roll results (physics is the RNG); commit node_modules or
  build output.
- Only exception: the card deck uses a shuffle with crypto RNG (user decision,
  2026-12-16). Extra dice from exploding and reroll 1s are real physics dice. The coin
  and both oracles read physics dice/coin, not a random number.

## Success Criteria
- Reported values match visible top faces over 50 debug-overlay rolls, all die types.
- 2d6+3-style rolls show per-die chips + correct total; d100 pairs tens+units (00+0→100).
- Reroll repeats the same set; Clear empties table; history logs every finalized roll.
- Rules: kh/kl, explode (max 10 extra dice per term), reroll 1s, success pool and
  adv/dis give the totals the rules module specifies; presets survive reload.
- d20 on 20 glows gold, on 1 red. Impact sound and haptics follow hit strength.
- Coin: Angel/Death read from physics; an edge landing is nudged or relaunched.
  Deck: 52 cards, drawn cards stay on a discard pile until reshuffle. 1d6 oracle and
  2d6 oracle (with likelihood) answer from thrown dice.
- 20 thrown dice all settle within 8 s, in bounds; cocked dice are auto-nudged/rerolled.
- Usable at 360 px width; ~60 fps with 20 dice on mid-range mobile.
- Android build installs and runs via Capacitor.

## Open Questions
Decisions confirmed 2026-06-11 (Rapier physics, full set, vanilla TS, history +
modifiers + reroll/clear in v1). Open, not verified:
- 60 fps with 20 dice not measured on a device.
- iOS not supported, not tested.
- Coin relief art (src/scene/coinArt.ts, preview at /dev/coin-preview.html): look and map build time not checked on a phone.
