#!/usr/bin/env python3
"""
Repair music-birds beatmap tap timing.

Three repair modes
  steps  (default) Re-lock taps[from_index:] onto the beat lattice anchored at a
                   reference phase, preserving the 1-beat / 2-beat step pattern.
                   Use for dynamic-tracker phase flips.
  snap             Move every tap in the repaired range to its nearest lattice
                   position (max move: half a beat, no cumulative drift). Use for
                   jittery tails where the step pattern itself is unreliable.
  --shift-all      Shift the whole map by a fixed amount (seconds, or "half" /
                   "-half"). Use for a global half-beat offset.

`events` and `hitSounds` timestamps are shifted with the taps using a piecewise
linear mapping (exactly on taps, interpolated between them, untouched before the
first tap). Every run validates the result; nothing is written unless it passes
(or --force is given).

Usage
  fix_beatmap.py src/game/beatmaps/shana.ts --dry-run
  fix_beatmap.py src/game/beatmaps/shana.ts --apply
  fix_beatmap.py src/game/beatmaps/x.ts --mode snap --from-index 192 --dry-run
  fix_beatmap.py src/game/beatmaps/x.ts --shift-all half --apply
  fix_beatmap.py src/game/beatmaps/x.ts --ref dominant --apply
"""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from typing import Optional

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from audit_beatmap import (  # noqa: E402
    GRID_TOL_BEATS,
    SLIP_TOL_MS,
    circular_mean_phase,
    circular_phase_diff,
    parse_beatmap_ts,
    phase_segments,
    reference_segment,
    resolve_audio_path,
)

MAX_STEP_BEATS = 2        # project convention: taps sit 1 or 2 beats apart
MIN_SNAP_GAP_BEATS = 0.5  # never squeeze two taps closer than this


# --------------------------------------------------------------------------
# Formatting / mapping helpers
# --------------------------------------------------------------------------

def format_taps_block(taps: np.ndarray) -> str:
    lines = []
    for start in range(0, len(taps), 10):
        chunk = ", ".join(f"{v:.3f}" for v in taps[start:start + 10])
        lines.append(f"    {chunk},")
    return "taps: [\n" + "\n".join(lines) + "\n  ]"


def _fmt(v: float, decimals: int) -> str:
    s = f"{v:.{decimals}f}"
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s or "0"


def map_times_piecewise(times, old_taps: np.ndarray, new_taps: np.ndarray) -> list[float]:
    """Map event times: exact on taps, linear between, untouched before tap 0."""
    xs = np.asarray(old_taps, dtype=np.float64)
    delta = np.asarray(new_taps, dtype=np.float64) - xs
    out: list[float] = []
    for t in times:
        t = float(t)
        if t <= xs[0]:
            out.append(t)
        elif t >= xs[-1]:
            out.append(t + float(delta[-1]))
        else:
            out.append(t + float(np.interp(t, xs, delta)))
    return out


def shift_blocks(text: str, old_taps: np.ndarray, new_taps: np.ndarray, shift_events: bool = True) -> tuple[str, int, int]:
    if not shift_events:
        return text, 0, 0
    n_ev = n_hs = 0

    ev_m = re.search(r"(events:\s*\[)(.*?)(\n\s*\],)", text, re.S)
    if ev_m:
        times = [float(x) for x in re.findall(r"\{\s*t:\s*(-?\d+(?:\.\d+)?)", ev_m.group(2))]
        mapped = iter(map_times_piecewise(times, old_taps, new_taps))

        def repl_ev(m: re.Match) -> str:
            nonlocal n_ev
            val = next(mapped)
            n_ev += 1
            return f"{m.group(1)}{_fmt(val, 3)}"

        body = re.sub(r"(\{\s*t:\s*)(-?\d+(?:\.\d+)?)", repl_ev, ev_m.group(2))
        text = text[: ev_m.start(2)] + body + text[ev_m.end(2):]

    hs_m = re.search(r"(hitSounds:\s*\[)(.*?)(\n\s*\],)", text, re.S)
    if hs_m:
        times = [float(x) for x in re.findall(r"\b(?:from|to):\s*(-?\d+(?:\.\d+)?)", hs_m.group(2))]
        mapped = iter(map_times_piecewise(times, old_taps, new_taps))

        def repl_hs(m: re.Match) -> str:
            nonlocal n_hs
            val = next(mapped)
            n_hs += 1
            return f"{m.group(1)}{_fmt(val, 2)}"

        body = re.sub(r"(\b(?:from|to):\s*)(-?\d+(?:\.\d+)?)", repl_hs, hs_m.group(2))
        text = text[: hs_m.start(2)] + body + text[hs_m.end(2):]

    return text, n_ev, n_hs


