---
name: beatmap-audit-fix
description: >-
  Audit, diagnose and repair beatmap tap timing for music-birds tracks
  (`src/game/beatmaps/*.ts` against `public/audio/*`): phase slips, half-beat
  offsets, dynamic-tracker jitter, and drift after a percentage of the song.
  Use when the user reports beat misalignment, off-beat feel, 拍点漂移 / 半拍偏移,
  or asks to verify / batch-check generated beatmaps. beatmap 拍点审计与修复。
---

# Beatmap Audit, Diagnose & Repair

Three scripts, one job: make sure every tap in `src/game/beatmaps/*.ts` lands on
a real musical event, on the metrical grid the file claims.

```
audit_beatmap.py     batch scan -> verdict per file          (start here)
diagnose_beatmap.py  evidence for one file -> keep or repair (second opinion)
fix_beatmap.py       repair: lattice re-lock / snap / shift  (only after diagnosis)
```

## Prerequisites

- `ffmpeg` + `ffprobe`, `python3`, `numpy`, `scipy` (no `librosa`, no `torch`).
- Beatmaps live in `src/game/beatmaps/*.ts`; audio is `/audio/<name>.mp3`
  under `public/audio/`.
- Run the scripts **from the repo root** (`--all` globs `src/game/beatmaps/*.ts`
  relative to the cwd). They add their own directory to `sys.path`, so no
  `PYTHONPATH` setup is needed.
- **Audio is not committed** (see `README.md`). Missing mp3 means onset checks
  are skipped: you only get structural (grid/phase) diagnostics for that file.

## 1. Audit

```bash
# single file, verbose
python3 .agents/skills/beatmap-audit-fix/scripts/audit_beatmap.py src/game/beatmaps/shana.ts

# whole project
python3 .agents/skills/beatmap-audit-fix/scripts/audit_beatmap.py --all

# summary only / machine readable / fail on warnings too
python3 .agents/skills/beatmap-audit-fix/scripts/audit_beatmap.py --all --brief
python3 .agents/skills/beatmap-audit-fix/scripts/audit_beatmap.py --all --json
python3 .agents/skills/beatmap-audit-fix/scripts/audit_beatmap.py --all --strict
```

What it measures (all cheap enough to run on every map):

| check | what it catches |
| --- | --- |
| integrity | non-monotonic taps, taps outside the audio, unparsable metadata |
| grid regularity | gaps that are not integer beats (`steps {...}`, `off-grid N%`) |
| phase segments | taps clustered by position in the beat; **≥2 segments = metrical phase flip** |
| phase slip | 3 consecutive taps `>35 ms` off the reference phase |
| window drift | 10 s stride / 12 s span windows cross-correlated against the onset envelope, shift relative to the song baseline |
| absolute alignment | tap onset energy vs a random-phase control (`align 2.84` = 2.84x random) |
| half-beat bands | tap vs tap+`period/2` in low 30–160 Hz, mid 250–900 Hz, high 2–8 kHz |
| bounds | last tap vs audio duration (needs `ffprobe`) |

Exit code is `1` when something needs action (`ERROR`, `SLIP`, `HALFB`, `DRIFT`);
`--strict` also fails on `WEAK` / `SLIP(no-audio)`.

### Verdicts

| verdict | meaning | action |
| --- | --- | --- |
| `OK` | taps on real events, grid consistent | none |
| `OK(sync)` | window drift exists but taps still win a rhythmic band | none — syncopation, not a bug |
| `OK(no-audio)` | structural checks passed, mp3 missing | none (verify if audio appears) |
| `SLIP` | tapped grid flips phase mid-song | repair, `--mode steps` |
| `SLIP(no-audio)` | same, but no audio to confirm which phase is right | verify with the source mp3 first; do not blind-fix |
| `HALFB` | taps lose to `+period/2` in **every** band | repair, `--shift-all half` |
| `DRIFT` | consecutive window drift, band evidence inconclusive | run `diagnose_beatmap.py` before touching anything |
| `WEAK` | taps land where the envelope has no energy | run `diagnose_beatmap.py`; often a sparse intro, sometimes a real offset |
| `ERROR` | broken taps (monotonic / bounds / parse) | fix by hand or regenerate |

## 2. Diagnose (before any repair)

```bash
python3 .agents/skills/beatmap-audit-fix/scripts/diagnose_beatmap.py src/game/beatmaps/<song>.ts
python3 .agents/skills/beatmap-audit-fix/scripts/diagnose_beatmap.py src/game/beatmaps/*.ts --window 20
python3 .agents/skills/beatmap-audit-fix/scripts/diagnose_beatmap.py src/game/beatmaps/<song>.ts --json
```

It prints, for one file: phase segments with per-segment offset, grid step
histogram, band ratios, a whole-song shift scan with the top accent phases, and
a per-section table (`aligned` / `late/early` / `half-beat` / `weak` /
`other shift`). It always exits 0: it produces evidence, the audit produces the
verdict.

Read it like this:

- **Taps anchored in at least one band (ratio ≥ 1.2)** → the map follows a real
  percussive layer. Sections that prefer `+period/2` are syncopated accents; the
  map is playable, leave it alone.
- **Taps lose every band (ratio < 0.9)** → the whole map sits on the wrong side
  of the beat: global half-beat offset, fix with `--shift-all half`.
- **Whole-song scan peaks at `~0`, but sections alternate** → syncopation.
  Whole-song peak far from 0 with no band anchoring → real offset.
- **Many short phase segments** → tracker jitter / rubato, not one clean flip
  (`snap` mode or regenerate, see below).

## 3. Repair

Always preview (`--dry-run` is the default); `--apply` writes.

```bash
# phase flip: re-lock onto the opening phase, preserving 1/2-beat sparsity
python3 .agents/skills/beatmap-audit-fix/scripts/fix_beatmap.py src/game/beatmaps/<song>.ts --dry-run

# jittery tail: nearest lattice slot, no cumulative drift
python3 .agents/skills/beatmap-audit-fix/scripts/fix_beatmap.py <song>.ts --mode snap --from-index 192

# global half-beat offset (audit said HALFB)
python3 .agents/skills/beatmap-audit-fix/scripts/fix_beatmap.py <song>.ts --shift-all half

# anchor on the largest phase segment instead of the opening (when the intro is short/unreliable)
python3 .agents/skills/beatmap-audit-fix/scripts/fix_beatmap.py <song>.ts --ref dominant

# explicit anchor: tap index neighborhood / raw phase seconds
python3 .agents/skills/beatmap-audit-fix/scripts/fix_beatmap.py <song>.ts --ref-index 200
python3 .agents/skills/beatmap-audit-fix/scripts/fix_beatmap.py <song>.ts --ref-phase 0.288
```

Flags that matter:

- `--mode steps` (default): walks taps forward with integer beat steps from
  `--from-index`, so 1-beat / 2-beat sparsity and monotonicity are guaranteed.
  Use for genuine phase flips. It intentionally discards the ±15 ms micro-snap
  inside the repaired range.
- `--mode snap`: moves each tap to its nearest lattice slot (max half a beat).
  Use when the step pattern itself is untrustworthy. It may legitimately ABORT
  if the tail's gaps round to 3+ beats.
- `--from-index N`: 0-based first tap to repair. Default = first sustained slip.
- `--ref-end N`: legacy anchor (median of `taps[:N]`).
- `--no-events`: leave `events` / `hitSounds` untouched.
- `--force`: write despite validation failure. Only after you understand which
  check failed (the script prints the offending gap index).

`events` and `hitSounds` are shifted with a **piecewise linear mapping**: exact
on taps, interpolated between them, untouched before the first tap. That keeps
camera hits and hit-sound sections locked to the notes even when the tap deltas
jump by a whole beat across a flip.

Every apply writes `<file>.ts.bak` (only if absent) and re-parses the file
afterwards; `Post-apply check: PASS/FAIL` plus a restore hint are printed.

## 4. Verify

```bash
python3 .agents/skills/beatmap-audit-fix/scripts/audit_beatmap.py src/game/beatmaps/<song>.ts
pnpm typecheck && pnpm build
```

Acceptance criteria for a repaired file:

1. `SLIP` gone: one phase segment (or `offsets` within ±20 ms), no 3-tap run
   `>35 ms` off the reference.
2. `ok (1-2 beats)` steps inside the repaired range, monotonic taps, last tap
   inside the audio.
3. `OK` or `OK(sync)` verdict; `align` not worse than before the repair.
4. `events` / `hitSounds` counts unchanged and still monotonic.

## When NOT to change a map

- **Syncopation** (`OK(sync)`): sections where the bass/hats sit on the off-beat
  make the 12 s cross-correlation jump by a half beat. Taps still win a band;
  re-locking flattens the map. Leave it.
- **Rubato / dynamic grid**: `grid=dynamic` in the header plus many short phase
  segments means the song changes tempo or feel. Forcing a constant lattice
  rewrites large parts of the map. Verify against the audio first; regenerating
  with `scripts/generate-beatmap.py --demucs` is usually better.
- **Kick-transient maps**: `nanatsukaze` is built from Demucs kick onsets, so
  ~36% of its gaps sit on half-beats by design (`steps {'0.5': …}`). That is not
  a grid error.
- **Missing audio** (`SLIP(no-audio)`): you cannot know which phase is right.
  Do not blind-repair; ask for the mp3 or regenerate.

## Lessons from Vocal / Guofeng / Studio Tracks (Avoid Common Traps)

1. **Multi-flip dynamic grid on a constant-BPM studio track**: If
   `diagnose_beatmap.py` reports `>= 3` phase segments (especially alternating
   `0ms` / `+340ms` half-beat flips or quarter-beat slips) on a studio pop or
   guofeng track, check whether a **single constant-BPM lattice** fits the audio
   first rather than patching flips one by one.
