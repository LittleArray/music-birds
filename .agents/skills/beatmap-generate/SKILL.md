---
name: beatmap-generate
description: >-
  Generate new music-birds beatmaps (`src/game/beatmaps/*.ts`) from audio files
  using the automated toolchain (`scripts/generate-beatmap.py`, choreography,
  and optional Demucs drum separation), including platform-aware PyTorch
  installation (CPU on Linux ARM; on x86_64 ask whether repeated generation is
  needed and use CUDA only if an NVIDIA GPU is present and user confirms).
  Use when the user asks to create/generate a beatmap from an audio file, add a
  new song, or set up the beatmap generation environment. 自动制谱 / 生成乐谱。
---

# Automated Beatmap Generation (`beatmap-generate`)

End-to-end runbook for turning an audio file (`mp3` / `flac` / `wav`) into a
verified, choreographed `music-birds` beatmap registered in the game.

```
1. check_env.sh               -> inspect OS/arch, GPU, ffmpeg, venv
2. Install deps (if needed)   -> lightweight or PyTorch (ARM=CPU, x86=ask+GPU)
3. scripts/generate-beatmap.py -> emit src/game/beatmaps/<slug>.ts
4. Register in beatmapLoader  -> add to PRESET_BEATMAPS
5. Audit & build              -> beatmap-audit-fix + pnpm typecheck && build
```

## Step 1. Probe Environment & Decide PyTorch Variant

Always run the environment probe first:

```bash
bash .agents/skills/beatmap-generate/scripts/check_env.sh
```

Choose dependencies based on whether `--demucs` (drum-stem separation) is needed:

- **Standard mix analysis (no `--demucs`)**: does **not** need PyTorch/Demucs.
  Only `ffmpeg`, `numpy`, `scipy`, `librosa`, `soundfile` are required. Fast
  (a few seconds per track) and sufficient for most tracks with clear rhythm.
- **Demucs drum separation (`--demucs`)**: best for dense mixes where vocals or
  guitars mask percussion. Requires `torch` + `torchaudio` + `demucs`.
  > **Audibility guardrail**: Do **not** blindly emit dense half-beat taps for
  > every hit visible in an isolated Demucs drums stem. If rapid kicks/snares
  > are masked by vocals/strings in the full mix and hard for human ears to
  > hear, prefer a clean constant-BPM 1-beat lattice aligned with the audible
  > melody / vocal phrasing (卡字) instead.

### Mandatory PyTorch Selection Policy (when installing for `--demucs`)

Install into an isolated venv at `~/.cache/demucs-venv` (avoid polluting system
Python). Pick the PyTorch wheel strictly by platform:

1. **Linux ARM (`aarch64` / `arm64`)**:
   - Most Linux ARM environments are mobile or edge devices (phones via
     Termux/proot, SBCs, etc.).
   - **Always use the CPU version of PyTorch** directly (do not install CUDA):
     ```bash
     ~/.cache/demucs-venv/bin/pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
     ```
