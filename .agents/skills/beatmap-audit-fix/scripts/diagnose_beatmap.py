#!/usr/bin/env python3
"""
Second-opinion diagnostic for one beatmap: is the drift a real timing bug or
just syncopation?

`audit_beatmap.py` answers "does this file need action?" with a coarse verdict.
When a file lands on SLIP / DRIFT / HALFB / WEAK, this script shows the evidence
you need to decide:

  * phase segments      - where the metrical phase flips (if it does)
  * grid regularity     - tap gaps vs integer beats (rubato vs jitter)
  * band alignment      - tap vs tap+half beat in low/mid/high bands. A real
                          global half-beat offset loses every band; a map that
                          follows a syncopated layer still wins one of them.
  * global shift scan   - top accent phases the whole song would rather follow
  * per-section table   - phase error, best local shift, gain, verdict

Requires only: python3, numpy, scipy, ffmpeg.

Usage
  python3 diagnose_beatmap.py src/game/beatmaps/last-day.ts
  python3 diagnose_beatmap.py src/game/beatmaps/*.ts --window 20
  python3 diagnose_beatmap.py src/game/beatmaps/shana.ts --json
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from audit_beatmap import (  # noqa: E402
    BANDS,
    HALF_TOL_MS,
    HOP,
    SR,
    circular_mean_phase,
    circular_phase_diff,
    combined_envelope,
    decode_audio,
    grid_stats,
    half_beat_bands,
    onset_envelope,
    onset_score_at,
    parse_beatmap_ts,
    phase_segments,
    reference_segment,
    resolve_audio_path,
)

ALIGN_TOL_MS = 40.0   # |best shift| under this counts as "aligned"
GAIN_TOL = 1.20       # energy improvement needed to call a shift meaningful


def _print_structure(out: dict, segs: list[dict], gs: dict) -> None:
    print(
        f"Grid: {gs['gaps']} gaps | off-grid {gs['off_grid']} ({gs['off_ratio'] * 100:.1f}%) "
        f"| steps {gs['steps']}"
    )
    if gs["worst"]:
        print("      worst gaps: " + ", ".join(f"#{w['idx']} {w['beats']:.2f}b" for w in gs["worst"][:4]))
    print(f"Reference phase: {out['reference_phase_ms']}ms")
    if len(segs) > 1:
        print("Phase segments:")
        for s in segs:
            print(
                f"  tap[{s['start']:>3}..{s['end']:<3}] {s['t0']:8.3f}-{s['t1']:8.3f}s "
                f"n={s['count']:3d} phase={s['phase_ms']:7.1f}ms offset={s['offset_ms']:+7.1f}ms"
            )
    else:
        print(f"Phase segments: single cluster (n={segs[0]['count'] if segs else out['taps']})")


def _section_rows(taps, perr, env, fps, period, ref_phase, window, dur):
    rows = []
    half = period / 2.0
    max_sh = 0.49 * period
    shifts = np.arange(-max_sh, max_sh + 1e-9, 0.005)
    for t0 in np.arange(0.0, max(0.0, dur - 1.0), window):
        t1 = t0 + window
        m = (taps >= t0) & (taps < t1)
        if int(m.sum()) < 4:
            continue
        sub = taps[m]
        e_tap = float(onset_score_at(sub, env, fps).mean())
        scores = np.array([onset_score_at(sub + s, env, fps).mean() for s in shifts])
        k = int(np.argmax(scores))
        sh = float(shifts[k])
        e_best = float(scores[k])
        gain = e_best / max(e_tap, 1e-9)
        if abs(sh) <= ALIGN_TOL_MS / 1000.0:
            verdict = "aligned" if gain < GAIN_TOL else "late/early"
        elif abs(abs(sh) - half) <= HALF_TOL_MS / 1000.0:
            verdict = "half-beat" if gain >= GAIN_TOL else "weak"
        elif gain >= GAIN_TOL:
            verdict = "other shift"
        else:
            verdict = "aligned"
        rows.append(
            {
                "t0": int(t0),
                "t1": int(t1),
                "taps": int(m.sum()),
                "phase_ms": round(float(np.median(perr[m])) * 1000.0, 1),
                "shift_ms": round(sh * 1000.0, 1),
                "hit": round(e_tap, 2),
                "best": round(e_best, 2),
                "gain": round(gain, 2),
                "verdict": verdict,
            }
        )
    return rows


def _global_shift_scan(taps, env, fps, period, top=3):
    half = period / 2.0
    shifts = np.arange(-half, half + 1e-9, 0.005)
    scores = np.array([onset_score_at(taps + s, env, fps).mean() for s in shifts])
    peaks = []
    for i in range(1, len(scores) - 1):
        if scores[i] >= scores[i - 1] and scores[i] >= scores[i + 1]:
            peaks.append((float(shifts[i]), float(scores[i])))
    peaks.sort(key=lambda kv: -kv[1])
    chosen = []
    for sh, sc in peaks:
        if all(abs(sh - c[0]) > 0.12 for c in chosen):
            chosen.append((sh, sc))
        if len(chosen) >= top:
            break
    base = float(onset_score_at(taps, env, fps).mean())
    return {
        "baseline": round(base, 3),
        "peaks": [
            {
                "shift_ms": round(sh * 1000.0, 1),
                "score": round(sc, 3),
                "gain": round(sc / max(base, 1e-9), 2),
            }
            for sh, sc in chosen
        ],
    }


def diagnose_file(path: str, window: float = 20.0, verbose: bool = True) -> dict:
    info = parse_beatmap_ts(path)
    taps = info["taps"]
    bpm = info["bpm"]
    out: dict = {
        "path": path,
        "title": info["title"],
        "bpm": bpm,
        "grid_mode": info["grid_mode"],
        "taps": int(len(taps)),
    }
    if not bpm or len(taps) < 4:
        out["error"] = "need a valid bpm and at least 4 taps"
        return out

    period = 60.0 / bpm
    out["period_ms"] = round(period * 1000.0, 1)
    out["taps_range"] = [round(float(taps[0]), 3), round(float(taps[-1]), 3)]
    gs = grid_stats(taps, period)
    out["grid"] = gs

    segs = phase_segments(taps, period)
    out["segments"] = segs
    ref = reference_segment(segs) if segs else None
    ref_phase = ref["phase"] if ref else circular_mean_phase(taps, period)
    out["reference_phase_ms"] = round(ref_phase * 1000.0, 1)
    perr = circular_phase_diff(taps, ref_phase, period)
    offset = float(info.get("offset") or 0.0)
    eff_taps = taps + offset

    audio_path = resolve_audio_path(path, info["audio_url"])
    out["audio"] = os.path.basename(audio_path) if audio_path else None
    if not audio_path:
        if verbose:
            print(f"\n=== {info['title']} ({os.path.basename(path)}) ===")
            print(
                f"BPM {bpm:g} | period {period * 1000:.1f}ms | taps {len(taps)} "
                f"({eff_taps[0]:.3f}..{eff_taps[-1]:.3f}s) | grid={info['grid_mode']}"
            )
            _print_structure(out, segs, gs)
        segs_off = [s for s in segs if abs(s["offset_ms"]) >= 20.0]
        out["verdict"] = "phase flip (no audio)" if segs_off else "structural only"
        out["reasons"] = ["audio file not found: onset checks skipped"]
        if segs_off:
            out["reasons"].insert(
                0,
                "metrical phase moves mid-song: "
                + ", ".join(f"{s['offset_ms']:+.0f}ms @{s['t0']:.1f}s" for s in segs_off),
            )
        if verbose:
            print(f"\nVerdict: {out['verdict']}")
            for r in out["reasons"]:
                print(f"  - {r}")
        return out

    y = decode_audio(audio_path)
    dur = len(y) / SR
    out["audio_duration"] = round(dur, 3)
    env = combined_envelope(y)
    fps = SR / HOP

    out["bands"] = half_beat_bands(y, eff_taps, period)
    out["global_scan"] = _global_shift_scan(eff_taps, env, fps, period)
    out["sections"] = _section_rows(eff_taps, perr, env, fps, period, ref_phase, window, dur)

    # ---- verdict ---------------------------------------------------------
    band_max = max(v["ratio"] for v in out["bands"].values())
    band_best = max(out["bands"].items(), key=lambda kv: kv[1]["ratio"])[0]
    segs_off = [s for s in segs if abs(s["offset_ms"]) >= 20.0]
    section_verdicts = [s["verdict"] for s in out["sections"]]
    half_sections = section_verdicts.count("half-beat")
    peaks = out["global_scan"]["peaks"]
    global_best = peaks[0] if peaks else None
    reasons = []
    verdict = "aligned"

    if segs_off:
        chaotic = sum(1 for s in segs_off if s["count"] < 8) >= 2
        verdict = "phase unstable" if chaotic else "phase flip"
        shown = segs_off[:4]
        reasons.append(
            ("metrical phase wanders mid-song: " if chaotic else "metrical phase moves mid-song: ")
            + ", ".join(f"{s['offset_ms']:+.0f}ms @{s['t0']:.1f}s (n={s['count']})" for s in shown)
            + (" ..." if len(segs_off) > len(shown) else "")
        )
    if band_max < 0.90:
        verdict = "global half-beat offset"
        reasons.append(
            f"tap loses to tap+half in every band (best {band_best}={band_max:.2f}x)"
        )
    elif band_max >= 1.20:
        reasons.append(f"taps anchored in {band_best} band ({band_max:.2f}x vs half-beat)")
    else:
        reasons.append(f"band evidence weak (best {band_best}={band_max:.2f}x)")

    metrical = bool(
        global_best
        and any(
            abs(abs(global_best["shift_ms"]) - k * period * 500.0) <= HALF_TOL_MS
            for k in (1, 2, 3)
        )
    )
    if (
        verdict == "aligned"
        and global_best is not None
        and metrical
        and global_best["gain"] >= 1.35
        and band_max < 1.20
    ):
        verdict = "global shift suspect"
        reasons.append(
            f"whole-song scan prefers {global_best['shift_ms']:+.0f}ms "
            f"(gain {global_best['gain']:.2f}x) and no band anchors the taps"
        )
    if half_sections and verdict == "aligned":
        reasons.append(
            f"{half_sections} section(s) prefer a half-beat shift: syncopated accents, "
            f"not a timing bug while {band_best} stays anchored"
        )

    out["verdict"] = verdict
    out["reasons"] = reasons

    if verbose:
        print(f"\n=== {info['title']} ({os.path.basename(path)}) ===")
        print(
            f"BPM {bpm:g} | period {period * 1000:.1f}ms | taps {len(taps)} "
            f"({taps[0]:.3f}..{taps[-1]:.3f}s) | audio {dur:.1f}s | grid={info['grid_mode']}"
        )
        _print_structure(out, segs, gs)
    if verbose:
        print(f"Band alignment (period/2 = {period * 500:.1f}ms):")
        for name, v in out["bands"].items():
            lo, hi = BANDS[name]
            mark = "  <- anchored" if v["ratio"] >= 1.2 else ("  <- tap loses" if v["ratio"] < 0.9 else "")
            print(
                f"  {name:4s} {lo:>5.0f}-{hi:<5.0f}Hz tap {v['tap']:.2f}  half {v['half']:.2f}  "
                f"ratio {v['ratio']:.2f}{mark}"
            )
        print("Global shift scan (whole song, +-half beat):")
        print(f"  at taps: {out['global_scan']['baseline']:.2f}")
        for p in out["global_scan"]["peaks"]:
            print(f"  {p['shift_ms']:+7.1f}ms -> {p['score']:.2f} (gain {p['gain']:.2f}x)")
        print(f"Per-section ({window:g}s):")
        print("  start   taps  phaseErr  shift    hit  best  gain  verdict")
        for s in out["sections"]:
            print(
                f"  {s['t0']:3d}s   {s['taps']:4d}  {s['phase_ms']:+7.1f}ms {s['shift_ms']:+7.1f}ms "
                f"{s['hit']:4.2f}  {s['best']:4.2f}  {s['gain']:4.2f}  {s['verdict']}"
            )
        print(f"\nVerdict: {verdict}")
        for r in reasons:
            print(f"  - {r}")
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description="Diagnose a music-birds beatmap's timing evidence.")
    parser.add_argument("files", nargs="+", help="Beatmap .ts file(s)")
    parser.add_argument("--window", type=float, default=20.0, help="Section length in seconds (default 20)")
    parser.add_argument("--json", action="store_true", help="Emit JSON instead of text")
    args = parser.parse_args()

    targets: list[str] = []
    for f in args.files:
        targets.extend(sorted(glob.glob(f)))
    if not targets:
        parser.error("no files matched")

    payload = [diagnose_file(p, window=args.window, verbose=not args.json) for p in targets]
    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
