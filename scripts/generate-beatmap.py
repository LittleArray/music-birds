#!/usr/bin/env python3
"""
Generate phase-locked, drum-anchored Flying Birds beatmaps.

Pipeline:
  1. Decode audio (22.05 kHz mono) and optionally separate the drums stem with
     Demucs (htdemucs) so beat tracking and strong-beat detection lock onto real
     percussion instead of vocal consonants or guitar strums.
  2. Estimate exact BPM via high-resolution comb filtering, then check phase
     stability across the song:
       - Constant-BPM tracks (drift < 25 ms): lock to an exact constant grid.
       - Variable-BPM / rubato / fermata tracks: use fine-hop dynamic beat
         tracking anchored to the estimated BPM.
  3. Identify strong-beat parity (beats 1 & 3 vs 2 & 4) using kick/snare/mix
     onset energy so sparse sections ALWAYS stay on the same metrical phase.
  4. Classify 4-beat bars into active (1-beat) vs calm/intro/bridge (2-beat)
     sections with smoothing and hysteresis. Sparse sections strictly use
     strong-beat parity — never introducing 3-beat parity-flipping jumps.
  5. Micro-snap selected beats (±15 ms) only when a clear transient is present,
     trim dead leading/trailing silence, and emit a TypeScript beatmap module.

Requires: numpy, scipy, librosa, soundfile, ffmpeg (and torch + demucs unless --no-demucs).

Example:
  ~/.cache/demucs-venv/bin/python scripts/generate-beatmap.py public/audio/henceforth.mp3 \\
    src/game/beatmaps/henceforth.ts --title "Henceforth (feat. IA)" \\
    --audio-url "/audio/henceforth.mp3" --export-name HENCEFORTH_BEATMAP
"""

import argparse
import importlib.util
import json
import os
import subprocess
import tempfile
from typing import Any

import numpy as np


