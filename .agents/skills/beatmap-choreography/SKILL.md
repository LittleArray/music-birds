---
name: beatmap-choreography
description: >-
  Design, customize, review, and fix camera choreography (`events`), scene/theme
  transitions (`theme`), and per-section hit sounds (`hitSounds`) for
  music-birds beatmaps (`src/game/beatmaps/*.ts` or JSON). Guides interactive
  requirement gathering (exact timestamps like 0:45-1:12, desired motion/scene
  effects, diagnosing jarring/unreasonable animations) and applies engine-safe
  camera and scene-transition techniques. 动效编排、场景主题切换、运镜技巧与不合理动效修复。
---

# Beatmap Choreography & Scene Transitions (`beatmap-choreography`)

Use this skill when the user wants to design, tweak, or fix camera effects
(`events`), theme/scene switches (`theme`), or section hit sounds (`hitSounds`)
on a `music-birds` beatmap.

## Step 1. Clarify User Requirements First (Interactive Intake)

Do **not** guess timestamps or overwrite choreography blindly. When the user's
request is open-ended ("加点动效" / "这里动效不合理" / "帮我调一下场景切换"),
ask concise, targeted questions (use `ask_question` or plain text) to lock down:

1. **Target track & exact time range**:
   - Which song (`src/game/beatmaps/<slug>.ts` or custom JSON)?
   - From **what `m:ss` to what `m:ss`** (or which musical section: intro /
     verse / pre-chorus / drop / bridge / outro)?
   - Convert `m:ss` to seconds (`m * 60 + ss`) and **snap to the nearest real
     tap** in `taps[]` so cuts and punches land dead-on the beat.
2. **Desired effect / scene action** (for that time range):
   - **Scene / theme change**: which of the 7 themes (`daylight` 晴空 / `sunset`
     落日 / `midnight` 午夜星空 / `sakura` 樱雪 / `cyber` 赛博 / `forest` 森屿 /
     `newyear` 新春),
     and **hard cut** (`duration: 0`) vs **smooth fade** (`duration: 0.8~2.2s`)?
   - **Camera motion**: zoom in (focus), zoom out (wide breathing), subtle tilt,
     360° barrel roll, pan, or return to neutral?
   - **Impact accents**: `shake`, `chroma` (RGB split), `flash` + `flashColor`?
   - **Hit sound switch**: `woodblock` / `bell` / `kick` / `clap` / `snare` /
     `hat`?
3. **If fixing "unreasonable / uncomfortable" effects**:
   - Ask what feels wrong: dizzy/spinning too fast? unexpected reverse spin?
     zoom blocking upcoming beats? flash too harsh? theme switching too often?
     effect off-beat?
   - Read the beatmap's `events` around that timestamp and report the exact
     culprit events before modifying.
4. **Overall intensity**: `subtle` (gentle/readable), `normal` (balanced), or
   `wild` (strong drop punches & barrel rolls).

## Step 2. Camera & Scene-Transition Craft (Engine Techniques)

### A. Split Hard Theme Cut + Smooth Camera Push
To get an explosive Drop cut without a jarring camera teleport, place **two
events at the exact same beat timestamp `t`**:

```ts
{ t: 77.65, duration: 0, theme: "cyber", shake: 0.48, chroma: 0.58, flash: 0.38, flashColor: "warning" },
{ t: 77.65, duration: 0.45, zoom: 1.22, rotate: 370, easing: "backOut" },
```

### B. Cumulative `rotate` Rule (Never Unwind Back to `0`)
`rotate` is an **absolute cumulative angle in degrees**. After a `0 -> 360`
barrel roll, every subsequent event must stay anchored around `360` (e.g. `355`,
`360`, `370`, `720`). Writing `rotate: 0` later forces the camera to spin
backward a full 360°!

### C. Playability & Eye-Comfort Safe Ranges
| property | engine limit | recommended gameplay range | notes |
| --- | --- | --- | --- |
| `zoom` | `0.35 ~ 3.0` | `0.78 ~ 1.25` (dense runs `<= 1.18`) | High zoom shortens horizontal lookahead on the right |
| `rotate` | `-3600 ~ 3600` | `±4° ~ ±12°` tilts; `±360°` roll over `1.2 ~ 2.0s` | Keep barrel rolls to 1–2 climax moments per song |
| `panX` / `panY` | `-0.5 ~ 0.5` | `-0.12 ~ +0.12` | Larger pan pushes the bird or next beat near screen edge |
| `shake` | `0 ~ 1` | `0.20 ~ 0.48` on drops | Avoid stacking shake on consecutive beats |
| `chroma` | `0 ~ 1` | `0.30 ~ 0.65` | Pairs well with drops & barrel rolls |
| `flash` | `0 ~ 1` | `0.22 ~ 0.42` | In dark themes (`midnight`/`cyber`/`newyear`), prefer `accent` or `warning` over bright `white` |

