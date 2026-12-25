#!/usr/bin/env python3
"""
Use Demucs (htdemucs) to separate the drums stem and extract low-frequency (30-150Hz)
kick drum beats into a Flying Birds TypeScript beatmap module.

This is the legacy kick-only method. It works well for percussion-driven tracks
where the low-frequency kick is clearly audible, but can drift or choose masked
kicks on other songs. Prefer scripts/generate-beatmap.py (audible-beat selection)
unless you specifically want kick-only beats.

Usage:
  python3 scripts/generate-kick-beatmap.py <input.mp3> <output.ts> --title "Song Name" --audio-url "/audio/song.mp3"
"""

import argparse
import os
import subprocess
import tempfile
import numpy as np
import soundfile as sf
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model
from scipy.signal import butter, find_peaks, sosfiltfilt


def separate_drums(input_path: str, sr: int = 44100) -> tuple[np.ndarray, int]:
    with tempfile.TemporaryDirectory() as tmpdir:
        wav_path = os.path.join(tmpdir, "input.wav")
        subprocess.run(
            ["ffmpeg", "-y", "-i", input_path, "-ar", str(sr), "-ac", "2", "-c:a", "pcm_f32le", wav_path],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        audio, read_sr = sf.read(wav_path, dtype="float32")

    torch.set_num_threads(min(8, os.cpu_count() or 4))
    model = get_model("htdemucs")
    model.cpu()
    model.eval()

    wav = torch.from_numpy(audio.T).unsqueeze(0)
    ref = wav.mean(0)
    wav_norm = (wav - ref.mean()) / (ref.std() + 1e-8)

    with torch.no_grad():
        sources = apply_model(model, wav_norm, device="cpu", shifts=1, split=True, overlap=0.25, progress=True)
    sources = sources * (ref.std() + 1e-8) + ref.mean()

    drums_idx = model.sources.index("drums")
    drums = sources[0, drums_idx].cpu().numpy().T
    return drums, read_sr


def extract_low_freq_beats(drums: np.ndarray, sr: int, min_rms: float = 0.032) -> dict:
    mono = drums.mean(axis=1) if drums.ndim == 2 else drums
    dur = len(mono) / sr

    sos = butter(4, [30, 150], btype="bandpass", fs=sr, output="sos")
    low = sosfiltfilt(sos, mono)

    hop, win = 128, 512
    n_frames = (len(low) - win) // hop + 1
    frames = np.lib.stride_tricks.sliding_window_view(low, win)[::hop]
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    times = (np.arange(n_frames) * hop + win * 0.15) / sr
    fps = sr / hop

    log_rms = np.log1p(rms * 50.0)
    odf = np.maximum(0.0, np.diff(log_rms, prepend=log_rms[0]))
    odf = np.convolve(odf, np.array([0.25, 0.5, 0.25]), mode="same")

    # Coarse + fine BPM estimation via autocorrelation & phase comb
    ac = np.correlate(odf - odf.mean(), odf - odf.mean(), mode="full")[len(odf) - 1 :]
    lo_lag, hi_lag = int(fps * 60 / 200), int(fps * 60 / 60)
    coarse_lag = lo_lag + int(np.argmax(ac[lo_lag:hi_lag]))
    coarse_bpm = 60.0 * fps / coarse_lag

    best_bpm, best_phase, best_score = coarse_bpm, 0.0, -1.0
    for bpm in np.linspace(max(60.0, coarse_bpm - 3.0), min(200.0, coarse_bpm + 3.0), 301):
        period = 60.0 / bpm
        bins = 100
        phase_idx = ((times % period) / period * bins).astype(int) % bins
        hist = np.bincount(phase_idx, weights=odf, minlength=bins)
        mx = hist.max()
        if mx > best_score:
            best_score = mx
            best_bpm = bpm
            best_phase = (hist.argmax() + 0.5) / bins * period

    local_win = int(0.5 * fps) | 1
    pad = local_win // 2
    padded = np.pad(odf, pad, mode="reflect")
    cumsum = np.cumsum(np.insert(padded, 0, 0.0))
    local_mean = (cumsum[local_win:] - cumsum[:-local_win]) / local_win

    global_p95 = np.percentile(odf[odf > 0], 95)
    abs_floor = global_p95 * 0.20
    thresh = np.maximum(local_mean * 2.1 + abs_floor * 0.4, abs_floor)
    peaks, _ = find_peaks(odf, height=thresh, distance=int(0.18 * fps), prominence=abs_floor * 0.5)

    rad = max(1, int(0.015 * fps))
    kick_times = [
        float(times[p])
        for p in peaks
        if float(np.max(rms[max(0, p - rad) : min(len(rms), p + rad + 1)])) >= min_rms
    ]

    period = 60.0 / best_bpm
    taps: list[float] = []
    guide_count = 0

    t = best_phase
    while t < 0.8:
        t += period
    while kick_times and t < kick_times[0] - period * 0.85:
        taps.append(round(float(t), 4))
        guide_count += 1
        t += period * 2

    for kt in kick_times:
        if taps and kt - taps[-1] > period * 2.4:
            k = np.ceil((taps[-1] + period * 1.4 - best_phase) / (period * 2))
            ft = best_phase + k * period * 2
            while ft < kt - period * 0.85:
                taps.append(round(float(ft), 4))
                guide_count += 1
                ft += period * 2
        taps.append(round(float(kt), 4))

    return {
        "bpm": round(float(best_bpm), 2),
        "duration": round(float(dur), 2),
        "kick_count": len(kick_times),
        "guide_count": guide_count,
        "taps": taps,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Flying Birds beatmap using Demucs")
    parser.add_argument("input", help="Input audio file (mp3/wav/flac)")
    parser.add_argument("output", help="Output TypeScript beatmap file")
    parser.add_argument("--title", required=True, help="Song display title")
    parser.add_argument("--audio-url", required=True, help="Public URL for BGM playback")
    parser.add_argument("--export-name", default="CUSTOM_BEATMAP", help="Exported TS constant name")
    args = parser.parse_args()

    drums, sr = separate_drums(args.input)
    result = extract_low_freq_beats(drums, sr)

    taps = result["taps"]
    lines = [
        "    " + ", ".join(f"{t:.3f}" for t in taps[i : i + 10]) + ","
        for i in range(0, len(taps), 10)
    ]

    content = f"""import type {{ Beatmap }} from '../types';

/**
 * 曲目：{args.title}
 * 生成方式：Demucs (htdemucs) 分离鼓轨 -> 30-150Hz 零相移带通滤波 -> 低频底鼓瞬态峰值提取
 * BPM: {result['bpm']:.2f} | 总拍数: {len(taps)}（底鼓 {result['kick_count']} 拍 + 间奏过渡 {result['guide_count']} 拍）| 时长: {result['duration']:.2f}s
 */
export const {args.export_name}: Beatmap = {{
  title: {args.title!r},
  bpm: {result['bpm']:.2f},
  audioUrl: {args.audio_url!r},
  offset: 0,
  taps: [
{chr(10).join(lines)}
  ],
}};
"""
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        f.write(content)
    print(f"Generated {args.output}: {len(taps)} taps @ {result['bpm']} BPM")


if __name__ == "__main__":
    main()