def _load_choreography_module():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    mod_path = os.path.join(script_dir, "generate-choreography.py")
    spec = importlib.util.spec_from_file_location("generate_choreography", mod_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"failed to load choreography module at {mod_path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def decode_audio(input_path: str, sr: int = 22050, channels: int = 1) -> np.ndarray:
    import soundfile as sf

    with tempfile.TemporaryDirectory() as tmpdir:
        wav_path = os.path.join(tmpdir, "input.wav")
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                input_path,
                "-ar",
                str(sr),
                "-ac",
                str(channels),
                "-c:a",
                "pcm_f32le",
                wav_path,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        audio, read_sr = sf.read(wav_path, dtype="float32")
    if read_sr != sr:
        raise RuntimeError(f"expected {sr} Hz audio, got {read_sr} Hz")
    if channels == 1 and audio.ndim > 1:
        audio = audio.mean(axis=1)
    return np.asarray(audio, dtype=np.float32)


def separate_drums_mono(input_path: str, target_sr: int = 22050) -> np.ndarray:
    """Separate the drums stem with Demucs (htdemucs) and return mono audio at target_sr."""
    import librosa
    import torch
    from demucs.apply import apply_model
    from demucs.pretrained import get_model

    demucs_sr = 44100
    stereo = decode_audio(input_path, sr=demucs_sr, channels=2)
    if stereo.ndim == 1:
        stereo = np.stack([stereo, stereo], axis=1)

    torch.set_num_threads(min(8, os.cpu_count() or 4))
    model = get_model("htdemucs")
    model.cpu()
    model.eval()

    wav = torch.from_numpy(stereo.T).unsqueeze(0)
    ref = wav.mean(0)
    ref_std = ref.std() + 1e-8
    wav_norm = (wav - ref.mean()) / ref_std

    with torch.no_grad():
        sources = apply_model(
            model,
            wav_norm,
            device="cpu",
            shifts=1,
            split=True,
            overlap=0.25,
            progress=True,
        )
    sources = sources * ref_std + ref.mean()
    drums_idx = model.sources.index("drums")
    drums_mono = sources[0, drums_idx].mean(dim=0).cpu().numpy().astype(np.float32)

    if demucs_sr != target_sr:
        drums_mono = librosa.resample(drums_mono, orig_sr=demucs_sr, target_sr=target_sr)
    return np.asarray(drums_mono, dtype=np.float32)


def _normalize_env(x: np.ndarray) -> np.ndarray:
    p95 = float(np.percentile(x[x > 0], 95)) if np.any(x > 0) else 1.0
    return x / (p95 + 1e-8)


def _comb_bpm_phase(
    onset: np.ndarray,
    fps: float,
    bpm_lo: float,
    bpm_hi: float,
    step: float = 0.25,
    bins: int = 96,
) -> tuple[float, float, float]:
    times = np.arange(len(onset), dtype=np.float64) / fps
    bpms = np.arange(bpm_lo, bpm_hi + step * 0.5, step)
    best_bpm, best_phase, best_score = float(bpms[0]), 0.0, -1.0

    for bpm in bpms:
        period = 60.0 / bpm
        idx = ((times % period) / period * bins).astype(int) % bins
        hist = np.bincount(idx, weights=onset, minlength=bins)
        # Smooth slightly across ±1 bin (~1% of beat) to avoid sharp aliasing spikes
        smooth = 0.25 * np.roll(hist, -1) + 0.5 * hist + 0.25 * np.roll(hist, 1)
        peak_idx = int(np.argmax(smooth))
        score = float(smooth[peak_idx] / (hist.mean() + 1e-8))
        if score > best_score:
            best_score = score
            best_bpm = float(bpm)
            best_phase = (peak_idx + 0.5) / bins * period

    return best_bpm, best_phase, best_score


def estimate_tempo_and_grid(
    mix_audio: np.ndarray,
    drums_audio: np.ndarray | None,
    sr: int,
    bpm_hint: float | None = None,
    force_dynamic: bool = False,
) -> dict:
    import librosa
    from scipy.signal import butter, sosfiltfilt

    hop = 128
    fps = sr / hop
    duration = len(mix_audio) / sr

    # Align lengths if Demucs resampling differed by a few samples
    if drums_audio is not None:
        if len(drums_audio) > len(mix_audio):
            drums_audio = drums_audio[: len(mix_audio)]
        elif len(drums_audio) < len(mix_audio):
            drums_audio = np.pad(drums_audio, (0, len(mix_audio) - len(drums_audio)))

    # Bandpass onset envelopes
    src_perc = drums_audio if drums_audio is not None else mix_audio
    sos_kick = butter(4, [30.0, 150.0], btype="bandpass", fs=sr, output="sos")
    sos_snare = butter(4, [150.0, 4000.0], btype="bandpass", fs=sr, output="sos")
    kick_audio = sosfiltfilt(sos_kick, src_perc)
    snare_audio = sosfiltfilt(sos_snare, src_perc)

    mix_env = librosa.onset.onset_strength(y=mix_audio, sr=sr, hop_length=hop)
    kick_env = librosa.onset.onset_strength(y=kick_audio, sr=sr, hop_length=hop)
    snare_env = librosa.onset.onset_strength(y=snare_audio, sr=sr, hop_length=hop)

    # Frame-aligned RMS curves
    frame_len = 1024
    mix_rms = librosa.feature.rms(y=mix_audio, frame_length=frame_len, hop_length=hop)[0]
    drum_rms = (
        librosa.feature.rms(y=drums_audio, frame_length=frame_len, hop_length=hop)[0]
        if drums_audio is not None
        else mix_rms.copy()
    )

    n_frames = min(len(mix_env), len(kick_env), len(snare_env), len(mix_rms), len(drum_rms))
    mix_env = mix_env[:n_frames]
    kick_env = kick_env[:n_frames]
    snare_env = snare_env[:n_frames]
    mix_rms = mix_rms[:n_frames]
    drum_rms = drum_rms[:n_frames]

    has_real_drums = drums_audio is not None and float(np.percentile(drum_rms, 90)) > 0.015
    if has_real_drums:
        drum_env = 0.55 * _normalize_env(kick_env) + 0.45 * _normalize_env(snare_env)
        track_env = 0.65 * drum_env + 0.35 * _normalize_env(mix_env)
    else:
        drum_env = 0.5 * _normalize_env(kick_env) + 0.5 * _normalize_env(snare_env)
        track_env = _normalize_env(mix_env)

    # --- 1. High-precision BPM estimation ------------------------------------
    if bpm_hint is not None:
        coarse_bpm, _, _ = _comb_bpm_phase(
            track_env, fps, max(50.0, bpm_hint - 4.0), min(220.0, bpm_hint + 4.0), step=0.25
        )
    else:
        coarse_bpm, _, coarse_score = _comb_bpm_phase(track_env, fps, 68.0, 185.0, step=0.25)
        # Prefer musical quarter-note range (85-175 BPM) over half-time subharmonics
        if coarse_bpm < 85.0:
            double_bpm = coarse_bpm * 2.0
            _, _, double_score = _comb_bpm_phase(
                track_env, fps, double_bpm - 0.5, double_bpm + 0.5, step=0.1
            )
            if double_score >= coarse_score * 0.78:
                coarse_bpm = double_bpm
        elif coarse_bpm > 175.0:
            half_bpm = coarse_bpm * 0.5
            _, _, half_score = _comb_bpm_phase(
                track_env, fps, half_bpm - 0.5, half_bpm + 0.5, step=0.1
            )
            if half_score >= coarse_score * 0.85:
                coarse_bpm = half_bpm

    bpm, phase, comb_score = _comb_bpm_phase(
        track_env, fps, max(50.0, coarse_bpm - 0.6), min(220.0, coarse_bpm + 0.6), step=0.02, bins=120
    )
    # Snap near-integer studio BPMs (within 0.06 BPM of an integer)
    nearest_int = round(bpm)
    if abs(bpm - nearest_int) <= 0.06:
        _, int_phase, int_score = _comb_bpm_phase(
            track_env, fps, nearest_int, nearest_int, step=0.02, bins=120
        )
        if int_score >= comb_score * 0.96:
            bpm = float(nearest_int)
            phase = int_phase
            comb_score = int_score

    period = 60.0 / bpm

    # --- 2. Check constant-BPM phase stability across 12s windows ------------
    times = np.arange(n_frames, dtype=np.float64) / fps
    bins = 120
    phase_idx = ((times % period) / period * bins).astype(int) % bins
    med_rms = float(np.median(mix_rms[mix_rms > 0.005])) if np.any(mix_rms > 0.005) else 0.05

    window_drifts_ms: list[float] = []
    win_sec = 12.0
    for start in np.arange(0.0, max(0.0, duration - 6.0), win_sec):
        mask = (times >= start) & (times < start + win_sec)
        if int(mask.sum()) < int(4 * fps):
            continue
        if float(mix_rms[mask].mean()) < med_rms * 0.25:
            continue
        hist = np.bincount(phase_idx[mask], weights=track_env[mask], minlength=bins)
        smooth = 0.25 * np.roll(hist, -1) + 0.5 * hist + 0.25 * np.roll(hist, 1)
        win_phase = (int(np.argmax(smooth)) + 0.5) / bins * period
        diff_ms = ((win_phase - phase + period / 2.0) % period - period / 2.0) * 1000.0
        window_drifts_ms.append(abs(float(diff_ms)))

    stable_ratio = (
        sum(1 for d in window_drifts_ms if d <= 25.0) / len(window_drifts_ms)
        if window_drifts_ms
        else 0.0
    )
    use_constant_grid = (not force_dynamic) and (stable_ratio >= 0.80) and (comb_score >= 2.2)

    if use_constant_grid:
        n_beats = int(np.floor((duration - phase) / period)) + 1
        beat_times = phase + np.arange(max(0, n_beats), dtype=np.float64) * period
        beat_times = beat_times[(beat_times >= 0.0) & (beat_times <= duration - 0.1)]
        grid_mode = "constant"
    else:
        _, beat_frames = librosa.beat.beat_track(
            onset_envelope=track_env,
            sr=sr,
            hop_length=hop,
            start_bpm=bpm,
            tightness=600,
            trim=False,
        )
        beat_times = beat_frames.astype(np.float64) / fps
        grid_mode = "dynamic"

    if len(beat_times) < 4:
        raise RuntimeError("beat tracker found too few beats; try specifying --bpm-hint")

    print(
        f"  tempo={bpm:.2f} BPM (period={period*1000:.1f}ms, comb={comb_score:.2f}, "
        f"stable={stable_ratio*100:.0f}%, grid={grid_mode}, drums={'yes' if has_real_drums else 'no'})"
    )

    return {
        "bpm": bpm,
        "period": period,
        "duration": duration,
        "grid_mode": grid_mode,
        "has_real_drums": has_real_drums,
        "beat_times": beat_times,
        "fps": fps,
        "kick_env": kick_env,
        "snare_env": snare_env,
        "mix_env": mix_env,
        "track_env": track_env,
        "mix_rms": mix_rms,
        "drum_rms": drum_rms,
    }


def select_phase_locked_taps(
    stats: dict,
    density: str = "normal",
    first_beat: float = 0.5,
) -> tuple[list[float], dict]:
    """
    Select taps strictly locked to the beat grid and strong-beat parity.
    Bars transition smoothly between 1-beat (quarter note) and 2-beat (half note)
    without ever flipping odd/even metrical parity.
    """
    from scipy.ndimage import median_filter

    beat_times: np.ndarray = stats["beat_times"]
    fps: float = stats["fps"]
    bpm: float = stats["bpm"]
    period: float = stats["period"]
    kick_env: np.ndarray = stats["kick_env"]
    snare_env: np.ndarray = stats["snare_env"]
    mix_env: np.ndarray = stats["mix_env"]
    track_env: np.ndarray = stats["track_env"]
    mix_rms: np.ndarray = stats["mix_rms"]
    drum_rms: np.ndarray = stats["drum_rms"]
    has_real_drums: bool = stats["has_real_drums"]

    n_beats = len(beat_times)
    n_frames = len(track_env)
    onset_rad = max(1, int(round(0.025 * fps)))
    rms_rad = max(1, int(round(0.45 * period * fps)))

    kick_at = np.zeros(n_beats, dtype=np.float64)
    snare_at = np.zeros(n_beats, dtype=np.float64)
    mix_at = np.zeros(n_beats, dtype=np.float64)
    mix_rms_at = np.zeros(n_beats, dtype=np.float64)
    drum_rms_at = np.zeros(n_beats, dtype=np.float64)

    for i, t in enumerate(beat_times):
        c = int(np.clip(round(t * fps), 0, n_frames - 1))
        lo_o, hi_o = max(0, c - onset_rad), min(n_frames, c + onset_rad + 1)
        lo_r, hi_r = max(0, c - rms_rad), min(n_frames, c + rms_rad + 1)
        kick_at[i] = float(kick_env[lo_o:hi_o].max())
        snare_at[i] = float(snare_env[lo_o:hi_o].max())
        mix_at[i] = float(mix_env[lo_o:hi_o].max())
        mix_rms_at[i] = float(mix_rms[lo_r:hi_r].mean())
        drum_rms_at[i] = float(drum_rms[lo_r:hi_r].mean())

    # Normalize per-beat metrics
    kick_n = _normalize_env(kick_at)
    snare_n = _normalize_env(snare_at)
    mix_n = _normalize_env(mix_at)
    mix_rms_ref = float(np.percentile(mix_rms_at, 80)) + 1e-8
    drum_rms_ref = float(np.percentile(drum_rms_at, 80)) + 1e-8

    # --- 1. Determine strong-beat parity (beats 1 & 3 vs 2 & 4) --------------
    # In 4/4 pop/rock/EDM, kick tends to emphasize beats 1 & 3 while snare/clap
    # emphasizes beats 2 & 4. Without drums, fall back to full-mix onset energy.
    even_idx = np.arange(0, n_beats, 2)
    odd_idx = np.arange(1, n_beats, 2)
    if has_real_drums:
        even_score = float(kick_n[even_idx].mean() - 0.35 * snare_n[even_idx].mean())
        odd_score = float(kick_n[odd_idx].mean() - 0.35 * snare_n[odd_idx].mean())
    else:
        even_score = float(mix_n[even_idx].mean())
        odd_score = float(mix_n[odd_idx].mean())
    strong_parity = 0 if even_score >= odd_score else 1

    # --- 2. Trim dead leading/trailing silence -------------------------------
    active_rms_thresh = mix_rms_ref * 0.08
    first_idx = strong_parity
    while first_idx < n_beats and (
        beat_times[first_idx] < first_beat or mix_rms_at[first_idx] < active_rms_thresh
    ):
        first_idx += 2

    last_idx = n_beats - 1
    while last_idx > first_idx and mix_rms_at[last_idx] < active_rms_thresh:
        last_idx -= 1
    # Align last_idx to strong_parity so the final bar ends cleanly
    if (last_idx - strong_parity) % 2 != 0 and last_idx > first_idx:
        last_idx -= 1

    if last_idx <= first_idx + 2:
        raise RuntimeError("audio appears too short or silent after trimming")

    # --- 3. Bar-level (4-beat) density classification ------------------------
    # Group [first_idx .. last_idx] into 4-beat bars starting on strong_parity.
    bar_starts = list(range(first_idx, last_idx + 1, 4))
    n_bars = len(bar_starts)
    bar_energy = np.zeros(n_bars, dtype=np.float64)

    for b, s in enumerate(bar_starts):
        e = min(last_idx + 1, s + 4)
        m_lvl = float(mix_rms_at[s:e].mean()) / mix_rms_ref
        if has_real_drums:
            d_lvl = float(drum_rms_at[s:e].mean()) / drum_rms_ref
            # Strong drums drive 1-beat groove; drumless bars drop to 2-beat
            bar_energy[b] = 0.72 * d_lvl + 0.28 * m_lvl
        else:
            bar_energy[b] = m_lvl

    # Smooth bar energy over 3-bar window so density doesn't flicker
    if n_bars >= 3:
        bar_energy_smooth = median_filter(bar_energy, size=3, mode="nearest")
    else:
        bar_energy_smooth = bar_energy.copy()

    # Decide 1-beat vs 2-beat per bar
    bar_step = np.full(n_bars, 2, dtype=int)
    if density == "easy":
        if bpm <= 115.0:
            # Slow songs are comfortable at 1 beat in active sections
            bar_step[bar_energy_smooth >= 0.45] = 1
        else:
            # Fast songs stay strictly at 2 beats (same strong parity!) in easy mode
            bar_step[:] = 2
    elif density == "full":
        bar_step[bar_energy_smooth >= 0.25] = 1
    else:
        # "normal" (default): musical groove like Nanatsukaze
        if bpm <= 115.0:
            # Slow/mid-tempo (e.g. 92 BPM, 0.65s/beat): 1-beat in normal sections,
            # 2-beat in quiet intro/bridge/outro
            bar_step[bar_energy_smooth >= 0.35] = 1
        else:
            # Fast tempo (e.g. 140-158 BPM, 0.38-0.43s/beat): 1-beat when drums/mix
            # are clearly driving, 2-beat (locked to strong_parity) in intro/bridge
            thresh = 0.52 if has_real_drums else 0.65
            bar_step[bar_energy_smooth >= thresh] = 1

    # Remove isolated 1-bar flips (require at least 2 consecutive bars to switch)
    if n_bars >= 3:
        for b in range(1, n_bars - 1):
            if bar_step[b - 1] == bar_step[b + 1] and bar_step[b] != bar_step[b - 1]:
                bar_step[b] = bar_step[b - 1]

    # Build chosen beat indices (guaranteed to preserve strong_parity on every 2-beat bar!)
    chosen: list[int] = []
    for b, s in enumerate(bar_starts):
        e = min(last_idx + 1, s + 4)
        step = int(bar_step[b])
        for idx in range(s, e, step):
            chosen.append(idx)

    # --- 4. Conservative micro-snap (±15 ms) onto real drum/onset peaks ------
    snap_radius = max(1, int(round(0.015 * fps)))
    snap_env = (
        0.6 * _normalize_env(kick_env) + 0.4 * _normalize_env(snare_env)
        if has_real_drums
        else _normalize_env(mix_env)
    )
    local_base = median_filter(snap_env, size=int(2.0 * fps) | 1, mode="nearest")

    taps: list[float] = []
    snapped_count = 0
    for idx in chosen:
        t = float(beat_times[idx])
        c = int(np.clip(round(t * fps), 0, n_frames - 1))
        lo = max(0, c - snap_radius)
        hi = min(n_frames, c + snap_radius + 1)
        seg = snap_env[lo:hi]
        peak_rel = int(np.argmax(seg))
        peak_val = float(seg[peak_rel])
        if peak_val >= max(0.35, float(local_base[c]) * 1.8):
            t_snap = (lo + peak_rel) / fps
            taps.append(round(t_snap, 3))
            snapped_count += 1
        else:
            taps.append(round(t, 3))

    # Stats summary
    gaps = np.diff(taps) if len(taps) > 1 else np.array([0.0])
    one_beat_bars = int(np.sum(bar_step == 1))
    two_beat_bars = int(np.sum(bar_step == 2))
    # Verify zero parity-breaking jumps in beat-index space
    idx_diffs = np.diff(chosen) if len(chosen) > 1 else np.array([0])
    odd_jumps_gt1 = int(np.sum((idx_diffs > 1) & (idx_diffs % 2 == 1)))

    info = {
        "strong_parity": strong_parity,
        "one_beat_bars": one_beat_bars,
        "two_beat_bars": two_beat_bars,
        "snapped_count": snapped_count,
        "odd_jumps_gt1": odd_jumps_gt1,
        "gap_min": float(gaps.min()),
        "gap_med": float(np.median(gaps)),
        "gap_max": float(gaps.max()),
    }
    print(
        f"  bars: 1-beat={one_beat_bars}, 2-beat={two_beat_bars} | "
        f"taps={len(taps)} (snapped={snapped_count}, parity_flips={odd_jumps_gt1}) | "
        f"gap min/med/max={info['gap_min']:.2f}/{info['gap_med']:.2f}/{info['gap_max']:.2f}s"
    )
    return taps, info


def render_preview_audio(
    input_path: str,
    taps: list[float],
    preview_out: str,
    sr: int = 22050,
) -> None:
    """Mix a crisp woodblock click at every tap timestamp onto the original song for verification."""
    import soundfile as sf

    audio = decode_audio(input_path, sr=sr, channels=1).copy()
    # Synthesize a 28ms crisp woodblock click (1200 Hz + 2400 Hz fast decay)
    click_len = int(0.028 * sr)
    tc = np.arange(click_len, dtype=np.float32) / sr
    click = (
        0.7 * np.sin(2 * np.pi * 1200.0 * tc) + 0.3 * np.sin(2 * np.pi * 2400.0 * tc)
    ) * np.exp(-tc * 140.0)
    click *= 0.55

    audio *= 0.75
    for t in taps:
        s = int(round(t * sr))
        if 0 <= s < len(audio):
            e = min(len(audio), s + click_len)
            audio[s:e] += click[: e - s]

    audio = np.clip(audio, -0.98, 0.98)
    os.makedirs(os.path.dirname(os.path.abspath(preview_out)), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmpdir:
        wav_path = os.path.join(tmpdir, "preview.wav")
        sf.write(wav_path, audio, sr)
        subprocess.run(
            ["ffmpeg", "-y", "-i", wav_path, "-b:a", "160k", preview_out],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    print(f"  wrote preview click track -> {preview_out}")


def write_beatmap(
    output: str,
    taps: list[float],
    bpm: float,
    duration: float,
    title: str,
    audio_url: str,
    export_name: str,
    method_note: str,
    choreo_ts_block: str = "",
) -> None:
    lines = [
        "    " + ", ".join(f"{t:.3f}" for t in taps[i : i + 10]) + ","
        for i in range(0, len(taps), 10)
    ]
    extra = f"\n{choreo_ts_block}" if choreo_ts_block else ""
    content = f"""import type {{ Beatmap }} from '../types';

/**
 * 曲目：{title}
 * 生成方式：{method_note}
 * BPM: {bpm:.2f} | 总拍数: {len(taps)} | 时长: {duration:.2f}s
 */
export const {export_name}: Beatmap = {{
  title: {json.dumps(title, ensure_ascii=False)},
  bpm: {bpm:.2f},
  audioUrl: {json.dumps(audio_url, ensure_ascii=False)},
  offset: 0,
  taps: [
{chr(10).join(lines)}
  ],{extra}
}};
"""
    os.makedirs(os.path.dirname(os.path.abspath(output)), exist_ok=True)
    with open(output, "w", encoding="utf-8") as f:
        f.write(content)


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("input", help="Input audio file (mp3/flac/wav)")
    parser.add_argument("output", help="Output TypeScript beatmap file")
    parser.add_argument("--title", required=True, help="Song display title")
    parser.add_argument("--audio-url", required=True, help="Public URL for BGM playback")
    parser.add_argument("--export-name", default="CUSTOM_BEATMAP", help="Exported TS constant name")
    parser.add_argument(
        "--bpm-hint",
        type=float,
        default=None,
        help="Optional BPM hint (searches within ±4 BPM around this value)",
    )
    parser.add_argument(
        "--density",
        choices=["easy", "normal", "full"],
        default="normal",
        help="Tap density preset: easy (2-beat on fast songs), normal (1-beat groove + 2-beat calm), full (mostly 1-beat)",
    )
    parser.add_argument(
        "--first-beat",
        type=float,
        default=0.5,
        help="Skip taps before this time in seconds (default 0.5s)",
    )
    parser.add_argument(
        "--demucs",
        action="store_true",
        help="Use Demucs (htdemucs) to separate the drums stem before tracking (slower on CPU, highest accuracy for dense mixes)",
    )
    parser.add_argument(
        "--dynamic-grid",
        action="store_true",
        help="Force dynamic beat tracking instead of auto-detecting constant BPM",
    )
    parser.add_argument(
        "--preview-audio",
        default=None,
        help="Optional output path (.mp3) with click track mixed onto the original audio for verification",
    )
    parser.add_argument(
        "--no-choreography",
        action="store_true",
        help="Skip automatic camera events, theme transitions, and per-section hitSounds",
    )
    parser.add_argument(
        "--palette",
        choices=["auto", "bright", "neon", "warm", "nature"],
        default="auto",
        help="Color theme palette for auto choreography (default: auto)",
    )
    parser.add_argument(
        "--intensity",
        choices=["subtle", "normal", "wild"],
        default="normal",
        help="Camera choreography intensity (default: normal)",
    )
    args = parser.parse_args()

    sr = 22050
    mix_audio = decode_audio(args.input, sr=sr, channels=1)
    drums_audio = separate_drums_mono(args.input, target_sr=sr) if args.demucs else None

    stats = estimate_tempo_and_grid(
        mix_audio,
        drums_audio,
        sr=sr,
        bpm_hint=args.bpm_hint,
        force_dynamic=args.dynamic_grid,
    )
    taps, info = select_phase_locked_taps(
        stats,
        density=args.density,
        first_beat=args.first_beat,
    )

    choreo_ts_block = ""
    choreo_note = ""
    if not args.no_choreography:
        choreo_mod = _load_choreography_module()
        choreo: dict[str, Any] = choreo_mod.generate_choreography(
            mix_audio,
            sr,
            taps,
            stats["bpm"],
            palette=args.palette,
            intensity=args.intensity,
        )
        choreo_ts_block = choreo_mod.format_ts_choreography_fields(choreo)
        cs = choreo["summary"]
        choreo_note = (
            f" -> 自动运镜/主题/音效（{cs['palette']}，{cs['events']} 镜头事件 / {cs['hitSounds']} 音效段）"
        )
        print(
            f"  choreography: palette={cs['palette']}, segments={cs['segments']}, "
            f"events={cs['events']}, hitSounds={cs['hitSounds']} (barrel_roll={cs['barrel_roll']})"
        )

    grid_label = "恒定网格" if stats["grid_mode"] == "constant" else "动态节拍网格"
    src_label = "Demucs 鼓轨分离" if stats["has_real_drums"] else "全混音分析"
    note = (
        f"{src_label} -> 高精度定速（{grid_label}）-> 小节强弱拍相位锁定（{args.density}，"
        f"1拍小节 {info['one_beat_bars']} / 2拍小节 {info['two_beat_bars']}）{choreo_note}"
    )
    write_beatmap(
        args.output,
        taps,
        stats["bpm"],
        stats["duration"],
        args.title,
        args.audio_url,
        args.export_name,
        note,
        choreo_ts_block=choreo_ts_block,
    )
    if args.preview_audio:
        render_preview_audio(args.input, taps, args.preview_audio, sr=sr)

    print(f"Generated {args.output}: {len(taps)} taps @ {stats['bpm']:.2f} BPM")


if __name__ == "__main__":
    main()