2. **x86_64 (`x86_64` / `amd64`)**:
   - **First ask the user**: whether they plan to generate beatmaps **multiple
     times / in batches**, or just this once.
   - **One-off / occasional use**: use the **CPU version** (`whl/cpu`) to keep
     download size small and setup fast.
   - **Repeated / batch generation**: check `check_env.sh` output (or run
     `nvidia-smi`) for an NVIDIA GPU:
     - **NVIDIA GPU present**: inform the user clearly that **CUDA PyTorch has
       a large download/disk footprint (~2–3 GB), but significantly accelerates
       Demucs drum separation across repeated beatmap runs**. After user
       confirmation, install the matching CUDA wheel (e.g. `cu124` or `cu121`
       matching the driver's supported CUDA version):
       ```bash
       ~/.cache/demucs-venv/bin/pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124
       ```
       (If the user prefers not to download the large CUDA package, fall back to
       `whl/cpu`.)
     - **No NVIDIA GPU**: install the **CPU version** (`whl/cpu`).

### Venv Bootstrap Commands

```bash
python3 -m venv ~/.cache/demucs-venv
~/.cache/demucs-venv/bin/pip install --upgrade pip
~/.cache/demucs-venv/bin/pip install numpy scipy librosa soundfile

# Only if --demucs is needed (choose cpu or cu124 per policy above):
~/.cache/demucs-venv/bin/pip install torch torchaudio --index-url https://download.pytorch.org/whl/<cpu|cu124>
~/.cache/demucs-venv/bin/pip install demucs
```

> **Note on CUDA execution**: `scripts/generate-beatmap.py` currently defaults
> to `device="cpu"` inside `separate_drums_mono()`. If the user installed CUDA
> PyTorch for repeated generation, verify `torch.cuda.is_available()` and
> confirm whether to switch `device="cuda"` in `scripts/generate-beatmap.py`
> so GPU acceleration is actually used.

## Step 2. Place Audio File

Copy or move the source audio into `public/audio/` with a lowercase kebab-case
slug (audio files are gitignored by design):

```text
public/audio/<slug>.mp3
```

## Step 3. Run the Beatmap Generator

Use `scripts/generate-beatmap.py` (automatically includes choreography: camera
`events`, `theme` transitions, and per-section `hitSounds`):

```bash
~/.cache/demucs-venv/bin/python scripts/generate-beatmap.py \
  public/audio/<slug>.mp3 \
  src/game/beatmaps/<slug>.ts \
  --title "<曲名> - <艺人>" \
  --audio-url "/audio/<slug>.mp3" \
  --export-name <SLUG_UPPER>_BEATMAP
```

Common options:

| flag | purpose |
| --- | --- |
| `--demucs` | Separate drums stem with `htdemucs` before tracking (higher accuracy on dense mixes) |
| `--density easy\|normal\|full` | Tap density (`normal` = 1-beat active + 2-beat calm, default) |
| `--bpm-hint <float>` | Constrain BPM search to `±4 BPM` when auto tempo picks double/half BPM |
| `--first-beat <sec>` | Skip taps before this timestamp (default `0.5`) |
| `--dynamic-grid` | Force dynamic beat tracking for genuine rubato / tempo-changing songs |
| `--palette auto\|bright\|neon\|warm\|nature` | Theme palette for auto choreography |
| `--intensity subtle\|normal\|wild` | Camera choreography intensity |
| `--no-choreography` | Emit taps only (can later run `scripts/generate-choreography.py`) |
| `--preview-audio /tmp/preview.mp3` | Mix click track onto original audio for ear verification |

Other scripts in `scripts/`:
- `scripts/generate-segmented-beatmap.py`: **segment-aware, multi-band,
  human-audible beatmap pipeline** (pure `numpy` + `scipy` + `ffmpeg`, no
  `torch`/`librosa` needed). Automatically segments a track into musical
  sections, checks per-segment local BPM (supporting tempo changes), decomposes
  4 instrument frequency bands (`low` 35–180 Hz, `mid_perc` 200–1400 Hz,
  `bright` 1400–6500 Hz, `air` 6500–12000 Hz) gated by full-mix audibility,
  and selects the clearest playable groove (`tresillo_332`, `groove_5hit`,
  `straight_down`, `straight_back`, `calm_2beat`) per section. Supports
  `--dry-run`, `--report-json`, and optional `--drums-wav` / `--perc-wav` stem
  fusion.
- `scripts/generate-choreography.py`: re-generate camera/theme/hitSounds for an
  existing `.ts` or `.json` beatmap without re-tracking taps.
- `scripts/generate-kick-beatmap.py`: legacy Demucs low-frequency kick-only
  extractor (only use when you specifically want raw kick transients).

## Step 4. Register the Track in the App

Edit `src/game/beatmapLoader.ts`:
1. Import `<SLUG_UPPER>_BEATMAP` from `./beatmaps/<slug>`.
2. Add an entry to `PRESET_BEATMAPS`:
   ```ts
   {
     id: '<slug>',
     label: '<曲名> - <艺人>（相位锁定节拍）',
     beatmap: <SLUG_UPPER>_BEATMAP,
   },
   ```

## Step 5. Audit & Verify (Mandatory)

1. Run the `beatmap-audit-fix` audit on the newly generated map:
   ```bash
   python3 .agents/skills/beatmap-audit-fix/scripts/audit_beatmap.py src/game/beatmaps/<slug>.ts
   ```
   - Expect `OK`, `OK(sync)`, or `OK(poly)`.
   - If `SLIP`, `HALFB`, or `DRIFT` appears, follow the `beatmap-audit-fix`
     skill (`diagnose_beatmap.py` -> `fix_beatmap.py --dry-run` / `--apply`)
     before finishing.
2. Run the `beatmap-choreography` linter on the newly generated map:
   ```bash
   python3 .agents/skills/beatmap-choreography/scripts/lint_choreography.py src/game/beatmaps/<slug>.ts
   ```
   - Expect `OK` (no `[ERR]` overlaps/bounds/unwind; fix any `[WARN]` off-beat
     accents, rapid theme switches, or `hitSounds` lead-time issues).
3. Verify TypeScript & production build:
   ```bash
   pnpm typecheck && pnpm build
   ```
