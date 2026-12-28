---
name: beatmap-lyrics
description: >-
  Opt-in word/syllable-level lyrics importer for music-birds beatmaps
  (`beatTexts` rendered on the second line directly below `Perfect!` / judgment
  floating text) using the headless CLI script `scripts/import-ttml-lyrics.py`
  (AMLL TTML DB -> Kugou KRC fallback, plus local `.ttml` / `.krc` / Enhanced
  `.lrc` files). IMPORTANT: Do NOT run automatically when generating, auditing,
  or choreographing beatmaps; ONLY activate when the user explicitly asks to
  add, import, sync, or adjust lyrics / `beatTexts` for a beatmap. 逐字歌词导入 /
  拍点歌词（仅在用户明确要求时执行）。
---

# Word-Level Beatmap Lyrics (`beatmap-lyrics`)

Opt-in runbook for adding synchronized word/syllable-level lyrics (`beatTexts`)
to `music-birds` beatmaps (`src/game/beatmaps/*.ts` or `.json`).

> **Opt-in Policy**: Never run this workflow by default during `beatmap-generate`,
> `beatmap-audit-fix`, or `beatmap-choreography`. Only execute when the user
> explicitly asks to add, import, or adjust lyrics / `beatTexts`.

## How `beatTexts` Works in Game

- Each entry in `beatTexts` attaches custom text to a specific beat (`beat` 0-based
  index or `t` seconds), with optional `color` (`text | accent | warning | success | danger`)
  and `scale` (`0.5 ~ 2.5`).
- When that beat is hit, the normal judgment floating text (`Perfect!`, `EPerfect!`,
  `Early!`, `AUTO`, etc.) stays on line 1, and `beat.text` pops up synchronously
  on **line 2 directly underneath** it.
- Pure instrumental sections without `beatTexts` only show the standard judgment text.

## Headless Toolchain (`scripts/import-ttml-lyrics.py`)

Pure Python standard library — runs completely headless with zero GUI/DE and zero
extra pip packages.

Supported sources (`--source`):
1. `amll`: **AMLL TTML DB** (`amll-dev/amll-ttml-db`) — highest quality, human-reviewed TTML.
2. `kugou`: **Kugou KRC** — high-coverage millisecond word-by-word karaoke lyrics (decodes `krc1` natively in Python).
3. `auto` (default): Tries `amll` first, automatically falls back to `kugou`.
4. Local files (`--file <path>`): `.ttml`, `.krc`, or Enhanced `.lrc` (`<mm:ss.xx>word`), or `--url <ttml-url>`.

## Workflow

### Step 1. Search & Dry-Run Preview

Always inspect candidates and preview the alignment before writing:

```bash
# List candidates from AMLL and Kugou without modifying files
python3 scripts/import-ttml-lyrics.py --search "<歌名>" --artist "<艺人>" --list

# Dry-run alignment preview against the target beatmap
python3 scripts/import-ttml-lyrics.py --search "<歌名>" --artist "<艺人>" \
  src/game/beatmaps/<slug>.ts --dry-run
```

For a local file or direct URL:

```bash
python3 scripts/import-ttml-lyrics.py --file path/to/song.ttml \
  src/game/beatmaps/<slug>.ts --dry-run
```

### Step 2. Quality Audit Before Writing

Check the dry-run output carefully:
- **Duration & Version**: Confirm the selected track's duration closely matches the
  beatmap's length (`taps[-1]`). Reject `Sped Up`, `Nightcore`, `Instrumental`,
  `Cover`, or `Remix` mismatches (the script penalizes them automatically, but
  always verify when only a bad version exists).
- **Instrumental Tracks**: If the song is instrumental (or lyrics only say
  `纯音乐，请欣赏`), skip it — do not write empty or placeholder `beatTexts`.
- **Intro / Credit Lines**: Confirm early beats (sometimes up to beat `20–30`
  during long intros, not just beat `0–10`) do not contain staff credits
  (`作词/作曲/和声演唱/企划统筹/Guitar/Illustration`) or title banners
  (`歌名 - 艺人`); strip any credit entries before the first real sung lyric.
- **Always Re-run After Changing `taps[]`**: If `taps[]` is repaired, shifted,
  or regenerated, **never** manually index-remap the old `beatTexts[].beat`
  values (old phase slips will leave lyrics several beats early or late). Re-run
  `scripts/import-ttml-lyrics.py` directly on the finalized `taps[]`.
- **Vocal Downbeat Cross-Check**: On vocal-driven songs where drums have
  half-beat ambiguity, KRC/TTML phrase-start timestamps are a reliable oracle
  for the human-felt Bar-1 downbeat phase (`(word.begin - phase) / period`
  should land near `.00`).
- **Timing Offset**: If the lyric source uses a slightly different audio master
  (e.g., PV intro vs streaming release), adjust with `--offset <seconds>` (positive
  shifts lyrics later; negative shifts earlier) and optionally `--lead <seconds>`
  (default `0.08`, anticipation window before each beat).

### Step 3. Write & Verify

```bash
python3 scripts/import-ttml-lyrics.py --search "<歌名>" --artist "<艺人>" \
  src/game/beatmaps/<slug>.ts

pnpm run typecheck
```

Re-running the command on the same beatmap safely replaces the existing
`beatTexts: [...]` block in-place.