# --------------------------------------------------------------------------
# Repair modes
# --------------------------------------------------------------------------

def relock_steps(taps: np.ndarray, from_idx: int, base_phase: float, period: float) -> np.ndarray:
    """Walk forward preserving integer beat steps (1-beat / 2-beat sparsity)."""
    new = taps.copy()
    if from_idx == 0:
        k = round((taps[0] - base_phase) / period)
        new[0] = round(base_phase + k * period, 3)
        start = 1
    else:
        k = round((taps[from_idx - 1] - base_phase) / period)
        start = from_idx
    for i in range(start, len(taps)):
        step = max(1, round((taps[i] - taps[i - 1]) / period))
        k += step
        new[i] = round(base_phase + k * period, 3)
    return new


def snap_to_grid(taps: np.ndarray, from_idx: int, base_phase: float, period: float) -> np.ndarray:
    """Move each tap to its nearest lattice slot (no cumulative drift)."""
    new = taps.copy()
    min_gap = MIN_SNAP_GAP_BEATS * period
    for i in range(from_idx, len(taps)):
        cand = base_phase + round((taps[i] - base_phase) / period) * period
        while i > 0 and cand < new[i - 1] + min_gap - 1e-9:
            cand += period
        new[i] = round(cand, 3)
    return new


def shift_all(taps: np.ndarray, delta: float) -> np.ndarray:
    return np.round(taps + delta, 3)


# --------------------------------------------------------------------------
# Reference phase selection
# --------------------------------------------------------------------------

def choose_reference(info: dict, taps: np.ndarray, period: float, args) -> tuple[float, str]:
    if args.ref_phase is not None:
        return float(args.ref_phase) % period, f"--ref-phase {args.ref_phase}s"
    if args.ref_end is not None:
        ref_end = max(2, min(args.ref_end, len(taps)))
        return circular_mean_phase(taps[:ref_end], period), f"circular mean of taps[:{ref_end}] (--ref-end)"
    if args.ref_index is not None:
        i = int(np.clip(args.ref_index, 0, len(taps) - 1))
        lo, hi = max(0, i - 2), min(len(taps), i + 3)
        return circular_mean_phase(taps[lo:hi], period), f"tap[{i}] neighborhood"

    segs = phase_segments(taps, period)
    if not segs:
        return circular_mean_phase(taps, period), "circular mean phase (no segments)"
    if args.ref == "dominant":
        seg = max(segs, key=lambda s: s["count"])
        return float(seg["phase"]), f"dominant segment tap[{seg['start']}..{seg['end']}] (n={seg['count']})"
    seg = reference_segment(segs)
    return float(seg["phase"]), f"opening segment tap[{seg['start']}..{seg['end']}] (n={seg['count']})"


# --------------------------------------------------------------------------
# Validation
# --------------------------------------------------------------------------

def validate(old: np.ndarray, new: np.ndarray, period: float, from_idx: int) -> dict:
    issues: list[str] = []
    gaps = np.diff(new)
    if np.any(gaps <= 0):
        issues.append("taps are no longer strictly increasing")

    # Check the repaired region including the seam gap at from_idx - 1.
    seam = max(0, from_idx - 1)
    region = slice(seam, None)
    steps = np.round(gaps[region] / period, 3)
    off = np.abs(steps - np.round(steps))
    bad_steps = [
        (int(i) + seam, float(steps[i]))
        for i in np.where((off > 0.06) | (np.round(steps) > MAX_STEP_BEATS))[0]
    ]
    if bad_steps:
        issues.append(
            f"{len(bad_steps)} gap(s) are not 1-2 beat steps "
            f"(worst #{bad_steps[0][0]}={bad_steps[0][1]:.2f} beats)"
        )

    delta = new - old
    changed = int(np.sum(np.abs(delta) > 1e-3))
    result = {
        "issues": issues,
        "changed": changed,
        "max_delta_ms": round(float(np.max(np.abs(delta))) * 1000.0, 1) if len(delta) else 0.0,
        "min_gap": round(float(gaps.min()), 3) if len(gaps) else 0.0,
        "bad_steps": len(bad_steps),
        "from_idx": int(from_idx),
    }
    return result