### D. Easing Pairing Guide
- **`backOut`** (`0.35 ~ 0.55s`): snappy Drop zoom-in / tilt punch with slight overshoot.
- **`easeInOut`** (`0.9 ~ 2.2s`): 360° barrel rolls, wide bridge pull-outs, and smooth theme cross-fades.
- **`easeOut`** (`0.8 ~ 1.2s`): returning camera calmly to neutral (`zoom: 1.0`, `rotate: 0/360`).
- **`linear`**: slow steady camera creep during a build-up.
- **`elastic`**: use sparingly on a single subtle zoom/tilt accent (never on `theme`).

### E. Scene Atmosphere & Day-to-Night Tricks
- Switching into `midnight`, `cyber`, or `newyear` automatically fades in
  **twinkling sky stars, shooting stars, lit cottage windows, windmill lanterns,
  and meadow fireflies** (driven smoothly by `skyNightFactor(C.sky)`). `newyear`
  additionally fades in **floating Kongming sky lanterns, staggered Chinese New
  Year fireworks, and a warm crimson-gold horizon glow** (`C.festive`).
- A **dusk-to-night transition** (`sunset` -> `midnight` with `duration: 1.4 ~ 2.2`,
  `easing: "easeInOut"`) creates a natural sunset-to-starlight fade.
- A **bridge breather** (`zoom: 0.78 ~ 0.85`, `theme: "sakura"` or `"forest"`,
  `duration: 1.8 ~ 2.4`) visually contrasts against a tight, dark `cyber` drop.
- **Hit-sound lead**: set `hitSounds[].from` `0.04 ~ 0.05s` **before** the
  section's first tap so the opening beat of the new section never misses the
  sound switch.
- **Scene effects (`effects`)**: beatmaps can schedule duration-based scene
  effects independently of camera `events`, e.g.
  `{ t: 174.0, duration: 48.0, effect: "grandFireworks" }` (full-screen grand
  fireworks + boosted background small fireworks, gated by the Settings
  「场景特效」 toggle; durations `> 6.5s` automatically loop with deterministic
  position & palette variation so finale effects can span all the way to the
  song end).
- **Custom flight physics (`gravity` / `flap`)**: beatmaps can optionally set
  `gravity` (`0.4 ~ 8.0`, default `2.2`) and `flap` (`0.15 ~ 3.5` upward
  strength) to control whether the flight trajectory climbs upward, stays level,
  or descends. Rule of thumb: per-beat equilibrium is `|flap| = 0.5 * gravity * Δt`
  (`|flap|` above equilibrium climbs upward; below descends). Always re-simulate
  `y(t)` if `taps[]` density changes so slow intros don't dip unexpectedly.

## Step 3. Diagnosing Unreasonable Effects (Checklist)

When a user reports awkward or jarring motion, check for these 7 common bugs:

| symptom | likely cause | fix |
| --- | --- | --- |
| Camera suddenly spins backward a full circle | `rotate` reset to `0` after a `360` barrel roll | Change post-roll `rotate` targets to `360 + offset` |
| Upcoming beats disappear / too little reaction time | `zoom > 1.25` during fast 1-beat runs, or large `panX` | Cap `zoom <= 1.18` in dense sections, pull back to `1.0` after 1–2s |
| Motion stutters or fights itself | Two overlapping events modifying the same property (`t2 < t1 + duration1`) | Shorten `duration1` or move `t2` to a later beat |
| Drop effect feels off-beat | `event.t` not snapped to a real `taps[i]` | Snap `event.t` to nearest `taps[i]` (within `±0.01s`) |
| Eyes hurt / harsh strobe | `flash > 0.5` with `flashColor: "white"` in dark themes, or rapid theme cuts | Lower `flash` to `0.25 ~ 0.38`, use `accent`/`warning`, space theme cuts by >= 8–16 beats |
| Camera stays tilted or zoomed until song ends | Missing recovery event after a climax/drop | Add a calm `easeOut` recovery (`zoom: 1.0`, `rotate: 360` or `0`) 2–4 beats later |
| Events ignored or misfiring | `events` array not sorted ascending by `t` | Sort `events` strictly by `t` ascending |

## Step 4. Apply Changes & Verify

- **Targeted manual edits**: edit `theme`, `events`, and `hitSounds` directly in
  `src/game/beatmaps/<slug>.ts` (always keep `events` sorted by `t` ascending).
- **Full auto baseline**: if starting from scratch or rebuilding the whole track,
  run `scripts/generate-choreography.py` first, then refine the user's specific
  time ranges:
  ```bash
  python3 scripts/generate-choreography.py \
    public/audio/<slug>.mp3 src/game/beatmaps/<slug>.ts \
    --palette auto --intensity normal
  ```
- **Verification**:
  1. Run the official choreography linter (checks bounds, dense-section zoom,
     same-property overlaps, rotate unwind, off-beat accents, rapid theme cuts,
     and `hitSounds` lead/overlap, with built-in exemptions for `events[0]`
     t=0 init, outro pull-outs, and neutral-tilt bridge breathers):
     ```bash
     python3 .agents/skills/beatmap-choreography/scripts/lint_choreography.py src/game/beatmaps/<slug>.ts
     ```
  2. Run `pnpm typecheck && pnpm build`.
  3. Suggest testing in-game with **AUTO mode** enabled so the user can watch
     the full camera & scene choreography hands-free.
