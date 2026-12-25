#!/usr/bin/env python3
"""
Automatically generate musical camera choreography (`events`), theme transitions
(`theme`), and per-section hit sounds (`hitSound` / `hitSounds`) for a Flying
Birds beatmap.

Can be used in two ways:
  1. Standalone on any existing `.ts` or `.json` beatmap + its audio file:
       ~/.cache/demucs-venv/bin/python scripts/generate-choreography.py \\
         public/audio/henceforth.mp3 src/game/beatmaps/henceforth.ts

  2. Imported and called automatically by `scripts/generate-beatmap.py`.

How it works:
  1. Decodes the audio and computes RMS energy, low-end bass energy (30-180 Hz),
     spectral brightness, and local tap density across the beatmap timeline.
  2. Segments the song into bar-aligned musical phrases (intro / calm / verse /
     chorus / climax / outro) snapped to actual tap timestamps.
  3. Picks a cohesive theme palette matching the track's tempo & brightness,
     scheduling hard-cut theme switches on high-energy drops and smooth fades
     on bridges/outros.
  4. Generates deterministic camera events (zoom pushes, subtle tilts, wide
     bridge pull-outs, shake/chroma/flash on drops, and a signature 360° barrel
     roll on the song's climax — keeping `rotate` cumulative so it never unwinds).
  5. Assigns musical per-section `hitSounds` (woodblock / bell / kick / clap /
     snare) matched to each section's energy and spectral character.

Requires: numpy, scipy, librosa, soundfile, ffmpeg.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import tempfile
from typing import Any

import numpy as np


PALETTES: dict[str, dict[str, str]] = {
    "bright": {
        "intro": "daylight",
        "verse": "sunset",
        "chorus": "midnight",
        "climax": "cyber",
        "bridge": "sakura",
        "outro": "daylight",
    },
    "neon": {
        "intro": "midnight",
        "verse": "sunset",
        "chorus": "cyber",
        "climax": "cyber",
        "bridge": "sakura",
        "outro": "midnight",
    },
    "warm": {
        "intro": "sunset",
        "verse": "daylight",
        "chorus": "midnight",
        "climax": "cyber",
        "bridge": "sakura",
        "outro": "sunset",
    },
    "nature": {
        "intro": "forest",
        "verse": "daylight",
        "chorus": "sunset",
        "climax": "sakura",
        "bridge": "sakura",
        "outro": "forest",
    },
}


def decode_audio_mono(input_path: str, sr: int = 22050) -> np.ndarray:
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
                "1",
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
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    return np.asarray(audio, dtype=np.float32)


def _snap_to_tap(taps: np.ndarray, t: float) -> float:
    idx = int(np.argmin(np.abs(taps - t)))
    return round(float(taps[idx]), 3)


def _choose_palette(
    palette_arg: str,
    bpm: float,
    low_ratio: float,
    brightness_hz: float,
) -> tuple[str, dict[str, str]]:
    if palette_arg in PALETTES:
        return palette_arg, PALETTES[palette_arg]
    if bpm <= 112.0:
        return "nature", PALETTES["nature"]
    if low_ratio >= 0.72:
        return "neon", PALETTES["neon"]
    if brightness_hz >= 2100.0:
        return "bright", PALETTES["bright"]
    return "warm", PALETTES["warm"]


def generate_choreography(
    audio: np.ndarray,
    sr: int,
    taps: list[float],
    bpm: float,
    palette: str = "auto",
    intensity: str = "normal",
) -> dict[str, Any]:
    """
    Analyze audio + taps and return:
      {
        "theme": ThemeId,
        "events": list[dict],
        "hitSound": HitSoundId,
        "hitSounds": list[dict],
        "summary": dict,
      }
    """
    import librosa
    from scipy.ndimage import uniform_filter1d
    from scipy.signal import butter, sosfiltfilt

    if len(taps) < 8:
        return {
            "theme": "daylight",
            "events": [{"t": 0.0, "duration": 0.0, "zoom": 1.0, "rotate": 0, "theme": "daylight"}],
            "hitSound": "kick",
            "hitSounds": [],
            "summary": {"palette": "bright", "segments": 1, "events": 1, "hitSounds": 0},
        }

    taps_arr = np.asarray(taps, dtype=np.float64)
    duration = len(audio) / sr
    hop = 256
    fps = sr / hop

    # --- 1. Audio feature extraction -----------------------------------------
    rms = librosa.feature.rms(y=audio, frame_length=1024, hop_length=hop)[0]
    sos_low = butter(4, [30.0, 180.0], btype="bandpass", fs=sr, output="sos")
    low_audio = sosfiltfilt(sos_low, audio)
    low_rms = librosa.feature.rms(y=low_audio, frame_length=1024, hop_length=hop)[0]
    centroid = librosa.feature.spectral_centroid(y=audio, sr=sr, hop_length=hop)[0]

    n_frames = min(len(rms), len(low_rms), len(centroid))
    rms = rms[:n_frames]
    low_rms = low_rms[:n_frames]
    centroid = centroid[:n_frames]

    low_ratio = float(np.sqrt(np.mean(low_audio**2)) / (np.sqrt(np.mean(audio**2)) + 1e-8))
    active_mask = rms > np.percentile(rms, 25)
    brightness_hz = float(np.median(centroid[active_mask])) if np.any(active_mask) else 1800.0

    # Smooth curves over ~2.5s window for phrase-level structure
    smooth_win = max(5, int(round(2.5 * fps)))
    rms_s = uniform_filter1d(rms, size=smooth_win, mode="nearest")
    low_s = uniform_filter1d(low_rms, size=smooth_win, mode="nearest")

    rms_ref = float(np.percentile(rms_s, 85)) + 1e-8
    low_ref = float(np.percentile(low_s, 85)) + 1e-8

    # --- 2. Divide song into phrase blocks (8 beats or ~4-6 seconds) ---------
    period = 60.0 / max(50.0, bpm)
    block_beats = 8 if bpm >= 120.0 else 4
    block_sec = max(3.2, min(6.5, block_beats * period))

    start_t = float(taps_arr[0])
    end_t = float(taps_arr[-1])
    edges = [start_t]
    cur = start_t + block_sec
    while cur < end_t - block_sec * 0.65:
        edges.append(_snap_to_tap(taps_arr, cur))
        cur += block_sec
    edges.append(end_t)
    # Deduplicate monotonic edges
    clean_edges = [edges[0]]
    for e in edges[1:]:
        if e > clean_edges[-1] + 1.5:
            clean_edges.append(e)
    if clean_edges[-1] < end_t:
        clean_edges[-1] = end_t

    blocks: list[dict[str, float]] = []
    for k in range(len(clean_edges) - 1):
        t0, t1 = clean_edges[k], clean_edges[k + 1]
        f0 = int(np.clip(round(t0 * fps), 0, n_frames - 1))
        f1 = int(np.clip(round(t1 * fps), f0 + 1, n_frames))
        e_rms = float(rms_s[f0:f1].mean()) / rms_ref
        e_low = float(low_s[f0:f1].mean()) / low_ref
        # Local tap density relative to quarter-note rate
        in_taps = taps_arr[(taps_arr >= t0 - 1e-6) & (taps_arr <= t1 + 1e-6)]
        rate = len(in_taps) / max(0.5, t1 - t0)
        q_rate = bpm / 60.0
        dens = min(1.2, rate / max(0.2, q_rate))
        energy = 0.50 * e_rms + 0.30 * e_low + 0.20 * dens
        bright = float(np.median(centroid[f0:f1]))
        blocks.append(
            {
                "t0": t0,
                "t1": t1,
                "energy": energy,
                "rms": e_rms,
                "low": e_low,
                "dens": dens,
                "bright": bright,
            }
        )

    if not blocks:
        return {
            "theme": "daylight",
            "events": [{"t": 0.0, "duration": 0.0, "zoom": 1.0, "rotate": 0, "theme": "daylight"}],
            "hitSound": "kick",
            "hitSounds": [],
            "summary": {"palette": "bright", "segments": 1, "events": 1, "hitSounds": 0},
        }

    # --- 3. Classify blocks into roles & merge consecutive same-role blocks --
    energies = np.array([b["energy"] for b in blocks], dtype=np.float64)
    p30 = float(np.percentile(energies, 30))
    p65 = float(np.percentile(energies, 65))
    p85 = float(np.percentile(energies, 85))

    raw_roles: list[str] = []
    for i, b in enumerate(blocks):
        if i == 0 and b["energy"] < p85:
            raw_roles.append("intro")
        elif i == len(blocks) - 1 and b["energy"] < p65:
            raw_roles.append("outro")
        elif b["energy"] <= max(0.42, p30) or (b["dens"] < 0.62 and b["rms"] < 0.65):
            raw_roles.append("bridge")
        elif b["energy"] >= max(0.84, p65):
            raw_roles.append("chorus")
        else:
            raw_roles.append("verse")

    # Smooth isolated 1-block blips so camera/theme/hitSound don't flicker rapidly
    if len(raw_roles) >= 3:
        for _ in range(2):
            for i in range(1, len(raw_roles) - 1):
                if raw_roles[i - 1] == raw_roles[i + 1] and raw_roles[i] != raw_roles[i - 1]:
                    raw_roles[i] = raw_roles[i - 1]

    # Merge adjacent blocks with identical role
    segments: list[dict[str, Any]] = []
    for b, role in zip(blocks, raw_roles):
        if segments and segments[-1]["role"] == role:
            seg = segments[-1]
            dur_old = seg["t1"] - seg["t0"]
            dur_new = b["t1"] - b["t0"]
            tot = dur_old + dur_new
            seg["t1"] = b["t1"]
            seg["energy"] = (seg["energy"] * dur_old + b["energy"] * dur_new) / tot
            seg["low"] = (seg["low"] * dur_old + b["low"] * dur_new) / tot
            seg["bright"] = (seg["bright"] * dur_old + b["bright"] * dur_new) / tot
            seg["peak_energy"] = max(seg["peak_energy"], b["energy"])
        else:
            segments.append(
                {
                    "role": role,
                    "t0": b["t0"],
                    "t1": b["t1"],
                    "energy": b["energy"],
                    "low": b["low"],
                    "bright": b["bright"],
                    "peak_energy": b["energy"],
                }
            )

    # Absorb any remaining ultra-short (< 7.5s) middle segments into their previous neighbor
    if len(segments) >= 4:
        merged: list[dict[str, Any]] = [segments[0]]
        for seg in segments[1:-1]:
            if seg["t1"] - seg["t0"] < 7.5 and merged:
                prev = merged[-1]
                dur_old = prev["t1"] - prev["t0"]
                dur_new = seg["t1"] - seg["t0"]
                tot = dur_old + dur_new
                prev["t1"] = seg["t1"]
                prev["energy"] = (prev["energy"] * dur_old + seg["energy"] * dur_new) / tot
                prev["low"] = (prev["low"] * dur_old + seg["low"] * dur_new) / tot
                prev["bright"] = (prev["bright"] * dur_old + seg["bright"] * dur_new) / tot
                prev["peak_energy"] = max(prev["peak_energy"], seg["peak_energy"])
            else:
                merged.append(seg)
        merged.append(segments[-1])
        segments = merged

    # Promote the strongest chorus in the middle/second half to "climax"
    chorus_indices = [
        i for i, s in enumerate(segments) if s["role"] == "chorus" and s["t0"] >= duration * 0.25
    ]
    if chorus_indices:
        climax_idx = max(chorus_indices, key=lambda i: segments[i]["peak_energy"])
        segments[climax_idx]["role"] = "climax"

    # --- 4. Palette & intensity scaling --------------------------------------
    palette_name, pal = _choose_palette(palette, bpm, low_ratio, brightness_hz)
    scale_map = {"subtle": 0.62, "normal": 1.0, "wild": 1.32}
    amp = scale_map.get(intensity, 1.0)
    if bpm <= 105.0 and intensity == "normal":
        # Acoustic / slow songs feel much better with gentler camera motion
        amp *= 0.78

    init_theme = pal["intro"]

    # --- 5. Build CameraEvent timeline ---------------------------------------
    events: list[dict[str, Any]] = []
    cur_rot = 0.0
    cur_theme = init_theme
    did_barrel_roll = False

    def r2(v: float) -> float:
        return round(float(v), 2)

    def r3(v: float) -> float:
        return round(float(v), 3)

    # Opening setup at t=0 + gentle push-in on first tap
    events.append(
        {
            "t": 0.0,
            "duration": 0.0,
            "zoom": r2(1.0 - 0.10 * amp),
            "rotate": 0,
            "theme": init_theme,
        }
    )
    events.append(
        {
            "t": r3(start_t),
            "duration": r2(min(4.0, max(1.6, (segments[0]["t1"] - start_t) * 0.45))),
            "zoom": 1.0,
            "rotate": 0,
            "easing": "easeOut",
        }
    )

    prev_energy = segments[0]["energy"]
    tilt_sign = 1.0

    for idx, seg in enumerate(segments):
        if idx == 0:
            continue
        role = seg["role"]
        t0 = seg["t0"]
        seg_dur = seg["t1"] - t0
        e_jump = seg["energy"] - prev_energy
        target_theme = pal.get(role, pal["verse"])
        theme_changed = target_theme != cur_theme

        if role == "climax" and not did_barrel_roll and seg_dur >= 4.0:
            did_barrel_roll = True
            # Signature 360° barrel roll into the climax!
            cur_rot += 360.0
            ev: dict[str, Any] = {
                "t": r3(t0),
                "duration": r2(min(1.8, max(1.25, 4 * period))),
                "zoom": r2(1.0 + 0.22 * amp),
                "rotate": int(round(cur_rot)),
                "easing": "easeInOut",
                "chroma": r2(min(0.85, 0.60 * amp)),
                "flash": r2(min(0.55, 0.36 * amp)),
                "flashColor": "accent",
            }
            if theme_changed:
                ev["theme"] = target_theme
                cur_theme = target_theme
            events.append(ev)

            # Settle zoom after barrel roll
            settle_t = _snap_to_tap(taps_arr, min(seg["t1"] - 0.5, t0 + 2.2))
            if settle_t > t0 + 1.0:
                events.append(
                    {
                        "t": r3(settle_t),
                        "duration": 0.9,
                        "zoom": r2(1.0 + 0.04 * amp),
                        "rotate": int(round(cur_rot)),
                        "easing": "easeOut",
                    }
                )

            # Mid-climax swing if section is long enough
            if seg_dur >= 10.0:
                mid_t = _snap_to_tap(taps_arr, t0 + seg_dur * 0.5)
                swing = round(12.0 * amp * tilt_sign)
                tilt_sign = -tilt_sign
                events.append(
                    {
                        "t": r3(mid_t),
                        "duration": 0.65,
                        "zoom": r2(1.0 + 0.16 * amp),
                        "rotate": int(round(cur_rot + swing)),
                        "easing": "easeInOut",
                        "chroma": r2(min(0.6, 0.38 * amp)),
                    }
                )
                back_t = _snap_to_tap(taps_arr, min(seg["t1"] - 0.5, mid_t + 2.4))
                if back_t > mid_t + 0.7:
                    events.append(
                        {
                            "t": r3(back_t),
                            "duration": 0.9,
                            "zoom": 1.0,
                            "rotate": int(round(cur_rot)),
                            "easing": "easeOut",
                        }
                    )

        elif role in ("chorus", "climax"):
            is_big_drop = e_jump >= 0.18
            if is_big_drop:
                # Hard-cut theme + punchy impact + snappy zoom-in (two events at same t)
                if theme_changed:
                    events.append(
                        {
                            "t": r3(t0),
                            "duration": 0,
                            "theme": target_theme,
                            "shake": r2(min(0.75, 0.48 * amp)),
                            "chroma": r2(min(0.85, 0.58 * amp)),
                            "flash": r2(min(0.55, 0.40 * amp)),
                            "flashColor": "warning",
                        }
                    )
                    cur_theme = target_theme
                tilt = round(10.0 * amp * tilt_sign)
                tilt_sign = -tilt_sign
                events.append(
                    {
                        "t": r3(t0),
                        "duration": 0.45,
                        "zoom": r2(1.0 + 0.24 * amp),
                        "rotate": int(round(cur_rot + tilt)),
                        "easing": "backOut",
                    }
                )
                settle_t = _snap_to_tap(taps_arr, min(seg["t1"] - 0.4, t0 + 1.8))
                if settle_t > t0 + 0.6:
                    events.append(
                        {
                            "t": r3(settle_t),
                            "duration": 1.0,
                            "zoom": r2(1.0 + 0.04 * amp),
                            "rotate": int(round(cur_rot)),
                            "easing": "easeOut",
                        }
                    )
            else:
                # Smooth energetic push
                tilt = round(7.0 * amp * tilt_sign)
                tilt_sign = -tilt_sign
                ev = {
                    "t": r3(t0),
                    "duration": 0.75,
                    "zoom": r2(1.0 + 0.16 * amp),
                    "rotate": int(round(cur_rot + tilt)),
                    "easing": "backOut",
                    "flash": r2(min(0.35, 0.24 * amp)),
                    "flashColor": "accent",
                }
                if theme_changed:
                    ev["theme"] = target_theme
                    cur_theme = target_theme
                events.append(ev)
                settle_t = _snap_to_tap(taps_arr, min(seg["t1"] - 0.4, t0 + 2.0))
                if settle_t > t0 + 0.8:
                    events.append(
                        {
                            "t": r3(settle_t),
                            "duration": 1.0,
                            "zoom": 1.0,
                            "rotate": int(round(cur_rot)),
                            "easing": "easeOut",
                        }
                    )

        elif role == "bridge":
            # Cinematic wide-angle pull-out + gentle tilt + smooth theme blend
            tilt = round(-7.0 * amp)
            ev = {
                "t": r3(t0),
                "duration": r2(min(2.2, max(1.2, seg_dur * 0.35))),
                "zoom": r2(max(0.68, 1.0 - 0.22 * amp)),
                "rotate": int(round(cur_rot + tilt)),
                "easing": "easeInOut",
            }
            if theme_changed:
                ev["theme"] = target_theme
                cur_theme = target_theme
            events.append(ev)

        elif role == "outro":
            ev = {
                "t": r3(t0),
                "duration": r2(min(2.6, max(1.4, seg_dur * 0.45))),
                "zoom": r2(max(0.76, 1.0 - 0.16 * amp)),
                "rotate": int(round(cur_rot)),
                "easing": "easeInOut",
            }
            if theme_changed:
                ev["theme"] = target_theme
                cur_theme = target_theme
            events.append(ev)

        else:
            # Verse: gentle reset / subtle breathing angle
            tilt = round(5.0 * amp * tilt_sign)
            tilt_sign = -tilt_sign
            ev = {
                "t": r3(t0),
                "duration": 0.9,
                "zoom": r2(1.0 + 0.06 * amp),
                "rotate": int(round(cur_rot + tilt)),
                "easing": "easeInOut",
            }
            if theme_changed:
                ev["theme"] = target_theme
                cur_theme = target_theme
            events.append(ev)
            if seg_dur >= 6.0:
                settle_t = _snap_to_tap(taps_arr, t0 + 2.4)
                if settle_t > t0 + 1.0:
                    events.append(
                        {
                            "t": r3(settle_t),
                            "duration": 1.0,
                            "zoom": 1.0,
                            "rotate": int(round(cur_rot)),
                            "easing": "easeOut",
                        }
                    )

        prev_energy = seg["energy"]

    # Ensure there's a gentle outro pull-out even if the final segment stayed loud
    if segments[-1]["role"] != "outro" and end_t > 12.0:
        outro_t = _snap_to_tap(taps_arr, max(start_t + 4.0, end_t - 5.0))
        events.append(
            {
                "t": r3(outro_t),
                "duration": 2.2,
                "zoom": r2(max(0.80, 1.0 - 0.14 * amp)),
                "rotate": int(round(cur_rot)),
                "theme": pal["outro"],
                "easing": "easeInOut",
            }
        )

    events.sort(key=lambda ev: ev["t"])

    # --- 6. Build per-section hitSound / hitSounds ---------------------------
    default_hit_sound = "woodblock" if bpm <= 105.0 and low_ratio < 0.62 else "kick"
    raw_hs: list[dict[str, Any]] = []
    for idx, seg in enumerate(segments):
        role = seg["role"]
        if role == "intro":
            snd = "woodblock" if seg["bright"] < 2300.0 else "bell"
        elif role == "bridge":
            snd = "bell"
        elif role == "outro":
            snd = "bell"
        elif role == "climax":
            snd = "clap" if bpm >= 115.0 else "snare"
        elif role == "chorus":
            snd = "kick" if seg["low"] >= 0.72 else "clap"
        else:
            # verse
            snd = "kick" if (bpm >= 115.0 and seg["low"] >= 0.55) else "woodblock"

        sec: dict[str, Any] = {"sound": snd}
        if idx > 0:
            sec["from"] = round(max(0.0, seg["t0"] - 0.05), 2)
        else:
            sec["from"] = 0
        if idx < len(segments) - 1:
            sec["to"] = round(max(0.0, seg["t1"] - 0.05), 2)
        raw_hs.append(sec)

    # Merge adjacent hitSound sections with the same sound
    hit_sounds: list[dict[str, Any]] = []
    for sec in raw_hs:
        if hit_sounds and hit_sounds[-1]["sound"] == sec["sound"]:
            if "to" in sec:
                hit_sounds[-1]["to"] = sec["to"]
            else:
                hit_sounds[-1].pop("to", None)
        else:
            hit_sounds.append(dict(sec))

    return {
        "theme": init_theme,
        "events": events,
        "hitSound": default_hit_sound,
        "hitSounds": hit_sounds,
        "summary": {
            "palette": palette_name,
            "segments": len(segments),
            "events": len(events),
            "hitSounds": len(hit_sounds),
            "barrel_roll": did_barrel_roll,
        },
    }


def format_ts_choreography_fields(choreo: dict[str, Any]) -> str:
    """Format `theme`, `events`, `hitSound`, `hitSounds` as TypeScript object properties."""
    lines: list[str] = []
    lines.append(f"  theme: {json.dumps(choreo['theme'])},")
    if choreo.get("events"):
        lines.append("  events: [")
        for ev in choreo["events"]:
            parts = [f"{k}: {json.dumps(v, ensure_ascii=False)}" for k, v in ev.items()]
            lines.append("    { " + ", ".join(parts) + " },")
        lines.append("  ],")
    if choreo.get("hitSound"):
        lines.append(f"  hitSound: {json.dumps(choreo['hitSound'])},")
    if choreo.get("hitSounds"):
        lines.append("  hitSounds: [")
        for hs in choreo["hitSounds"]:
            parts = [f"{k}: {json.dumps(v, ensure_ascii=False)}" for k, v in hs.items()]
            lines.append("    { " + ", ".join(parts) + " },")
        lines.append("  ],")
    return "\n".join(lines)


def _read_ts_beatmap(path: str) -> dict[str, Any]:
    with open(path, "r", encoding="utf-8") as f:
        text = f.read()

    m_export = re.search(r"export const (\w+)\s*:\s*Beatmap\s*=", text)
    if not m_export:
        raise RuntimeError(f"could not find `export const ...: Beatmap =` in {path}")
    export_name = m_export.group(1)

    m_title = re.search(r"title:\s*(['\"])(.*?)\1", text)
    m_bpm = re.search(r"bpm:\s*([0-9]+(?:\.[0-9]+)?)", text)
    m_audio = re.search(r"audioUrl:\s*(['\"])(.*?)\1", text)
    m_offset = re.search(r"offset:\s*(-?[0-9]+(?:\.[0-9]+)?)", text)
    m_taps = re.search(r"taps:\s*\[(.*?)\]", text, re.S)
    if not m_taps:
        raise RuntimeError(f"could not find `taps: [...]` in {path}")
    taps = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", m_taps.group(1))]

    # Preserve existing header comment if present
    m_doc = re.search(r"(/\*\*.*?\*/)", text, re.S)
    doc_comment = m_doc.group(1) if m_doc else None

    return {
        "export_name": export_name,
        "title": m_title.group(2) if m_title else export_name,
        "bpm": float(m_bpm.group(1)) if m_bpm else 120.0,
        "audio_url": m_audio.group(2) if m_audio else "",
        "offset": float(m_offset.group(1)) if m_offset else 0.0,
        "taps": taps,
        "doc_comment": doc_comment,
    }


def _write_ts_beatmap_with_choreo(path: str, meta: dict[str, Any], choreo: dict[str, Any]) -> None:
    taps = meta["taps"]
    tap_lines = [
        "    " + ", ".join(f"{t:.3f}" for t in taps[i : i + 10]) + ","
        for i in range(0, len(taps), 10)
    ]
    doc = meta.get("doc_comment") or (
        f"/**\n * 曲目：{meta['title']}\n * BPM: {meta['bpm']:.2f} | 总拍数: {len(taps)}\n */"
    )
    offset_str = "0" if meta["offset"] == 0 else f"{meta['offset']}"
    choreo_block = format_ts_choreography_fields(choreo)
    audio_line = (
        f"  audioUrl: {json.dumps(meta['audio_url'], ensure_ascii=False)},\n"
        if meta.get("audio_url")
        else ""
    )

    content = f"""import type {{ Beatmap }} from '../types';