def audio_duration(ts_path: str, audio_url: Optional[str]) -> Optional[float]:
    ap = resolve_audio_path(ts_path, audio_url)
    if not ap:
        return None
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ap],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            check=True,
            text=True,
        ).stdout.strip()
        return float(out)
    except Exception:
        return None


def bounds_issues(taps: np.ndarray, duration: Optional[float], offset: float = 0.0) -> list[str]:
    eff = taps + offset
    issues = []
    if eff[0] <= 0:
        issues.append(f"first tap is at {eff[0]:.3f}s (<= 0)")
    if duration and eff[-1] > duration + 0.05:
        issues.append(f"last tap {eff[-1]:.3f}s exceeds audio duration {duration:.3f}s")
    return issues


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(description="Repair music-birds beatmap tap timing.")
    parser.add_argument("file", help="Path to src/game/beatmaps/<song>.ts")
    parser.add_argument("--from-index", type=int, default=None, help="First tap index to repair (0-based)")
    parser.add_argument("--ref-end", type=int, default=None, help="Legacy: anchor phase on median of taps[:ref_end]")
    parser.add_argument("--ref", choices=["auto", "dominant"], default="auto",
                        help="auto = opening segment, dominant = largest phase segment")
    parser.add_argument("--ref-index", type=int, default=None, help="Anchor phase on tap[index] neighborhood")
    parser.add_argument("--ref-phase", type=float, default=None, help="Anchor phase in seconds")
    parser.add_argument("--mode", choices=["steps", "snap"], default="steps",
                        help="steps = re-lock lattice preserving 1/2-beat sparsity, snap = nearest slot")
    parser.add_argument("--shift-all", default=None,
                        help="Shift the whole map: seconds, or 'half' / '-half'")
    parser.add_argument("--tol-ms", type=float, default=SLIP_TOL_MS, help="Sustained phase error that counts as a slip")
    parser.add_argument("--bpm", type=float, default=None, help="Override BPM")
    parser.add_argument("--no-events", action="store_true", help="Do not touch events / hitSounds")
    parser.add_argument("--force", action="store_true", help="Write even if validation fails")
    parser.add_argument("--apply", action="store_true", help="Write changes (default: dry-run)")
    parser.add_argument("--dry-run", action="store_true", help="Preview only (default behaviour)")
    args = parser.parse_args()

    info = parse_beatmap_ts(args.file)
    taps = info["taps"].astype(np.float64)
    bpm = args.bpm or info["bpm"]
    if not bpm or len(taps) < 4:
        print("Error: valid bpm and >=4 taps required.", file=sys.stderr)
        return 1
    period = 60.0 / bpm
    duration = audio_duration(args.file, info["audio_url"])

    base_phase, why = choose_reference(info, taps, period, args)
    print(f"File: {args.file}")
    print(f"BPM: {bpm:g} (period {period * 1000:.1f}ms) | taps {len(taps)} "
          f"({taps[0]:.3f}..{taps[-1]:.3f}s)" + (f" | audio {duration:.2f}s" if duration else ""))
    print(f"Reference phase: {base_phase * 1000:.1f}ms  [{why}]")

    segs = phase_segments(taps, period)
    if len(segs) > 1:
        print("Phase segments:")
        for s in segs:
            off_ms = (np.mod((s["phase"] - base_phase) / period + 0.5, 1.0) - 0.5) * period * 1000.0
            flag = "  <- moved" if abs(off_ms) >= 20.0 else ""
            print(
                f"  tap[{s['start']:>3}..{s['end']:<3}] {s['t0']:8.3f}-{s['t1']:8.3f}s "
                f"n={s['count']:3d} phase={s['phase_ms']:7.1f}ms offset={off_ms:+7.1f}ms{flag}"
            )

    # ---- whole-map shift mode -------------------------------------------
    if args.shift_all is not None:
        if args.shift_all == "half":
            delta = period / 2.0
        elif args.shift_all == "-half":
            delta = -period / 2.0
        else:
            try:
                delta = float(args.shift_all)
            except ValueError:
                print(f"Error: --shift-all expects seconds / half / -half, got {args.shift_all!r}", file=sys.stderr)
                return 1
        new = shift_all(taps, delta)
        mode_label = f"shift-all {delta * 1000:+.1f}ms"
        from_idx = 0
    else:
        phase_err = circular_phase_diff(taps, base_phase, period)
        slip = None
        run = 0
        for i, bad in enumerate(np.abs(phase_err) > args.tol_ms / 1000.0):
            if bad:
                run += 1
                if run == 3:
                    slip = i - 2
                    break
            else:
                run = 0
        if args.from_index is not None:
            from_idx = args.from_index
        elif slip is not None:
            from_idx = slip
        else:
            from_idx = None

        if from_idx is None:
            print(
                f"\nNo sustained phase slip (> {args.tol_ms:g}ms) found against the reference phase. "
                "Nothing to repair."
            )
            print("Hint: use --ref dominant / --ref-index / --ref-phase to target another phase, "
                  "or --shift-all half for a global half-beat move.")
            return 0
        if from_idx < 0 or from_idx >= len(taps):
            print(f"Error: --from-index {from_idx} is out of range for {len(taps)} taps.", file=sys.stderr)
            return 1

        if args.mode == "steps":
            new = relock_steps(taps, from_idx, base_phase, period)
        else:
            new = snap_to_grid(taps, from_idx, base_phase, period)
        mode_label = f"mode={args.mode} from tap[{from_idx}]"

    # ---- report ----------------------------------------------------------
    delta = (new - taps) * 1000.0
    print(f"\nRepair plan: {mode_label}")
    print(f"Changed taps: {int(np.sum(np.abs(delta) > 1e-3))} | max move {np.max(np.abs(delta)):.1f}ms")
    print("  idx    old        new        delta      new_gap")
    lo = max(0, (from_idx or 0) - 2)
    hi = min(len(taps), lo + 8)
    for i in range(lo, hi):
        gap_txt = f"{new[i] - new[i - 1]:6.3f}s" if i > 0 else "   --   "
        print(
            f"  {i:4d} {taps[i]:9.3f} {new[i]:9.3f} {delta[i]:+8.1f}ms  {gap_txt}"
        )
    if hi < len(taps):
        print(f"  ... {len(taps) - hi} more")
    block = 20.0
    for t0 in np.arange(0.0, max(taps[-1], 1.0), block):
        m = (taps >= t0) & (taps < t0 + block)
        if int(m.sum()) < 2:
            continue
        print(f"  {t0:3.0f}-{t0 + block:3.0f}s  median move {np.median(delta[m]):+7.1f}ms  n={int(m.sum())}")

    checks = validate(taps, new, period, from_idx or 0)
    checks["issues"] += bounds_issues(new, duration, float(info.get("offset") or 0.0))
    print("\nValidation:")
    print(f"  monotonic: {'ok' if not any('increasing' in i for i in checks['issues']) else 'FAIL'}")
    step_note = "ok (1-2 beats)" if checks["bad_steps"] == 0 else f"{checks['bad_steps']} suspicious"
    print(f"  steps: {step_note}")
    print(f"  min gap: {checks['min_gap']:.3f}s")
    for i in checks["issues"]:
        print(f"  ! {i}")

    ok = not checks["issues"]
    if not ok and not args.force:
        print("\n[ABORT] validation failed; re-run with --force only if you know why.")
        return 1

    if not args.apply:
        print("\n[DRY-RUN] No files modified. Re-run with --apply to save.")
        return 0

    with open(args.file, "r", encoding="utf-8") as f:
        text = f.read()
    taps_block = format_taps_block(new)
    updated, count = re.subn(r"taps:\s*\[[^\]]+\]", taps_block, text, count=1, flags=re.S)
    if count != 1:
        print("Error: failed to locate taps block.", file=sys.stderr)
        return 1

    # keep a pristine copy for the piecewise event mapping
    backup = args.file + ".bak"
    if not os.path.exists(backup):
        with open(backup, "w", encoding="utf-8") as f:
            f.write(text)

    updated, n_ev, n_hs = shift_blocks(updated, taps, new, shift_events=not args.no_events)
    with open(args.file, "w", encoding="utf-8") as f:
        f.write(updated)

    # ---- post-apply verification ----------------------------------------
    after = parse_beatmap_ts(args.file)
    ataps = after["taps"]
    again = validate(taps, ataps, period, from_idx or 0)
    ok_after = (
        len(ataps) == len(taps)
        and not again["issues"]
        and np.allclose(ataps, new, atol=1e-6)
    )
    print(
        f"\n[APPLIED] {args.file} | taps {len(ataps)} | events {n_ev} | hitSounds {n_hs} "
        f"| backup {os.path.basename(backup)}"
    )
    print(f"Post-apply check: {'PASS' if ok_after else 'FAIL'}")
    for i in again["issues"]:
        print(f"  ! {i}")
    if not ok_after:
        print("Restore with: cp " + backup + " " + args.file)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
