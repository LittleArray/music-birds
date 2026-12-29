#!/usr/bin/env python3
"""
Audit music-birds beatmap files against their audio tracks.

Checks
  1. Integrity      : monotonic taps, inside the audio, parseable metadata.
  2. Grid regularity: gaps that are not integer multiples of 60/bpm.
  3. Phase segments : taps clustered by where they sit inside the beat period;
                      >=2 clusters means the metrical phase flips mid-song.
  4. Window drift   : sliding-window onset cross-correlation shift relative to
                      the song's reference baseline (the classic slip detector).
  5. Absolute align : per-window onset strength on the taps vs a random-phase
                      control, so "taps land in troughs" is visible even when
                      the grid itself is perfectly regular.
  6. Half-beat test : tap vs tap + period/2 energy in three rhythmic bands.
                      This tells a real half-beat offset (all bands prefer the
                      shift) from syncopation (taps still win a band).

Requires only: python3, numpy, scipy, ffmpeg.

Usage
  python3 audit_beatmap.py src/game/beatmaps/shana.ts
  python3 audit_beatmap.py --all
  python3 audit_beatmap.py --all --brief
  python3 audit_beatmap.py --all --json > report.json

Exit code is 1 when at least one file needs action (ERROR / SLIP / HALFB),
0 otherwise. Pass --strict to also fail on AMBIG / WEAK.
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import re
import subprocess
import sys
from typing import Any, Optional

import numpy as np
from scipy.signal import butter, filtfilt

# --------------------------------------------------------------------------
# Constants shared with fix_beatmap.py / diagnose_beatmap.py
# --------------------------------------------------------------------------

SR = 22050
HOP = 128
WIN = 512
LOW_BAND = (30.0, 160.0)      # kick + bass body
MID_BAND = (250.0, 900.0)     # snare body / low mids
HIGH_BAND = (2000.0, 8000.0)  # hats / snare crack
BANDS = {"low": LOW_BAND, "mid": MID_BAND, "high": HIGH_BAND}

SLIP_TOL_MS = 35.0       # sustained phase error that counts as a slip
GRID_TOL_BEATS = 0.12    # gap tolerance when testing integer-beat spacing
HALF_TOL_MS = 25.0       # a window shift is "half beat" within this distance
DRIFT_TOL_MS = 35.0      # window relative shift that counts as drifted
TAP_SCORE_HALF_MS = 25.0 # +/- window used when sampling onset strength


# --------------------------------------------------------------------------
# Parsing
# --------------------------------------------------------------------------

def parse_beatmap_ts(path: str) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        text = f.read()

    title_m = re.search(r'title:\s*["\']([^"\']+)["\']', text)
    bpm_m = re.search(r"bpm:\s*([0-9]+(?:\.[0-9]+)?)", text)
    audio_m = re.search(r'audioUrl:\s*["\']([^"\']+)["\']', text)
    offset_m = re.search(r"offset:\s*(-?[0-9]+(?:\.[0-9]+)?)", text)
    taps_m = re.search(r"taps:\s*\[([^\]]+)\]", text, re.S)
    header_m = re.search(r"/\*\*(.*?)\*/", text, re.S)

    header = header_m.group(1) if header_m else ""
    grid_mode = None
    if "动态节拍网格" in header:
        grid_mode = "dynamic"
    elif "恒定网格" in header:
        grid_mode = "constant"

    taps = (
        np.array([float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", taps_m.group(1))], dtype=np.float64)
        if taps_m
        else np.array([], dtype=np.float64)
    )

    return {
        "path": path,
        "title": title_m.group(1) if title_m else os.path.basename(path),
        "bpm": float(bpm_m.group(1)) if bpm_m else None,
        "audio_url": audio_m.group(1) if audio_m else None,
        "offset": float(offset_m.group(1)) if offset_m else 0.0,
        "taps": taps,
        "grid_mode": grid_mode,
        "header": header.strip(),
    }


def resolve_audio_path(ts_path: str, audio_url: Optional[str]) -> Optional[str]:
    if not audio_url:
        return None
    rel = audio_url.lstrip("/")
    cur = os.path.dirname(os.path.abspath(ts_path))
    for _ in range(6):
        candidate = os.path.join(cur, "public", rel)
        if os.path.isfile(candidate):
            return candidate
        parent = os.path.dirname(cur)
        if parent == cur:
            break
        cur = parent
    return None


# --------------------------------------------------------------------------
# Audio -> onset envelopes
# --------------------------------------------------------------------------

def decode_audio(path: str, sr: int = SR) -> np.ndarray:
    proc = subprocess.run(
        ["ffmpeg", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(sr), "-"],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    return np.frombuffer(proc.stdout, dtype=np.float32).astype(np.float64)


def onset_envelope(
    y: np.ndarray,
    sr: int = SR,
    hop: int = HOP,
    win: int = WIN,
    band: Optional[tuple[float, float]] = None,
) -> np.ndarray:
    """Positive RMS slope, normalized by its 99th percentile (0..~1)."""
    if band is not None:
        b, a = butter(4, [band[0] / (sr / 2), band[1] / (sr / 2)], btype="band")
        y = filtfilt(b, a, y)
    if len(y) < win + hop:
        return np.zeros(0, dtype=np.float64)
    frames = np.lib.stride_tricks.sliding_window_view(y, win)[::hop]
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    onset = np.maximum(0.0, np.diff(rms, prepend=rms[0]))
    p99 = float(np.percentile(onset, 99))
    if not np.isfinite(p99) or p99 <= 0:
        p99 = 1e-9
    return onset / p99


def combined_envelope(y: np.ndarray, sr: int = SR, hop: int = HOP, win: int = WIN) -> np.ndarray:
    """Kick-weighted envelope used by the window drift detector."""
    low = onset_envelope(y, sr, hop, win, LOW_BAND)
    full = onset_envelope(y, sr, hop, win, None)
    return 0.65 * low + 0.35 * full


def compute_onset_envelope(audio_path: str, sr: int = SR, hop: int = HOP, win: int = WIN):
    """Backwards-compatible helper: decode a file and return (onset, dur, sr, hop)."""
    y = decode_audio(audio_path, sr)
    return combined_envelope(y, sr, hop, win), len(y) / sr, sr, hop


# --------------------------------------------------------------------------
# Grid / phase helpers
# --------------------------------------------------------------------------

def circular_phase_diff(t: np.ndarray, base_phase: float, period: float) -> np.ndarray:
    """Signed phase error in [-period/2, +period/2]."""
    return np.mod(np.asarray(t) - base_phase + 0.5 * period, period) - 0.5 * period


def circular_mean_phase(t: np.ndarray, period: float) -> float:
    """Wrap-around-safe circular mean phase in [0, period)."""
    arr = np.asarray(t, dtype=np.float64)
    if len(arr) == 0:
        return 0.0
    angles = 2.0 * np.pi * (np.mod(arr, period) / period)
    vec = np.mean(np.exp(1j * angles))
    val = float(np.mod(np.angle(vec) / (2.0 * np.pi), 1.0) * period)
    return 0.0 if val >= period - 1e-12 else val


def _is_metrical_shift(rel_ms: float, period: Optional[float]) -> bool:
    """True when a window shift is a clean whole/half/1.5-beat move."""
    if not period:
        return False
    half = period * 500.0
    return any(abs(abs(rel_ms) - k * half) <= HALF_TOL_MS for k in (1, 2, 3))


def onset_score_at(times, onset: np.ndarray, fps: float, half_ms: float = TAP_SCORE_HALF_MS) -> np.ndarray:
    """Onset strength at each time (max inside +/- half_ms to absorb jitter)."""
    if len(onset) == 0:
        return np.zeros(len(np.atleast_1d(times)))
    n = len(onset)
    idx = np.clip(np.round(np.atleast_1d(times) * fps).astype(int), 0, n - 1)
    w = max(1, int(round(half_ms / 1000.0 * fps)))
    out = np.empty(len(idx), dtype=np.float64)
    for j, k in enumerate(idx):
        out[j] = onset[max(0, k - w):min(n, k + w + 1)].max()
    return out


def best_onset_shift(times, onset: np.ndarray, sr: int, hop: int, max_shift: float):
    """Shift (s) maximizing onset strength at `times + shift`; also peak + zero score."""
    fps = sr / hop
    shifts = np.linspace(-max_shift, max_shift, int(round(max_shift * 1000)) + 1)
    n = len(onset)
    idx = np.clip(np.round(np.atleast_1d(times) * fps).astype(int), 0, n - 1)
    best_val, best_sh = -1.0, 0.0
    zero_val = 0.0
    d_idx = np.round(shifts * fps).astype(int)
    for sh, di in zip(shifts, d_idx):
        k = np.clip(idx + di, 0, n - 1)
        val = float(
            np.mean(
                onset[k]
                + 0.5 * onset[np.clip(k - 1, 0, n - 1)]
                + 0.5 * onset[np.clip(k + 1, 0, n - 1)]
            )
        )
        if abs(sh) < 1e-9:
            zero_val = val
        if val > best_val:
            best_val, best_sh = val, float(sh)
    return best_sh, best_val, zero_val


def grid_stats(taps: np.ndarray, period: float, tol_beats: float = GRID_TOL_BEATS) -> dict:
    """How well the tap gaps fall on integer beat multiples."""
    if len(taps) < 2:
        return {"gaps": 0, "off_grid": 0, "off_ratio": 0.0, "max_dev": 0.0, "steps": {}, "worst": []}
    gaps = np.diff(taps)
    beats = gaps / period
    rounded = np.round(beats)
    dev = np.abs(beats - rounded)
    off = dev > tol_beats
    frac = np.mod(beats, 1.0)
    half_share = float(np.mean(np.abs(frac[off] - 0.5) <= 0.1)) if off.any() else 0.0
    steps: dict[str, int] = {}
    for v in np.round(beats, 1):
        steps[str(v)] = steps.get(str(v), 0) + 1
    order = np.argsort(-dev)
    worst = [
        {"idx": int(i), "gap": round(float(gaps[i]), 3), "beats": round(float(beats[i]), 3)}
        for i in order[:6]
        if dev[i] > tol_beats
    ]
    return {
        "gaps": int(len(gaps)),
        "off_grid": int(off.sum()),
        "off_ratio": float(off.mean()),
        "half_share": round(half_share, 3),
        "max_dev": float(dev.max()),
        "steps": dict(sorted(steps.items(), key=lambda kv: float(kv[0]))),
        "worst": worst,
    }


def _densest_phase_cluster(phases: np.ndarray, tol: float, min_taps: int, free: np.ndarray):
    """Return (mask over `free`, center phase) for the densest circular cluster."""
    pts = phases[free]
    d = np.abs(np.mod(pts[:, None] - pts[None, :] + 0.5, 1.0) - 0.5)
    counts = (d <= tol).sum(axis=0)
    k = int(np.argmax(counts))
    if counts[k] < min_taps:
        return None, None
    center = float(pts[k])
    dist = np.abs(np.mod(phases - center + 0.5, 1.0) - 0.5)
    return dist <= tol, center


def phase_segments(taps: np.ndarray, period: float, tol_ms: float = SLIP_TOL_MS, min_taps: int = 6):
    """
    Cluster taps by circular phase and return contiguous runs.

    Each segment: start/end tap index (inclusive), count, phase (ms inside the
    period) and offset_ms relative to the first segment. Runs shorter than 3
    taps are merged into the previous run so tracker hiccups don't spam the
    report.
    """
    taps = np.asarray(taps, dtype=np.float64)
    if len(taps) < max(3, min_taps):
        return []
    ph = np.mod(taps, period) / period
    tol = max(tol_ms / 1000.0 / period, 1e-6)

    assign = np.full(len(taps), -1, dtype=int)
    centers: list[float] = []
    ci = 0
    while True:
        free = np.where(assign < 0)[0]
        if len(free) < min_taps:
            break
        mask, center = _densest_phase_cluster(ph, tol, min_taps, free)
        if mask is None:
            break
        assign[mask] = ci
        centers.append(center)
        ci += 1

    if not centers:
        centers = [float(ph[0])]
        assign[:] = 0
    for i in np.where(assign < 0)[0]:
        dd = [abs(np.mod(ph[i] - c + 0.5, 1.0) - 0.5) for c in centers]
        assign[i] = int(np.argmin(dd))

    # contiguous runs -> merge short ones into the previous run
    runs: list[list[int]] = []
    start = 0
    for i in range(1, len(taps) + 1):
        if i == len(taps) or assign[i] != assign[start]:
            runs.append([start, i - 1, int(assign[start])])
            start = i
    merged: list[list[int]] = []
    for run in runs:
        count = run[1] - run[0] + 1
        if merged and count < 3:
            merged[-1][1] = run[1]
        else:
            merged.append(run)

    segs = []
    for a, b, cidx in merged:
        vec = np.mean(np.exp(2j * np.pi * ph[a:b + 1]))
        seg_phase = float(np.mod(np.angle(vec) / (2 * np.pi), 1.0))
        segs.append(
            {
                "start": int(a),
                "end": int(b),
                "count": int(b - a + 1),
                "t0": round(float(taps[a]), 3),
                "t1": round(float(taps[b]), 3),
                "phase": round(seg_phase * period, 4),
                "phase_ms": round(seg_phase * period * 1000.0, 1),
                "offset_ms": 0.0,
                "cluster": cidx,
            }
        )
    if segs:
        ref = reference_segment(segs)
        for s in segs:
            off = np.mod((s["phase"] - ref["phase"]) / period + 0.5, 1.0) - 0.5
            s["offset_ms"] = round(float(off) * period * 1000.0, 1)
    return segs


def reference_segment(segs: list[dict], min_taps: int = 6) -> Optional[dict]:
    """Segment that anchors the metrical phase: the first long-enough one.

    The opening of a track is what the player locks onto, so a phase flip later
    in the song is measured against it. Falls back to the longest segment when
    the opening is too short to trust.
    """
    if not segs:
        return None
    for s in segs:
        if s["count"] >= min_taps:
            return s
    return max(segs, key=lambda s: s["count"])


def half_beat_bands(y: np.ndarray, taps: np.ndarray, period: float, sr: int = SR) -> dict:
    """Tap-alignment vs tap+half-beat in three rhythmic bands.

    ratio = tap_energy / half_energy. Real tap -> ratio > 1 in the band that
    carries the rhythmic layer the map follows. A genuine *global* half-beat
    offset shows ratio < 1 in every band.
    """
    fps = sr / HOP
    half = period / 2.0
    out = {}
    for name, band in BANDS.items():
        env = onset_envelope(y, sr, HOP, WIN, band)
        tap_e = float(onset_score_at(taps, env, fps).mean()) if len(taps) else 0.0
        half_e = float(onset_score_at(taps + half, env, fps).mean()) if len(taps) else 0.0
        out[name] = {
            "tap": round(tap_e, 4),
            "half": round(half_e, 4),
            "ratio": round(tap_e / max(half_e, 1e-9), 3),
        }
    return out


# --------------------------------------------------------------------------
# File audit
# --------------------------------------------------------------------------

def audit_file(ts_path: str, verbose: bool = True) -> dict:
    info = parse_beatmap_ts(ts_path)
    taps = info["taps"]
    bpm = info["bpm"]
    issues: list[str] = []
    result: dict[str, Any] = {
        "path": ts_path,
        "title": info["title"],
        "bpm": bpm,
        "grid_mode": info["grid_mode"],
        "status": "OK",
        "issues": issues,
    }

    if len(taps) == 0:
        result["status"] = "ERROR"
        issues.append("Empty taps array")
        return result

    offset = float(info.get("offset") or 0.0)
    eff_taps = taps + offset
    period = (60.0 / bpm) if bpm else None
    result["taps"] = int(len(taps))
    result["offset"] = round(offset, 4)
    result["taps_start"] = round(float(eff_taps[0]), 3)
    result["taps_end"] = round(float(eff_taps[-1]), 3)

    # 1. Integrity ---------------------------------------------------------
    diffs = np.diff(taps)
    if np.any(diffs <= 0):
        bad = np.where(diffs <= 0)[0]
        issues.append(f"Non-monotonic taps at indices {bad[:5].tolist()}")

    # 2. Grid regularity ---------------------------------------------------
    if period:
        gs = grid_stats(taps, period)
        result["grid"] = gs
        if gs["off_ratio"] > 0.05:
            if gs["half_share"] >= 0.7:
                issues.append(
                    f"{gs['off_grid']}/{gs['gaps']} gaps sit on half-beats "
                    f"(off the beat grid by design, worst {gs['max_dev']:.2f} beat)"
                )
            else:
                issues.append(
                    f"{gs['off_grid']}/{gs['gaps']} gaps off the beat grid "
                    f"(>{GRID_TOL_BEATS} beat, worst {gs['max_dev']:.2f})"
                )

    # 3. Phase segments + slip --------------------------------------------
    first_slip_idx: Optional[int] = None
    if period:
        segs = phase_segments(taps, period)
        result["segments"] = segs
        if len(segs) > 1:
            moved = [s for s in segs if abs(s["offset_ms"]) >= 20.0]
            if moved:
                result["phase_moves_ms"] = [s["offset_ms"] for s in moved]
        ref_seg = reference_segment(segs) if segs else None
        base_phase = ref_seg["phase"] if ref_seg is not None else None
        if base_phase is None:
            ref_n = max(min(len(taps), 16), len(taps) // 3)
            base_phase = circular_mean_phase(taps[:ref_n], period)
        phase_err = circular_phase_diff(taps, base_phase, period)
        run = 0
        for i, err in enumerate(np.abs(phase_err) > SLIP_TOL_MS / 1000.0):
            if err:
                run += 1
                if run == 3:
                    first_slip_idx = i - 2
                    break
            else:
                run = 0
        result["base_phase_ms"] = round(base_phase * 1000.0, 1)
        if first_slip_idx is not None:
            med_after = float(np.median(phase_err[first_slip_idx:])) * 1000.0
            if abs(med_after) >= 25.0:
                result["first_slip_idx"] = int(first_slip_idx)
                issues.append(
                    f"Phase slip from tap[{first_slip_idx}] "
                    f"({taps[first_slip_idx]:.3f}s, {first_slip_idx / len(taps) * 100:.1f}%): "
                    f"median error after {med_after:+.1f} ms"
                )

    # 4-6. Audio checks ----------------------------------------------------
    audio_path = resolve_audio_path(ts_path, info["audio_url"])
    result["audio"] = os.path.basename(audio_path) if audio_path else None
    window_rows: list[dict] = []
    align_ratios: list[float] = []
    bands: dict = {}
    drift_windows = 0

    if audio_path:
        y = decode_audio(audio_path)
        dur = len(y) / SR
        env = combined_envelope(y)
        fps = SR / HOP
        result["audio_duration"] = round(dur, 3)

        if eff_taps[-1] > dur + 0.05:
            issues.append(f"Last tap ({eff_taps[-1]:.3f}s) exceeds audio duration ({dur:.3f}s)")
        if eff_taps[0] < 0:
            issues.append(f"First tap ({eff_taps[0]:.3f}s) is negative")

        max_sh = 0.49 * (period or 0.3)
        raw: list[dict] = []
        rng = np.random.default_rng(1234)
        for t0 in np.arange(0.0, max(0.0, dur - 2.0), 10.0):
            sub = eff_taps[(eff_taps >= t0) & (eff_taps < t0 + 12.0)]
            if len(sub) < 4:
                continue
            sh, peak, _ = best_onset_shift(sub, env, SR, HOP, max_sh)
            e = float(onset_score_at(sub, env, fps).mean())
            e_best = float(onset_score_at(sub + sh, env, fps).mean())
            rand = float(
                np.mean([onset_score_at(sub + rng.uniform(-0.5, 0.5, len(sub)) * (period or 0.5), env, fps).mean() for _ in range(6)])
            )
            raw.append(
                {
                    "t0": t0,
                    "n": int(len(sub)),
                    "shift": sh,
                    "peak": peak,
                    "e": e,
                    "e_best": e_best,
                    "rand": rand,
                }
            )

        strong = [w for w in raw if w["e"] >= 0.45]
        if len(strong) < 3:
            strong = sorted(raw, key=lambda w: -w["e"])[:3]
        baseline = float(np.median([w["shift"] for w in strong[:3]])) if strong else 0.0

        drift_run = 0
        drift_runs: list[dict] = []
        run_start: Optional[int] = None
        for idx, w in enumerate(raw):
            rel_ms = (w["shift"] - baseline) * 1000.0
            gain = w["e_best"] / max(w["e"], 1e-9)
            metrical = _is_metrical_shift(rel_ms, period)
            flagged = abs(rel_ms) > DRIFT_TOL_MS and gain >= 1.25 and metrical
            if flagged and run_start is None:
                run_start = idx
            if not flagged and run_start is not None:
                drift_runs.append({"start": run_start, "end": idx - 1, "len": idx - run_start})
                run_start = None
            ratio = w["e"] / max(w["rand"], 1e-9)
            align_ratios.append(ratio)
            note = ""
            if flagged:
                note = "DRIFT(half)" if period and abs(abs(rel_ms) - period * 500.0) <= HALF_TOL_MS else "DRIFT"
            if run_start is not None and idx == len(raw) - 1:
                drift_runs.append({"start": run_start, "end": idx, "len": idx - run_start + 1})
            window_rows.append(
                {
                    "t0": int(w["t0"]),
                    "n": w["n"],
                    "shift_ms": round(w["shift"] * 1000.0, 1),
                    "rel_ms": round(rel_ms, 1),
                    "energy": round(w["e"], 2),
                    "best": round(w["e_best"], 2),
                    "gain": round(gain, 2),
                    "align": round(ratio, 2),
                    "note": note,
                }
            )
        drift_windows = sum(r["len"] for r in drift_runs if r["len"] >= 2)
        result["windows"] = window_rows
        result["baseline_shift_ms"] = round(baseline * 1000.0, 1)
        result["drift_windows"] = drift_windows
        result["drift_runs"] = drift_runs

        if period:
            bands = half_beat_bands(y, eff_taps, period)
            result["bands"] = bands

        if align_ratios:
            result["align_ratio_mean"] = round(float(np.mean(align_ratios)), 2)
            result["align_weak_frac"] = round(float(np.mean(np.array(align_ratios) < 1.0)), 2)
    else:
        issues.append("Audio file not found (skipped onset checks)")

    # Verdict --------------------------------------------------------------
    actionable = False
    note = ""
    band_max = max((v["ratio"] for v in bands.values()), default=None)
    if any("Non-monotonic" in i or "Empty" in i or "exceeds audio" in i or "is negative" in i for i in issues):
        status = "ERROR"
        actionable = True
    elif "first_slip_idx" in result and audio_path:
        align_mean = float(np.mean(align_ratios)) if align_ratios else 0.0
        align_weak = float(np.mean(np.array(align_ratios) < 1.0)) if align_ratios else 1.0
        all_bands_ok = bool(bands) and all(v["ratio"] >= 1.10 for v in bands.values())
        if align_mean >= 1.50 and align_weak == 0.0 and drift_windows == 0 and all_bands_ok:
            status = "OK(poly)"
            actionable = False
            note = (
                f"multi-phase instrumental/polyrhythmic pattern anchored across all bands "
                f"(align {align_mean:.2f}x, 0 drifted windows); do NOT re-lock"
            )
        else:
            # Check if a clean tail segment's phase shift exists in the audio itself
            segs = result.get("segments") or []
            audio_phase_shift_ratio = None
            if len(segs) >= 2 and segs[-1]["count"] >= 25 and abs(segs[-1]["offset_ms"]) >= 35.0:
                tail_seg = segs[-1]
                tail_taps = eff_taps[tail_seg["start"] : tail_seg["end"] + 1]
                low_env = onset_envelope(y, SR, HOP, WIN, LOW_BAND)
                fps = SR / HOP
                actual_odf = float(onset_score_at(tail_taps, low_env, fps).mean())
                extrap_odf = float(
                    onset_score_at(tail_taps - tail_seg["offset_ms"] / 1000.0, low_env, fps).mean()
                )
                if extrap_odf > 1e-6:
                    audio_phase_shift_ratio = actual_odf / extrap_odf
            if audio_phase_shift_ratio is not None and audio_phase_shift_ratio >= 1.15 and align_mean >= 1.35:
                status = "PHASE_SHIFT"
                actionable = False
                note = (
                    f"tail phase shift exists in audio (low-band ODF {audio_phase_shift_ratio:.2f}x "
                    f"vs head lattice); do NOT bulk-relock tail, inspect bridge only"
                )
            else:
                status = "SLIP"
                actionable = True
                note = "internal phase flip; re-lock with fix_beatmap.py"
    elif "first_slip_idx" in result:
        status = "SLIP(no-audio)"
        note = "grid self-inconsistent, but audio missing: verify before repair"
    elif band_max is not None and band_max < 0.90:
        status = "HALFB"
        actionable = True
        note = "taps lose to +half beat in every band: global half-beat offset"
    elif drift_windows >= 2:
        winner = max(bands.items(), key=lambda kv: kv[1]["ratio"])[0] if bands else None
        if band_max is not None and band_max >= 1.20:
            status = "OK(sync)"
            note = (
                f"consecutive window drift explained by syncopation: taps still win "
                f"the {winner} band ({band_max:.2f}x)"
            )
        else:
            status = "DRIFT"
            actionable = True
            note = "consecutive window drift, bands inconclusive: run diagnose_beatmap.py"
    elif align_ratios and float(np.mean(align_ratios)) < 1.15 and float(np.mean(np.array(align_ratios) < 1.0)) >= 0.35:
        status = "WEAK"
        note = "taps land in low-onset positions; run diagnose_beatmap.py"
    elif not audio_path:
        status = "OK(no-audio)"
        note = "structural checks passed; audio missing so onset checks were skipped"
    else:
        status = "OK"

    result["status"] = status
    result["actionable"] = actionable
    result["needs_look"] = status in ("WEAK", "SLIP(no-audio)", "PHASE_SHIFT")
    if note:
        result["note"] = note

    if verbose:
        _print_report(result, window_rows=window_rows, bands=bands)
    return result


def _print_report(r: dict, window_rows: list[dict], bands: dict) -> None:
    print(f"\n=== [{r['status']}] {r['title']} ({os.path.basename(r['path'])}) ===")
    mode = f" | grid={r['grid_mode']}" if r["grid_mode"] else ""
    print(f"BPM: {r['bpm']} | Taps: {r.get('taps')} ({r.get('taps_start')}s .. {r.get('taps_end')}s){mode}")
    if r.get("audio_duration"):
        print(f"Audio: {r['audio']} ({r['audio_duration']}s)")
    for iss in r["issues"]:
        print(f"  ! {iss}")

    gs = r.get("grid")
    if gs and gs["gaps"]:
        print(
            f"  Grid gaps: {gs['gaps']} | off-grid {gs['off_grid']} ({gs['off_ratio'] * 100:.1f}%) "
            f"| max dev {gs['max_dev']:.2f} beat | steps {gs['steps']}"
        )

    segs = r.get("segments") or []
    if len(segs) > 1:
        print("  Phase segments:")
        for s in segs:
            print(
                f"    tap[{s['start']:>3}..{s['end']:<3}] {s['t0']:8.3f}-{s['t1']:8.3f}s "
                f"n={s['count']:3d} phase={s['phase_ms']:7.1f}ms offset={s['offset_ms']:+7.1f}ms"
            )
    elif segs:
        print(f"  Phase: single cluster ({segs[0]['count']} taps, phase {segs[0]['phase_ms']:.1f}ms)")

    if bands:
        parts = [f"{k}={v['ratio']:.2f}x" for k, v in bands.items()]
        print(
            f"  Half-beat bands (tap/half): {' '.join(parts)}"
            f"  -> {'taps anchored' if max(v['ratio'] for v in bands.values()) >= 1.2 else 'HALF-BEAT suspect'}"
        )

    if r.get("align_ratio_mean") is not None:
        print(
            f"  Absolute alignment: mean {r['align_ratio_mean']:.2f}x random, "
            f"{r['align_weak_frac'] * 100:.0f}% windows below random"
        )

    if window_rows:
        print("  Window(s)   Taps  Shift    RelShift  Hit   Best  Gain  Align  Note")
        for w in window_rows:
            print(
                f"  {w['t0']:3d}..{w['t0'] + 12:3d}s   {w['n']:3d}   {w['shift_ms']:+7.1f}ms "
                f"{w['rel_ms']:+8.1f}ms  {w['energy']:4.2f}  {w['best']:4.2f}  {w['gain']:4.2f}  "
                f"{w['align']:5.2f}  {w['note']}"
            )
    if r.get("note"):
        print(f"  -> {r['note']}")


def _summary_line(r: dict) -> str:
    if r["issues"]:
        note = "; ".join(r["issues"][:2])
    else:
        note = "aligned with audio"
    if r.get("note"):
        note = r["note"]
    extra = ""
    if r.get("bpm") and r.get("grid"):
        extra = f" (bpm={r['bpm']}, taps={r.get('taps')})"
    return f"  [{r['status']:11s}] {os.path.basename(r['path']):24s} {note}{extra}"


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit music-birds beatmaps against audio.")
    parser.add_argument("files", nargs="*", help="Beatmap .ts file(s) to audit")
    parser.add_argument("--all", action="store_true", help="Audit all src/game/beatmaps/*.ts")
    parser.add_argument("--brief", action="store_true", help="Only print the summary table")
    parser.add_argument("--json", action="store_true", help="Emit a JSON report instead of text")
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit non-zero for AMBIG / WEAK as well (default: only ERROR / SLIP / HALFB)",
    )
    args = parser.parse_args()

    targets = list(args.files)
    if args.all:
        targets = sorted(glob.glob("src/game/beatmaps/*.ts"))
    if not targets:
        parser.print_help()
        return 1

    results = [audit_file(p, verbose=not (args.brief or args.json)) for p in targets]

    if args.json:
        print(json.dumps([{k: v for k, v in r.items() if k not in ("windows",)} for r in results], ensure_ascii=False, indent=2))
        has_action = any(r.get("actionable") for r in results)
        has_warn = any(r.get("needs_look") for r in results)
        return 1 if (has_action or (args.strict and has_warn)) else 0

    if len(results) > 1 or args.brief:
        print("\n=== SUMMARY ===")
        for r in results:
            print(_summary_line(r))
        action = [r for r in results if r.get("actionable")]
        warn = [r for r in results if r.get("needs_look")]
        print(
            f"\n{len(results)} file(s): "
            f"{len(action)} need action, {len(warn)} need a look, "
            f"{len(results) - len(action) - len(warn)} clean"
        )

    has_action = any(r.get("actionable") for r in results)
    has_warn = any(r.get("needs_look") for r in results)
    return 1 if (has_action or (args.strict and has_warn)) else 0


if __name__ == "__main__":
    sys.exit(main())