{doc}
export const {meta['export_name']}: Beatmap = {{
  title: {json.dumps(meta['title'], ensure_ascii=False)},
  bpm: {meta['bpm']:.2f},
{audio_line}  offset: {offset_str},
  taps: [
{chr(10).join(tap_lines)}
  ],
{choreo_block}
}};
"""
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("audio", help="Input audio file (mp3/flac/wav)")
    parser.add_argument("beatmap", help="Input beatmap file (.ts or .json)")
    parser.add_argument(
        "-o",
        "--output",
        default=None,
        help="Output path (defaults to updating the input beatmap file in-place)",
    )
    parser.add_argument(
        "--palette",
        choices=["auto", "bright", "neon", "warm", "nature"],
        default="auto",
        help="Color theme palette preset (default: auto)",
    )
    parser.add_argument(
        "--intensity",
        choices=["subtle", "normal", "wild"],
        default="normal",
        help="Camera motion intensity (default: normal)",
    )
    args = parser.parse_args()

    out_path = args.output or args.beatmap
    sr = 22050
    audio = decode_audio_mono(args.audio, sr=sr)

    if args.beatmap.lower().endswith(".json"):
        with open(args.beatmap, "r", encoding="utf-8") as f:
            data = json.load(f)
        taps = [float(t) for t in data.get("taps", [])]
        if not taps and data.get("sections"):
            cur = 0.0
            for sec in data["sections"]:
                iv = 60.0 / float(sec["bpm"])
                for _ in range(int(sec["beats"])):
                    taps.append(cur)
                    cur += iv
        bpm = float(data.get("bpm") or (60.0 / np.median(np.diff(taps)) if len(taps) > 1 else 120.0))
        choreo = generate_choreography(
            audio, sr, taps, bpm, palette=args.palette, intensity=args.intensity
        )
        data["theme"] = choreo["theme"]
        data["events"] = choreo["events"]
        data["hitSound"] = choreo["hitSound"]
        data["hitSounds"] = choreo["hitSounds"]
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
    else:
        meta = _read_ts_beatmap(args.beatmap)
        choreo = generate_choreography(
            audio, sr, meta["taps"], meta["bpm"], palette=args.palette, intensity=args.intensity
        )
        _write_ts_beatmap_with_choreo(out_path, meta, choreo)

    s = choreo["summary"]
    print(
        f"Choreographed {out_path}: palette={s['palette']}, segments={s['segments']}, "
        f"events={s['events']}, hitSounds={s['hitSounds']} (barrel_roll={s['barrel_roll']})"
    )


if __name__ == "__main__":
    main()
