#!/usr/bin/env python3
"""
Segment-Aware, Multi-Band, Psychoacoustic-Audibility Beatmap Pipeline
(分段多频段人耳可听制谱管线)

Analyzes an audio track segment by segment from start to finish:
  1. Multi-band decomposition (44.1 kHz via ffmpeg; zero torch/librosa required):
       - low      (35 - 180 Hz)   : kick / 808 / low drum (immune to vocal bleed)
       - mid_perc (200 - 1400 Hz) : snare / tom / plucked fundamentals
       - bright   (1400 - 6500 Hz): guzheng / pipa / woodblock / chimes / piano attacks
       - air      (6500 - 12000Hz): hi-hat / clap / bell harmonics
     Optionally fuses pre-separated --drums-wav and/or --perc-wav (HPSS percussive),
     always gated by Full-Mix Transient Prominence so buried stem hits masked by
     vocals/strings are NEVER charted.
  2. Structural segmentation via multi-band novelty curve (Intro / Verse / Chorus /
     Interlude / Bridge / Finale / Outro).
  3. Per-segment local BPM estimation (supports both studio constant-BPM locking
     and genuine mid-song tempo changes).
  4. Per-segment dominant instrument & groove pattern classification:
       - tresillo_332  (3-3-2 syncopated 3-note loop: 0.00, +0.75, +1.50 beat)
       - groove_5hit   (4-beat 5-hit kick+snare groove: 0.0, 1.0, 1.5, 2.5, 3.0)
       - straight_down (1-beat on-beat downbeats: 0.0, 1.0, 2.0, 3.0)
       - straight_back (1-beat crisp backbeat/woodblock: 0.5, 1.5, 2.5, 3.5)
       - calm_2beat    (2-beat sparse guide: 0.0, 2.0)
  5. Playable seam stitching (enforces --min-gap), detailed per-segment report
     (stdout + optional --report-json), optional click-track preview (--preview-audio),
     and TypeScript beatmap output compatible with music-birds.

Dependencies: python3, numpy, scipy, ffmpeg (pure scientific stack, no torch/librosa).

Example:
  python3 scripts/generate-segmented-beatmap.py \\
    public/audio/xiao-tuan-yuan.mp3 \\
    --dry-run --report-json /tmp/xty-analysis.json

  python3 scripts/generate-segmented-beatmap.py \\
    public/audio/song.mp3 src/game/beatmaps/song.ts \\
    --title "歌名 - 艺人" --audio-url "/audio/song.mp3" --export-name SONG_BEATMAP
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import subprocess
from dataclasses import asdict, dataclass
from typing import Any

import numpy as np
from scipy.signal import butter, find_peaks, sosfiltfilt, stft


SR = 44100
HOP = 128  # 2.902 ms frame resolution
FPS = SR / HOP


@dataclass
class GrooveTemplate:
    name: str
    slots: tuple[int, ...]
    bar_slots: int  # 16 for 4/4 (16th-note grid), 12 for 3/4 or 6/8
    band_weights: dict[str, float]
    parsimony_bonus: float
    allowed_shifts: tuple[int, ...]
    description: str


GROOVE_TEMPLATES: list[GrooveTemplate] = [
    GrooveTemplate(
        name="calm_2beat",
        slots=(0, 8),
        bar_slots=16,
        band_weights={"combined": 1.0},
        parsimony_bonus=0.04,
        allowed_shifts=(0, 4, 8, 12),
        description="稀疏2拍呼吸段(1/3拍)",
    ),
    GrooveTemplate(
        name="backbeat_24",
        slots=(4, 12),
        bar_slots=16,
        band_weights={"mid_perc": 0.50, "air": 0.30, "combined": 0.20},
        parsimony_bonus=0.01,
        allowed_shifts=(0, 4, 8, 12),
        description="2/4拍军鼓/拍手反重拍(R&B/Chill)",
    ),
    GrooveTemplate(
        name="straight_down",
        slots=(0, 4, 8, 12),
        bar_slots=16,
        band_weights={"combined": 0.65, "low": 0.35},
        parsimony_bonus=0.06,
        allowed_shifts=(0, 4, 8, 12),
        description="4/4标准四分正拍",
    ),
    GrooveTemplate(
        name="straight_back",
        slots=(2, 6, 10, 14),
        bar_slots=16,
        band_weights={"combined": 0.55, "bright": 0.25, "air": 0.20},
        parsimony_bonus=0.03,
        allowed_shifts=(0, 4, 8, 12),
        description="轻快反拍/切分拍手",
    ),
    GrooveTemplate(
        name="boom_bap_4hit",
        slots=(0, 4, 10, 12),
        bar_slots=16,
        band_weights={"low": 0.50, "mid_perc": 0.35, "combined": 0.15},
        parsimony_bonus=0.01,
        allowed_shifts=(0, 4, 8, 12),
        description="Hip-Hop/Lo-fi经典Boom-Bap(1,2,3.5,4)",
    ),
    GrooveTemplate(
        name="anthem_dotted_4",
        slots=(0, 6, 8, 12),
        bar_slots=16,
        band_weights={"low": 0.45, "combined": 0.55},
        parsimony_bonus=0.01,
        allowed_shifts=(0, 4, 8, 12),
        description="EDM/Future Bass大附点副歌(1,2.5,3,4)",
    ),
    GrooveTemplate(
        name="tresillo_332",
        slots=(0, 3, 6, 8, 11, 14),
        bar_slots=16,
        band_weights={"combined": 0.55, "bright": 0.45},
        parsimony_bonus=0.02,
        allowed_shifts=(0, 2, 4, 6, 8, 10, 12, 14),
        description="3-3-2切分循环(古筝/拉丁)",
    ),
    GrooveTemplate(
        name="groove_5hit",
        slots=(0, 4, 6, 10, 12),
        bar_slots=16,
        band_weights={"low": 0.55, "mid_perc": 0.25, "combined": 0.20},
        parsimony_bonus=0.02,
        allowed_shifts=(0, 2, 4, 6, 8, 10, 12, 14),
        description="4拍5击流行/国风鼓组",
    ),
    GrooveTemplate(
        name="bossa_clave_5",
        slots=(0, 3, 6, 10, 12),
        bar_slots=16,
        band_weights={"bright": 0.45, "mid_perc": 0.30, "combined": 0.25},
        parsimony_bonus=0.0,
        allowed_shifts=(0, 4, 8, 12),
        description="Bossa Nova/City-Pop 5击切分",
    ),
    GrooveTemplate(
        name="pop_sync_6hit",
        slots=(0, 3, 4, 8, 11, 12),
        bar_slots=16,
        band_weights={"low": 0.50, "mid_perc": 0.30, "combined": 0.20},
        parsimony_bonus=0.0,
        allowed_shifts=(0, 4, 8, 12),
        description="流行大附点推拍切分",
    ),
    GrooveTemplate(
        name="gallop_6hit",
        slots=(0, 2, 4, 8, 10, 12),
        bar_slots=16,
        band_weights={"low": 0.45, "mid_perc": 0.25, "combined": 0.30},
        parsimony_bonus=-0.01,
        allowed_shifts=(0, 4, 8, 12),
        description="动漫摇滚/疾走三连感马蹄步(1,1.5,2,3,3.5,4)",
    ),
    GrooveTemplate(
        name="rock_drive_8th",
        slots=(0, 2, 4, 6, 8, 10, 12, 14),
        bar_slots=16,
        band_weights={"combined": 0.60, "low": 0.25, "mid_perc": 0.15},
        parsimony_bonus=-0.04,
        allowed_shifts=(0, 4, 8, 12),
        description="高能8分连击跑动",
    ),
    GrooveTemplate(
        name="waltz_34",
        slots=(0, 4, 8),
        bar_slots=12,
        band_weights={"combined": 0.70, "low": 0.30},
        parsimony_bonus=0.01,
        allowed_shifts=(0, 4, 8),
        description="3/4华尔兹正拍",
    ),
    GrooveTemplate(
        name="ballad_68",
        slots=(0, 6),
        bar_slots=12,
        band_weights={"combined": 0.75, "low": 0.25},
        parsimony_bonus=0.01,
        allowed_shifts=(0, 6),
        description="6/8慢板抒情双拍摇摆",
    ),
    GrooveTemplate(
        name="compound_68_lilt",
        slots=(0, 4, 6, 10),
        bar_slots=12,
        band_weights={"combined": 0.60, "bright": 0.40},
        parsimony_bonus=0.0,
        allowed_shifts=(0, 6),
        description="6/8民谣/凯尔特长短摇摆律动",
    ),
]


@dataclass
class SegmentAnalysis:
    index: int
    start_sec: float
    end_sec: float
    bpm: float
    phase_sec: float
    tempo_changed: bool
    dominant_band: str
    dominant_instrument: str
    groove: str
    template_sim: float
    runner_up: str
    audibility_score: float
    tap_count: int
    band_profile: dict[str, float]


def decode_mono_f32(path: str, sr: int = SR) -> np.ndarray:
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-i",
        path,
        "-ac",
        "1",
        "-ar",
        str(sr),
        "-f",
        "f32le",
        "-",
    ]
    raw = subprocess.check_output(cmd)
    return np.frombuffer(raw, dtype=np.float32)


def _norm_p95(x: np.ndarray) -> np.ndarray:
    pos = x[x > 1e-9]
    scale = float(np.percentile(pos, 95)) if len(pos) > 16 else (float(np.max(x)) + 1e-9)
    return x / max(scale, 1e-9)


def _local_prominence(flux: np.ndarray, win_sec: float = 0.65, bg_weight: float = 1.05) -> np.ndarray:
    win = max(5, int(win_sec * FPS) | 1)
    kernel = np.ones(win, dtype=np.float32) / win
    bg = np.convolve(flux, kernel, mode="same")
    return np.maximum(0.0, flux - bg * bg_weight)


def _band_log_odf(sig: np.ndarray, lo: float, hi: float, n_frames: int) -> tuple[np.ndarray, np.ndarray]:
    sos = butter(4, [lo, hi], btype="bandpass", fs=SR, output="sos")
    filt = sosfiltfilt(sos, sig)
    rms = np.sqrt(np.mean(filt[: n_frames * HOP].reshape(n_frames, HOP) ** 2, axis=1) + 1e-12)
    odf = np.maximum(0.0, np.diff(np.log1p(rms * 35.0), prepend=0.0))
    return rms, _norm_p95(odf)


def compute_multiband_features(
    mix: np.ndarray,
    drums: np.ndarray | None = None,
    perc: np.ndarray | None = None,
) -> dict[str, np.ndarray]:
    """
    Computes 4-band onset envelopes + Full-Mix Psychoacoustic Audibility Gate.
    """
    n_samples = len(mix)
    if drums is not None:
        n_samples = min(n_samples, len(drums))
    if perc is not None:
        n_samples = min(n_samples, len(perc))
    n_frames = n_samples // HOP
    mix = mix[: n_frames * HOP]

    # 1. STFT spectral flux on full mix (captures crisp bright attacks without sustained vocals)
    freqs, _, zxx = stft(mix, fs=SR, nperseg=1024, noverlap=1024 - HOP, boundary="zeros")
    mag = np.abs(zxx)[:, :n_frames]

    def stft_band_flux(lo_hz: float, hi_hz: float) -> np.ndarray:
        mask = (freqs >= lo_hz) & (freqs <= hi_hz)
        lm = np.log1p(mag[mask] * 35.0)
        fl = np.sum(np.maximum(0.0, np.diff(lm, axis=1, prepend=lm[:, :1])), axis=0)
        return _norm_p95(_local_prominence(fl, win_sec=0.65, bg_weight=1.05))

    mix_low_rms, mix_low_odf = _band_log_odf(mix, 35, 180, n_frames)
    mix_mid_rms, mix_mid_odf = _band_log_odf(mix, 200, 1400, n_frames)
    mix_bright_flux = stft_band_flux(1400, 6500)
    mix_air_flux = stft_band_flux(6500, 12000)
    mix_all_rms = np.sqrt(np.mean(mix.reshape(n_frames, HOP) ** 2, axis=1) + 1e-12)
    mix_all_flux = stft_band_flux(300, 9500)

    # Full-mix psychoacoustic audibility gate (0.35..1.0): suppresses buried stem hits
    audibility_gate = 0.35 + 0.65 * np.tanh(mix_all_flux * 1.15)

    low_odf = mix_low_odf
    mid_odf = mix_mid_odf
    bright_odf = mix_bright_flux
    air_odf = mix_air_flux

    # Optional stem fusion (always gated by full-mix audibility so inaudible hits stay suppressed)
    if drums is not None:
        drm = drums[: n_frames * HOP]
        _, d_low = _band_log_odf(drm, 35, 180, n_frames)
        _, d_mid = _band_log_odf(drm, 200, 1400, n_frames)
        low_odf = _norm_p95(0.55 * mix_low_odf + 0.45 * d_low * audibility_gate)
        mid_odf = _norm_p95(0.55 * mix_mid_odf + 0.45 * d_mid * audibility_gate)

    if perc is not None:
        prc = perc[: n_frames * HOP]
        # Avoid 300-2500 Hz vocal bleed in HPSS-perc: only fuse clean low (35-220Hz) & high (2600-10000Hz)
        _, p_low = _band_log_odf(prc, 35, 220, n_frames)
        _, p_hi = _band_log_odf(prc, 2600, 10000, n_frames)
        low_odf = _norm_p95(0.65 * low_odf + 0.35 * p_low * audibility_gate)
        bright_odf = _norm_p95(0.65 * bright_odf + 0.35 * p_hi * audibility_gate)

    # Combined human-audible percussive/melodic transient envelope
    combined = _norm_p95(
        0.34 * low_odf + 0.20 * mid_odf + 0.34 * bright_odf + 0.12 * air_odf
    )

    return {
        "low": low_odf,
        "mid_perc": mid_odf,
        "bright": bright_odf,
        "air": air_odf,
        "combined": combined,
        "mix_rms": mix_all_rms,
        "low_rms": mix_low_rms,
        "mid_rms": mix_mid_rms,
        "duration": np.array([n_frames * HOP / SR], dtype=np.float64),
    }


def estimate_bpm_and_phase(
    env: np.ndarray,
    t0: float,
    t1: float,
    bpm_min: float = 68.0,
    bpm_max: float = 176.0,
    bpm_hint: float | None = None,
) -> tuple[float, float, float]:
    """
    Comb-filter BPM + phase estimator on env[t0:t1].
    Returns (best_bpm, best_phase_sec, confidence_ratio).
    """
    i0 = max(0, int(t0 * FPS))
    i1 = min(len(env), int(t1 * FPS))
    seg = env[i0:i1]
    if len(seg) < int(3.0 * FPS):
        return (bpm_hint or 120.0, 0.0, 1.0)

    # Downsample ~4x for fast coarse autocorrelation (~11.6 ms frames)
    ds = 4
    n_ds = len(seg) // ds
    s_ds = seg[: n_ds * ds].reshape(n_ds, ds).max(axis=1)
    s_zm = s_ds - np.mean(s_ds)
    fps_ds = FPS / ds

    if bpm_hint is not None:
        lo_b = max(bpm_min, bpm_hint - 4.0)
        hi_b = min(bpm_max, bpm_hint + 4.0)
    else:
        ac = np.correlate(s_zm, s_zm, mode="full")[n_ds - 1 :]
        lag_lo = max(1, int(fps_ds * 60.0 / bpm_max))
        lag_hi = min(len(ac) - 1, int(fps_ds * 60.0 / bpm_min))
        if lag_hi <= lag_lo:
            return (120.0, 0.0, 1.0)
        coarse_lag = lag_lo + int(np.argmax(ac[lag_lo:lag_hi]))
        coarse_bpm = 60.0 * fps_ds / coarse_lag
        # Prefer comfortable rhythm-game tempo range (76..155 BPM) over half/double aliases
        if coarse_bpm < 76.0 and coarse_bpm * 2 <= bpm_max:
            coarse_bpm *= 2.0
        elif coarse_bpm > 155.0 and coarse_bpm * 0.5 >= bpm_min:
            coarse_bpm *= 0.5
        lo_b = max(bpm_min, coarse_bpm - 2.5)
        hi_b = min(bpm_max, coarse_bpm + 2.5)

    times = np.arange(i0, i1, dtype=np.float64) / FPS
    best_bpm = (lo_b + hi_b) * 0.5
    best_phase = 0.0
    best_score = -1.0
    mean_score = float(np.mean(seg)) + 1e-9

    bins = 96
    for bpm in np.linspace(lo_b, hi_b, 101):
        period = 60.0 / bpm
        idx = ((times % period) / period * bins).astype(np.int32) % bins
        hist = np.bincount(idx, weights=seg, minlength=bins)
        # Smooth circularly by 3 bins (~20ms)
        sm = 0.25 * np.roll(hist, 1) + 0.5 * hist + 0.25 * np.roll(hist, -1)
        pk = int(np.argmax(sm))
        sc = float(sm[pk]) / max(1.0, len(seg) / bins)
        if sc > best_score:
            best_score = sc
            best_bpm = float(bpm)
            best_phase = ((pk + 0.5) / bins) * period

    # Snap near-integer studio BPMs (within 0.12 BPM of an integer)
    if abs(best_bpm - round(best_bpm)) <= 0.12:
        best_bpm = float(round(best_bpm))

    return best_bpm, best_phase, best_score / mean_score


def segment_song(
    feats: dict[str, np.ndarray],
    duration: float,
    min_seg_sec: float = 12.0,
) -> list[tuple[float, float]]:
    """
    Segments the track along musical structure boundaries using a 4-band energy/texture
    novelty curve so Intro, Verse, Pre-Chorus, Chorus, Interlude, Bridge, and Outro
    are analyzed independently.
    """
    win_sec = 2.0
    hop_sec = 0.5
    n_steps = max(1, int((duration - win_sec) / hop_sec))
    mat = np.zeros((n_steps, 5), dtype=np.float32)
    for k in range(n_steps):
        i0 = int(k * hop_sec * FPS)
        i1 = min(len(feats["combined"]), int((k * hop_sec + win_sec) * FPS))
        if i1 <= i0:
            continue
        mat[k, 0] = float(np.mean(feats["low"][i0:i1]))
        mat[k, 1] = float(np.mean(feats["mid_perc"][i0:i1]))
        mat[k, 2] = float(np.mean(feats["bright"][i0:i1]))
        mat[k, 3] = float(np.mean(feats["air"][i0:i1]))
        mat[k, 4] = float(np.mean(feats["mix_rms"][i0:i1])) * 4.0

    # Standardize each feature dimension
    std = np.std(mat, axis=0, keepdims=True) + 1e-6
    mat_z = (mat - np.mean(mat, axis=0, keepdims=True)) / std

    # Contrast novelty between 4s left window and 4s right window
    half_k = int(4.0 / hop_sec)
    nov = np.zeros(n_steps, dtype=np.float32)
    for k in range(half_k, n_steps - half_k):
        left = np.mean(mat_z[k - half_k : k], axis=0)
        right = np.mean(mat_z[k : k + half_k], axis=0)
        nov[k] = float(np.linalg.norm(right - left))

    if np.max(nov) < 1e-5:
        return [(0.0, duration)]

    prom = float(np.percentile(nov, 75)) * 0.65
    pks, _ = find_peaks(nov, distance=int(min_seg_sec / hop_sec), prominence=max(0.35, prom))
    bounds = [0.0] + [float(p * hop_sec + win_sec * 0.5) for p in pks] + [duration]

    # Merge any short trailing sliver
    cleaned: list[tuple[float, float]] = []
    for a, b in zip(bounds[:-1], bounds[1:]):
        if cleaned and (b - a) < min_seg_sec * 0.7:
            prev_a, _ = cleaned[-1]
            cleaned[-1] = (prev_a, b)
        else:
            cleaned.append((a, b))
    return cleaned


def _val_at(arr: np.ndarray, t_sec: float, win_frames: int) -> float:
    c = int(round(t_sec * FPS))
    if c < 0 or c >= len(arr):
        return 0.0
    return float(np.max(arr[max(0, c - win_frames) : min(len(arr), c + win_frames + 1)]))


def classify_segment_and_generate_taps(
    seg_idx: int,
    t0: float,
    t1: float,
    global_bpm: float,
    global_phase: float,
    feats: dict[str, np.ndarray],
    bpm_hint: float | None = None,
    min_gap: float = 0.26,
) -> tuple[SegmentAnalysis, list[float]]:
    """
    1. Checks local BPM vs global BPM (locks to global on studio tracks, switches on real tempo changes).
    2. Identifies dominant audible frequency band / instrument family.
    3. Folds segment onset envelopes into 16-slot (4/4) & 12-slot (3/4) bar profiles and matches
       against GROOVE_TEMPLATES via cosine similarity + hit/rest contrast + parsimony bias,
       with BPM-based playability filtering.
    """
    i0 = max(0, int(t0 * FPS))
    i1 = min(len(feats["combined"]), int(t1 * FPS))

    # Band profile for this segment
    band_means = {
        "low": float(np.mean(feats["low"][i0:i1])),
        "mid_perc": float(np.mean(feats["mid_perc"][i0:i1])),
        "bright": float(np.mean(feats["bright"][i0:i1])),
        "air": float(np.mean(feats["air"][i0:i1])),
    }
    dom_band = max(band_means, key=band_means.get)
    inst_map = {
        "low": "低频鼓组（底鼓/808）",
        "mid_perc": "中频打击/弹拨（军鼓/堂鼓）",
        "bright": "高频清脆乐器（古筝/木鱼/琵琶/风铃）",
        "air": "超高频清脆泛音（踩镲/铃铛/拍手）",
    }

    # Local BPM verification (only deviate from global BPM when strongly justified)
    loc_bpm, loc_phase, loc_conf = estimate_bpm_and_phase(
        feats["combined"],
        t0,
        t1,
        bpm_min=max(64.0, global_bpm * 0.72),
        bpm_max=min(185.0, global_bpm * 1.35),
        bpm_hint=bpm_hint,
    )
    _, _, glob_conf = estimate_bpm_and_phase(
        feats["combined"],
        t0,
        t1,
        bpm_min=global_bpm - 0.15,
        bpm_max=global_bpm + 0.15,
        bpm_hint=global_bpm,
    )
    tempo_changed = (
        bpm_hint is None
        and abs(loc_bpm - global_bpm) > 1.5
        and loc_conf > glob_conf * 1.35
        and (t1 - t0) >= 14.0
    )
    use_bpm = loc_bpm if tempo_changed else global_bpm
    use_phase = loc_phase if tempo_changed else global_phase

    period = 60.0 / use_bpm
    p16 = period * 0.25
    w = max(1, int(0.022 * FPS))

    seg_rms = float(np.mean(feats["mix_rms"][i0:i1]))
    global_rms = float(np.mean(feats["mix_rms"])) + 1e-9

    # Fold each band into bar_slots-length average profiles for 16-slot (4/4) and 12-slot (3/4)
    profile_cache: dict[tuple[int, str], np.ndarray] = {}

    def get_bar_profile(bar_slots: int, band_key: str) -> np.ndarray:
        cache_key = (bar_slots, band_key)
        if cache_key in profile_cache:
            return profile_cache[cache_key]
        bar_dur = bar_slots * p16
        arr = feats[band_key]
        m0 = int(np.ceil((t0 - use_phase) / bar_dur))
        m1 = int(np.floor((t1 - use_phase) / bar_dur))
        if m1 <= m0:
            m1 = m0 + 1
        prof = np.zeros(bar_slots, dtype=np.float64)
        cnt = 0
        for m in range(m0, m1):
            b0 = use_phase + m * bar_dur
            if b0 < t0 - 0.15 or b0 + bar_dur > t1 + 0.15:
                continue
            for s in range(bar_slots):
                prof[s] += _val_at(arr, b0 + s * p16, w)
            cnt += 1
        if cnt > 0:
            prof /= cnt
        profile_cache[cache_key] = prof
        return prof

    # Score every playable template across allowed circular shifts
    scored: list[tuple[float, float, GrooveTemplate, int]] = []
    for tpl in GROOVE_TEMPLATES:
        k = len(tpl.slots)
        min_slot_gap = min(
            (tpl.slots[(i + 1) % k] - tpl.slots[i]) % tpl.bar_slots for i in range(k)
        )
        if min_slot_gap * p16 < min_gap - 1e-4:
            continue  # Unplayably dense at this BPM

        # Weighted multi-band bar profile
        obs = np.zeros(tpl.bar_slots, dtype=np.float64)
        for bk, bw in tpl.band_weights.items():
            obs += bw * get_bar_profile(tpl.bar_slots, bk)
        obs_norm = float(np.linalg.norm(obs))
        if obs_norm < 1e-9:
            continue

        # Guard calm_2beat so loud 4/4 drops don't collapse to 2-beat
        if tpl.name == "calm_2beat":
            is_quiet = seg_rms < global_rms * 0.48
            strong_2beat = (obs[0] + obs[8]) > (obs[4] + obs[12]) * 1.25
            if not (is_quiet or strong_2beat):
                continue

        # Guard backbeat_24 so it only triggers when beats 2 & 4 clearly dominate 1 & 3
        if tpl.name == "backbeat_24":
            if (obs[4] + obs[12]) <= (obs[0] + obs[8]) * 1.25:
                continue

        # Guard groove_5hit to require real low-end drum presence
        if tpl.name == "groove_5hit" and band_means["low"] < 0.25:
            continue

        # Guard 12-slot (3/4 & 6/8) templates so 4/4 songs never misfire into 3/4
        if tpl.bar_slots == 12:
            obs16 = get_bar_profile(16, "combined")
            ratio3 = obs[0] / (0.5 * (obs[4] + obs[8]) + 1e-6)
            ratio4 = obs16[0] / (np.mean(obs16[[4, 8, 12]]) + 1e-6)
            if ratio3 < 1.20 or ratio3 <= ratio4 * 1.05:
                continue

        # Remove DC floor and use Pearson correlation (zero-mean cosine) so denser
        # templates never get free points from background energy floor.
        obs_ac = np.maximum(0.0, obs - float(np.percentile(obs, 20)))
        obs_zm = obs_ac - float(np.mean(obs_ac))
        obs_zm_norm = float(np.linalg.norm(obs_zm))
        if obs_zm_norm < 1e-9:
            continue

        base_vec = np.zeros(tpl.bar_slots, dtype=np.float64)
        base_vec[list(tpl.slots)] = 1.0

        best_tpl_score = -1e9
        best_tpl_aud = 0.0
        best_sh = 0
        for sh in tpl.allowed_shifts:
            shifted = np.roll(base_vec, sh)
            sh_zm = shifted - float(np.mean(shifted))
            sh_zm_norm = float(np.linalg.norm(sh_zm))
            pearson = float(np.dot(obs_zm, sh_zm)) / (obs_zm_norm * sh_zm_norm + 1e-9)
            hit_mask = shifted > 0.5
            hit_mean = float(np.mean(obs[hit_mask]))
            rest_mean = float(np.mean(obs[~hit_mask])) if np.any(~hit_mask) else 0.0
            contrast = (hit_mean - rest_mean) / (hit_mean + rest_mean + 1e-6)
            score = 0.65 * max(0.0, pearson) + 0.35 * max(0.0, contrast) + tpl.parsimony_bonus
            if score > best_tpl_score:
                best_tpl_score = score
                best_tpl_aud = hit_mean
                best_sh = sh

        scored.append((best_tpl_score, best_tpl_aud, tpl, best_sh))

    scored.sort(key=lambda x: -x[0])
    if scored:
        best_score, aud_score, best_tpl, best_sh = scored[0]
        runner_up = f"{scored[1][2].name}({scored[1][0]:.2f})" if len(scored) > 1 else "-"
    else:
        best_tpl = GROOVE_TEMPLATES[1]  # straight_down fallback
        best_score, aud_score, best_sh = 0.0, 0.0, 0
        runner_up = "-"

    # Emit taps strictly inside [t0, t1) using winning template + circular shift
    bar_dur = best_tpl.bar_slots * p16
    shifted_slots = sorted((s + best_sh) % best_tpl.bar_slots for s in best_tpl.slots)
    m0 = int(np.ceil((t0 - use_phase) / bar_dur)) - 1
    m1 = int(np.floor((t1 - use_phase) / bar_dur)) + 1
    taps: list[float] = []
    for m in range(m0, m1 + 1):
        b0 = use_phase + m * bar_dur
        for s in shifted_slots:
            tt = b0 + s * p16
            if t0 <= tt < t1:
                taps.append(tt)

    eff_phase = (use_phase + best_sh * p16) % period
    analysis = SegmentAnalysis(
        index=seg_idx,
        start_sec=round(t0, 2),
        end_sec=round(t1, 2),
        bpm=round(use_bpm, 2),
        phase_sec=round(eff_phase, 4),
        tempo_changed=tempo_changed,
        dominant_band=dom_band,
        dominant_instrument=inst_map[dom_band],
        groove=best_tpl.name,
        template_sim=round(best_score, 3),
        runner_up=runner_up,
        audibility_score=round(aud_score, 3),
        tap_count=len(taps),
        band_profile={k: round(v, 3) for k, v in band_means.items()},
    )
    return analysis, taps


def stitch_and_trim_taps(
    raw_taps: list[float],
    feats: dict[str, np.ndarray],
    first_beat: float = 0.5,
    min_gap: float = 0.28,
) -> list[float]:
    """
    Enforces monotonicity, minimum playable gap across segment seams, and trims dead
    leading/trailing silence.
    """
    if not raw_taps:
        return []
    raw_taps = sorted(raw_taps)
    rms = feats["mix_rms"]
    rms_thresh = max(0.008, float(np.percentile(rms, 90)) * 0.06)
    w = max(1, int(0.06 * FPS))

    cleaned: list[float] = []
    for tt in raw_taps:
        if tt < first_beat:
            continue
        if _val_at(rms, tt, w) < rms_thresh:
            continue
        if cleaned and tt - cleaned[-1] < min_gap:
            # Keep whichever of the two seam-adjacent taps has stronger audible onset
            prev_v = _val_at(feats["combined"], cleaned[-1], int(0.02 * FPS))
            cur_v = _val_at(feats["combined"], tt, int(0.02 * FPS))
            if cur_v > prev_v:
                cleaned[-1] = tt
            continue
        cleaned.append(tt)
    return [round(float(t), 3) for t in cleaned]


def _load_choreography_module():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    mod_path = os.path.join(script_dir, "generate-choreography.py")
    spec = importlib.util.spec_from_file_location("generate_choreography", mod_path)
    if spec is None or spec.loader is None:
        return None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def sanitize_choreography(
    choreo: dict[str, Any], taps: list[float], bpm: float
) -> dict[str, Any]:
    """Post-lint & auto-fix generated choreography so it passes lint_choreography.py."""
    events = list(choreo.get("events") or [])
    events.sort(key=lambda e: float(e.get("t", 0.0)))

    def _nearest_tap(t: float) -> float:
        if not taps:
            return t
        return min(taps, key=lambda x: abs(x - t))

    def _local_gap(t: float) -> float:
        sub = [x for x in taps if t - 0.1 <= x <= t + 2.0]
        if len(sub) < 3:
            return 1.0
        gaps = sorted(sub[i + 1] - sub[i] for i in range(len(sub) - 1))
        return gaps[len(gaps) // 2]

    # 1. Snap accent / hard-cut events to nearest tap & clamp gameplay bounds
    for i, ev in enumerate(events):
        t = float(ev.get("t", 0.0))
        if not (i == 0 and t <= 0.001):
            is_accent = any(k in ev for k in ("shake", "chroma", "flash")) or (
                float(ev.get("duration", 0.0)) == 0.0 and "theme" in ev
            )
            if is_accent and taps:
                nt = _nearest_tap(t)
                if abs(nt - t) <= 0.12:
                    t = round(nt, 3)
                    ev["t"] = t

        if "shake" in ev and isinstance(ev["shake"], (int, float)):
            ev["shake"] = round(min(float(ev["shake"]), 0.48), 2)
        if "chroma" in ev and isinstance(ev["chroma"], (int, float)):
            ev["chroma"] = round(min(float(ev["chroma"]), 0.65), 2)
        if "flash" in ev and isinstance(ev["flash"], (int, float)):
            ev["flash"] = round(min(float(ev["flash"]), 0.42), 2)
        if "zoom" in ev and isinstance(ev["zoom"], (int, float)):
            z_cap = 1.18 if _local_gap(t) < 0.35 else 1.25
            ev["zoom"] = round(max(0.75, min(float(ev["zoom"]), z_cap)), 2)

    # 2. Resolve same-property overlaps by shifting the later event to the first tap after prev_end
    events.sort(key=lambda e: float(e.get("t", 0.0)))
    prop_end: dict[str, float] = {}
    for ev in events:
        t = float(ev.get("t", 0.0))
        dur = float(ev.get("duration", 0.0))
        needed_start = t
        for prop in ("zoom", "rotate", "panX", "panY", "theme"):
            if prop in ev and prop in prop_end and needed_start < prop_end[prop] - 0.005:
                needed_start = max(needed_start, prop_end[prop])
        if needed_start > t + 1e-6:
            after = [x for x in taps if x >= needed_start]
            t = round(after[0], 3) if after else round(needed_start + 0.05, 3)
            ev["t"] = t
        for prop in ("zoom", "rotate", "panX", "panY", "theme"):
            if prop in ev:
                if dur > 0:
                    prop_end[prop] = t + dur
                else:
                    prop_end.pop(prop, None)

    events.sort(key=lambda e: float(e.get("t", 0.0)))
    choreo["events"] = events

    # 3. Ensure hitSounds have 45ms lead time and non-overlapping boundaries
    hit_sounds = list(choreo.get("hitSounds") or [])
    for i, sec in enumerate(hit_sounds):
        frm = sec.get("from")
        if isinstance(frm, (int, float)) and frm > 0 and taps:
            after = [x for x in taps if x >= float(frm) - 0.005]
            if after and (after[0] - float(frm)) < 0.04:
                new_from = round(max(0.0, after[0] - 0.045), 3)
                sec["from"] = new_from
                if i > 0 and "to" in hit_sounds[i - 1]:
                    hit_sounds[i - 1]["to"] = new_from
        if i > 0 and isinstance(sec.get("from"), (int, float)):
            prev_to = hit_sounds[i - 1].get("to")
            if isinstance(prev_to, (int, float)) and prev_to > float(sec["from"]):
                hit_sounds[i - 1]["to"] = round(float(sec["from"]), 3)
    if hit_sounds:
        choreo["hitSounds"] = hit_sounds

    return choreo


def write_ts_beatmap(
    output_path: str,
    taps: list[float],
    bpm: float,
    duration: float,
    title: str,
    audio_url: str,
    export_name: str,
    segments: list[SegmentAnalysis],
    choreo_ts_block: str = "",
) -> None:
    tap_lines = [
        "    " + ", ".join(f"{t:.3f}" for t in taps[i : i + 10]) + ","
        for i in range(0, len(taps), 10)
    ]
    seg_meta_lines = [
        f" *   [{s.index}] {int(s.start_sec//60)}:{int(s.start_sec%60):02d}-{int(s.end_sec//60)}:{int(s.end_sec%60):02d} "
        f"BPM={s.bpm:.2f}{'*' if s.tempo_changed else ''} phase={s.phase_sec*1000:.0f}ms "
        f"band={s.dominant_band} groove={s.groove} ({s.tap_count} taps)"
        for s in segments
    ]
    content = (
        "import type { Beatmap } from '../types';\n\n"
        "/**\n"
        f" * 曲目：{title}\n"
        f" * 生成方式：分段多频段人耳可听制谱管线（共 {len(segments)} 段，含编排自动校验）\n"
        f" * BPM: {bpm:.2f} | 总拍数: {len(taps)} | 时长: {duration:.2f}s\n"
        + "\n".join(seg_meta_lines)
        + "\n */\n"
        f"export const {export_name}: Beatmap = {{\n"
        f'  title: "{title}",\n'
        f"  bpm: {bpm:.2f},\n"
        f'  audioUrl: "{audio_url}",\n'
        "  offset: 0,\n"
        "  taps: [\n"
        + "\n".join(tap_lines)
        + "\n  ],\n"
        + (choreo_ts_block if choreo_ts_block else "")
        + "};\n"
    )
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        f.write(content)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Segment-aware, multi-band, human-audible beatmap generation pipeline."
    )
    parser.add_argument("input", help="Input audio file (mp3/wav/flac)")
    parser.add_argument("output", nargs="?", help="Output TypeScript beatmap path (omit with --dry-run)")
    parser.add_argument("--title", default="Untitled Track", help="Display title")
    parser.add_argument("--audio-url", default="", help="Public audio URL (e.g. /audio/song.mp3)")
    parser.add_argument("--export-name", default="CUSTOM_BEATMAP", help="Exported TS constant name")
    parser.add_argument("--drums-wav", default=None, help="Optional pre-separated Demucs drums stem")
    parser.add_argument("--perc-wav", default=None, help="Optional pre-separated HPSS percussive stem")
    parser.add_argument("--bpm-hint", type=float, default=None, help="Optional BPM hint (±4 BPM search)")
    parser.add_argument("--min-seg-sec", type=float, default=12.0, help="Minimum segment duration (sec)")
    parser.add_argument("--first-beat", type=float, default=0.5, help="Skip taps before this second")
    parser.add_argument("--min-gap", type=float, default=0.28, help="Minimum playable gap between taps (sec)")
    parser.add_argument("--palette", default="auto", help="Choreography palette (auto/bright/neon/warm/nature)")
    parser.add_argument("--intensity", default="normal", help="Choreography intensity (subtle/normal/wild)")
    parser.add_argument("--no-choreography", action="store_true", help="Skip auto choreography generation")
    parser.add_argument("--report-json", default=None, help="Optional path to dump segment analysis JSON")
    parser.add_argument("--dry-run", action="store_true", help="Analyze and print segment plan without writing TS")
    args = parser.parse_args()

    mix = decode_mono_f32(args.input)
    drums = decode_mono_f32(args.drums_wav) if args.drums_wav else None
    perc = decode_mono_f32(args.perc_wav) if args.perc_wav else None

    feats = compute_multiband_features(mix, drums=drums, perc=perc)
    duration = float(feats["duration"][0])

    global_bpm, global_phase, global_conf = estimate_bpm_and_phase(
        feats["combined"], 0.0, duration, bpm_hint=args.bpm_hint
    )
    seg_bounds = segment_song(feats, duration, min_seg_sec=args.min_seg_sec)

    analyses: list[SegmentAnalysis] = []
    all_raw_taps: list[float] = []
    for idx, (a, b) in enumerate(seg_bounds):
        analysis, seg_taps = classify_segment_and_generate_taps(
            idx, a, b, global_bpm, global_phase, feats, bpm_hint=args.bpm_hint, min_gap=args.min_gap
        )
        analyses.append(analysis)
        all_raw_taps.extend(seg_taps)

    taps = stitch_and_trim_taps(
        all_raw_taps, feats, first_beat=args.first_beat, min_gap=args.min_gap
    )

    print(
        f"\n=== Segmented Multi-Band Analysis: {os.path.basename(args.input)} "
        f"({duration:.2f}s) ==="
    )
    print(
        f"Global BPM: {global_bpm:.2f} (phase={global_phase*1000:.1f}ms, conf={global_conf:.2f}x) "
        f"| Segments: {len(analyses)} | Total taps: {len(taps)}"
    )
    print(
        f"{'#':>2} {'Range':>13} {'BPM':>6} {'Groove':>14} {'Sim':>5} {'RunnerUp':>21} {'Band':>9} {'Taps':>5}"
    )
    for s in analyses:
        rng = f"{int(s.start_sec//60)}:{int(s.start_sec%60):02d}-{int(s.end_sec//60)}:{int(s.end_sec%60):02d}"
        bpm_tag = f"{s.bpm:6.2f}" + ("*" if s.tempo_changed else " ")
        print(
            f"{s.index:2d} {rng:>13} {bpm_tag} {s.groove:>14} {s.template_sim:5.2f} "
            f"{s.runner_up:>21} {s.dominant_band:>9} {s.tap_count:5d}"
        )

    if args.report_json:
        payload: dict[str, Any] = {
            "input": args.input,
            "duration": round(duration, 2),
            "global_bpm": round(global_bpm, 2),
            "global_phase_ms": round(global_phase * 1000, 1),
            "tap_count": len(taps),
            "segments": [asdict(s) for s in analyses],
        }
        with open(args.report_json, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        print(f"Wrote analysis report to {args.report_json}")

    if args.dry_run or not args.output:
        return

    choreo_ts_block = ""
    if not args.no_choreography:
        choreo_mod = _load_choreography_module()
        if choreo_mod is not None:
            choreo = choreo_mod.generate_choreography(
                args.input,
                taps,
                global_bpm,
                palette=args.palette,
                intensity=args.intensity,
            )
            choreo = sanitize_choreography(choreo, taps, global_bpm)
            choreo_ts_block = choreo_mod.format_ts_choreography_fields(choreo)

    write_ts_beatmap(
        args.output,
        taps,
        global_bpm,
        duration,
        args.title,
        args.audio_url or f"/audio/{os.path.basename(args.input)}",
        args.export_name,
        analyses,
        choreo_ts_block=choreo_ts_block,
    )
    print(f"Generated {args.output} ({len(taps)} taps)")


if __name__ == "__main__":
    main()