2. **Never chart buried Demucs drum hits that are inaudible in the full mix**:
   An isolated Demucs drums stem can make masked 8th/16th-note kicks and snares
   look loud even when vocals and strings bury them in the actual `.mp3` mix.
   Always prioritize **what the human ear clearly hears in the full mix** (clean
   1-beat downbeats, clear melody plucks, and vocal phrasing / 卡字) over dense
   half-beat drum runs that players cannot hear.
3. **Choosing between `phase` and `phase + period/2` (Downbeat vs Offbeat)**:
   When drums alternate kick/snare across half-beats, cross-check both candidate
   phases against (a) intro/outro plucked melody onsets in the full mix, and
   (b) word-level vocal phrase starts from KRC/TTML lyrics (`frac ≈ 0.00`). Pick
   the true Bar-1 vocal/melody downbeat phase.
4. **Always re-import `beatTexts` after modifying `taps[]`**: Never manually
   remap old `beatTexts[].beat` indices after rebuilding or shifting `taps[]` —
   any prior phase slip in the old taps will leave lyrics several beats early or
   late. Re-run `scripts/import-ttml-lyrics.py` directly on the finalized
   `taps[]` (and strip pre-verse credit lines).
5. **Re-verify custom `gravity`/`flap` after tap density changes**: If a track
   uses custom `gravity`/`flap` (e.g. for an upward flight trend), changing tap
   spacing/density changes the net climb/descent rate (`Δy = flap·Δt + 0.5·g·Δt²`).
   Re-simulate the trajectory whenever `taps[]` changes.

## Measurement notes / pitfalls

- Envelope peaks lag the true transient by **15–30 ms** (RMS window). Treat a
  `−20 ms` best shift as "aligned", not as an error.
- The window shift search covers `±0.49 × period`, so half-beat ambiguity is
  visible even for slow tracks (< 123 BPM). Older versions capped it at 240 ms.
- Dense 16th-note tracks (bass arpeggios, hats) give several equally loud accent
  phases; a single "best shift" is meaningless there. Trust the band table and
  the absolute alignment ratio instead.
- Quiet intros / bridges have no kick content; their best shift is noise. The
  baseline only uses windows with real onset energy.
- `DRIFT` needs a *consecutive* run plus a metrical shift plus a ≥1.25x energy
  gain, so isolated noisy windows no longer trigger it.
- The repo's beatmaps are currently **untracked** in git. Keep the `.bak` that
  `--apply` writes, or `cp` the file aside yourself before editing.
- `__pycache__` may appear next to the scripts; harmless.

## Worked examples (this repo)

- **`shana`** — four phase segments `A / B / A / B` (offsets `0, −299, +10,
  −297 ms`) with two sub-beat gaps (0.447 s / 0.511 s in a 0.600 s grid), i.e. the
  dynamic tracker flipped half a beat and back twice. Fixed with `--mode steps`
  from tap 94: single segment, steps `ok (1-2 beats)`, high-band alignment
  improved 0.297 → 0.357, audit `OK`.
- **`last-day`**, **`seaside-steps`** — audit flags window drift, but taps win
  the high band 4.75x / all bands 1.25–1.54x. Syncopation; no change. They read
  `OK(sync)`.
- **`tiwate-folk`** — head (0–131 s) and tail (155.5–214 s) are both exact 92 BPM,
  separated by a rubato/interlude bridge (131.7–154.1 s, 19 taps). Low-band ODF
  on the tail is 1.36x stronger on the actual shifted taps than on the extrapolated
  head lattice: `PHASE_SHIFT` (phase shift is in the audio itself; do NOT bulk-relock
  the tail with `fix_beatmap.py --mode steps`, only inspect the 19 bridge taps).
- **`xiao-tuan-yuan`** — deliberate instrumental syncopation combining a 3-3-2
  guzheng loop (+0/+0.75/+1.5 beat) with a 4-beat 5-hit kick+snare groove
  (slots `[0, 2, 3, 5, 6]`). Anchored across all three bands (1.73x / 1.20x /
  1.29x, mean align 2.97x, 0 drifted windows): `OK(poly)` — leave untouched.
- **`nanatsukaze`** — ~36% half-beat gaps by design (kick transients), audit `OK`
  with a "sit on half-beats (by design)" note.
- **`henceforth`** — no audio, clean grid: `OK(no-audio)`. **`tiwate-folk`** is the
  `SLIP(no-audio)` case above.

## Troubleshooting

| symptom | fix |
| --- | --- |
| `ffmpeg: command not found` | install ffmpeg; only structural checks work without it |
| `Audio file not found (skipped onset checks)` | put the mp3 in `public/audio/` (or accept structural checks) |
| `No sustained phase slip ... Nothing to repair` | the map is already consistent; try `--ref dominant`, `--ref-index`, or `--shift-all` if the audit said `HALFB` |
| `[ABORT] validation failed` | read the printed gap index; `--mode snap` for jitter, `--from-index` to narrow the range, `--force` only as a last resort |
| verifier complains about a tap outside the audio | re-check `bpm`/`offset`; the last tap may need trimming |
