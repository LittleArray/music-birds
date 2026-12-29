#!/usr/bin/env python3
"""
Lint music-birds beatmap choreography (`events` and `hitSounds`) against
engine safety limits and gameplay comfort guidelines.

Checks:
  1. Event sort order (ascending by `t`).
  2. Recommended vs hard engine limits for `shake`, `chroma`, `flash`, `zoom`,
     plus dense-section `zoom <= 1.18` cap.
  3. Same-property overlapping intervals (`t2 < t1 + duration1` on zoom/rotate/
     panX/panY/theme).
  4. Unintended `rotate` unwind (e.g. 360 -> 0 spinning backward a full circle).
  5. Accent/hard-cut events off-beat by > 35 ms (exempting `events[0]` at t=0).
  6. Theme transitions closer than 8 musical beats (exempting t=0 init).
  7. Unrecovered zoomed-in (>1.18) or tilted (>10 deg) holds > 4.0s, with
     validated exemptions for:
       - `events[0]` t=0 initialization
       - Outro pull-out (`zoom 0.78-0.95` near song end)
       - Bridge breather (`zoom 0.78-0.85`, `|rotate % 360| <= 8 deg`, with a
         subsequent recovery event)
  8. `hitSounds` lead time (40-50 ms before section's first tap) and adjacent
     interval overlap (`prev.to > cur.from`).

Usage:
  python3 .agents/skills/beatmap-choreography/scripts/lint_choreography.py src/game/beatmaps/nanatsukaze.ts
  python3 .agents/skills/beatmap-choreography/scripts/lint_choreography.py --all
  python3 .agents/skills/beatmap-choreography/scripts/lint_choreography.py --all --brief
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import re
import sys
from typing import Any


def _strip_comments(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"//[^\n]*", "", text)
    return text


def _extract_array_block(text: str, key: str) -> str:
    m = re.search(rf"\b{key}\s*:\s*\[", text)
    if not m:
        return ""
    start = m.end()
    depth = 1
    i = start
    while i < len(text) and depth > 0:
        ch = text[i]
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
        i += 1
    return text[start : i - 1]


def _parse_js_objects(block: str) -> list[dict[str, Any]]:
    objs: list[dict[str, Any]] = []
    for m in re.finditer(r"\{([^{}]*)\}", block, flags=re.S):
        body = m.group(1)
        item: dict[str, Any] = {}
        for km in re.finditer(
            r"([a-zA-Z_]\w*)\s*:\s*(?:'([^']*)'|\"([^\"]*)\"|(-?\d+(?:\.\d+)?)|(true|false))",
            body,
        ):
            k = km.group(1)
            if km.group(2) is not None:
                item[k] = km.group(2)
            elif km.group(3) is not None:
                item[k] = km.group(3)
            elif km.group(4) is not None:
                item[k] = float(km.group(4))
            elif km.group(5) is not None:
                item[k] = km.group(5) == "true"
        if item:
            objs.append(item)
    return objs


def parse_beatmap_choreo(path: str) -> dict[str, Any]:
    with open(path, "r", encoding="utf-8") as f:
        raw = f.read()
    clean = _strip_comments(raw)
    title_m = re.search(r"title\s*:\s*['\"]([^'\"]+)['\"]", clean)
    bpm_m = re.search(r"\bbpm\s*:\s*([0-9]+(?:\.[0-9]+)?)", clean)
    taps_block = _extract_array_block(clean, "taps")
    taps = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", taps_block)]
    events = _parse_js_objects(_extract_array_block(clean, "events"))
    hit_sounds = _parse_js_objects(_extract_array_block(clean, "hitSounds"))
    return {
        "path": path,
        "title": title_m.group(1) if title_m else os.path.basename(path),
        "bpm": float(bpm_m.group(1)) if bpm_m else 120.0,
        "taps": taps,
        "events": events,
        "hitSounds": hit_sounds,
    }


def _rot_mod_deg(rot: float) -> float:
    return ((rot + 180.0) % 360.0) - 180.0


def _nearest_tap(taps: list[float], t: float) -> tuple[float | None, float]:
    if not taps:
        return None, 0.0
    best = min(taps, key=lambda x: abs(x - t))
    return best, (t - best) * 1000.0


def _local_median_gap(taps: list[float], t: float, win: float = 2.0) -> float:
    sub = [x for x in taps if t - 0.1 <= x <= t + win]
    if len(sub) < 3:
        return 1.0
    gaps = sorted(sub[i + 1] - sub[i] for i in range(len(sub) - 1))
    return gaps[len(gaps) // 2]


def lint_file(path: str) -> dict[str, Any]:
    data = parse_beatmap_choreo(path)
    taps: list[float] = data["taps"]
    events: list[dict[str, Any]] = data["events"]
    hit_sounds: list[dict[str, Any]] = data["hitSounds"]
    bpm: float = data["bpm"]
    beat_sec = 60.0 / bpm if bpm > 0 else 0.5
    last_tap = taps[-1] if taps else 0.0

    errors: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []

    def err(code: str, msg: str, t: float | None = None) -> None:
        errors.append({"code": code, "t": t, "msg": msg})

    def warn(code: str, msg: str, t: float | None = None) -> None:
        warnings.append({"code": code, "t": t, "msg": msg})

    # 1. Sort order
    for i in range(1, len(events)):
        t_prev = float(events[i - 1].get("t", 0.0))
        t_cur = float(events[i].get("t", 0.0))
        if t_cur < t_prev - 1e-6:
            err("UNSORTED", f"events[{i}] t={t_cur} < events[{i-1}] t={t_prev}", t_cur)

    # 2. Limits & dense-section zoom
    for i, ev in enumerate(events):
        t = float(ev.get("t", 0.0))
        shake = ev.get("shake")
        chroma = ev.get("chroma")
        flash = ev.get("flash")
        zoom = ev.get("zoom")

        if isinstance(shake, float):
            if shake > 1.5:
                err("SHAKE_HARD", f"events[{i}] shake={shake} exceeds hard limit 1.5", t)
            elif shake > 0.48:
                warn("SHAKE_HIGH", f"events[{i}] shake={shake} > recommended 0.48", t)
        if isinstance(chroma, float):
            if chroma > 1.5:
                err("CHROMA_HARD", f"events[{i}] chroma={chroma} exceeds hard limit 1.5", t)
            elif chroma > 0.65:
                warn("CHROMA_HIGH", f"events[{i}] chroma={chroma} > recommended 0.65", t)
        if isinstance(flash, float):
            if flash > 1.0:
                err("FLASH_HARD", f"events[{i}] flash={flash} exceeds hard limit 1.0", t)
            elif flash > 0.42:
                warn("FLASH_HIGH", f"events[{i}] flash={flash} > recommended 0.42", t)
        if isinstance(zoom, float):
            if zoom < 0.55 or zoom > 1.8:
                err("ZOOM_HARD", f"events[{i}] zoom={zoom} outside hard bounds [0.55, 1.8]", t)
            elif zoom > 1.25:
                warn("ZOOM_HIGH", f"events[{i}] zoom={zoom} > recommended 1.25", t)
            elif zoom > 1.18 and _local_median_gap(taps, t) < 0.35:
                warn(
                    "ZOOM_DENSE",
                    f"events[{i}] zoom={zoom} > 1.18 in dense section (gap={_local_median_gap(taps, t):.3f}s)",
                    t,
                )

    # 3. Same-property overlapping intervals
    prop_active: dict[str, tuple[int, float, float]] = {}
    for i, ev in enumerate(events):
        t = float(ev.get("t", 0.0))
        dur = float(ev.get("duration", 0.0))
        for prop in ("zoom", "rotate", "panX", "panY", "theme"):
            if prop not in ev:
                continue
            if prop in prop_active:
                pi, pt, pend = prop_active[prop]
                if pend > pt + 1e-6 and t < pend - 0.005:
                    err(
                        "OVERLAP",
                        f"events[{i}] t={t} overlaps events[{pi}] [{pt}, {pend:.3f}] on `{prop}`",
                        t,
                    )
            if dur > 0:
                prop_active[prop] = (i, t, t + dur)
            else:
                prop_active.pop(prop, None)

    # 4. Rotate unwind check
    prev_rot: float | None = None
    for i, ev in enumerate(events):
        if "rotate" in ev:
            rot = float(ev["rotate"])
            t = float(ev.get("t", 0.0))
            if prev_rot is not None and abs(prev_rot) >= 300.0 and prev_rot - rot >= 270.0:
                err(
                    "ROTATE_UNWIND",
                    f"events[{i}] rotate={rot} unwinds from {prev_rot} (use {prev_rot:.0f} + offset)",
                    t,
                )
            prev_rot = rot

    # 5. Off-beat accent / hard-cut events (exempt events[0] at t=0)
    for i, ev in enumerate(events):
        t = float(ev.get("t", 0.0))
        if i == 0 and t <= 0.001:
            continue
        is_accent = (
            any(k in ev for k in ("shake", "chroma", "flash"))
            or (float(ev.get("duration", 0.0)) == 0.0 and "theme" in ev)
        )
        if is_accent and taps:
            nearest, diff_ms = _nearest_tap(taps, t)
            if abs(diff_ms) > 35.0:
                warn(
                    "OFFBEAT_ACCENT",
                    f"events[{i}] t={t} is {diff_ms:+.1f}ms from nearest tap {nearest}",
                    t,
                )

    # 6. Rapid theme switches (< 8 musical beats, exempt t=0 init)
    last_theme_t: float | None = None
    last_theme_name: str | None = None
    for i, ev in enumerate(events):
        if "theme" not in ev:
            continue
        t = float(ev.get("t", 0.0))
        name = str(ev["theme"])
        if i == 0 and t <= 0.001:
            last_theme_t = None
            last_theme_name = name
            continue
        if last_theme_t is not None and name != last_theme_name:
            beats_gap = (t - last_theme_t) / beat_sec
            if beats_gap < 8.0 - 1e-3:
                warn(
                    "RAPID_THEME",
                    f"events[{i}] {last_theme_name}@{last_theme_t} -> {name}@{t} is only {beats_gap:.1f} beats (< 8)",
                    t,
                )
        last_theme_t = t
        last_theme_name = name

    # 7. Unrecovered high-zoom / tilted holds (> 4.0s), respecting validated exemptions
    for i, ev in enumerate(events):
        t = float(ev.get("t", 0.0))
        if i == 0 and t <= 0.001:
            continue
        dur = float(ev.get("duration", 0.0))
        zoom = ev.get("zoom")
        rot = ev.get("rotate")

        # Next event that updates zoom/rotate
        next_t = last_tap
        has_recovery = False
        for nxt in events[i + 1 :]:
            if "zoom" in nxt or "rotate" in nxt:
                next_t = float(nxt.get("t", last_tap))
                has_recovery = True
                break
        hold_sec = next_t - (t + dur)
        if hold_sec <= 4.0:
            continue

        # Exemption: outro pull-out
        if t >= last_tap - 15.0 and isinstance(zoom, float) and 0.75 <= zoom <= 0.95:
            continue
        # Exemption: bridge breather (zoomed out 0.78-0.85 + neutral tilt + recovered later)
        if (
            isinstance(zoom, float)
            and 0.78 <= zoom <= 0.85
            and (rot is None or abs(_rot_mod_deg(float(rot))) <= 8.0)
            and has_recovery
        ):
            continue

        if isinstance(zoom, float) and zoom > 1.18:
            warn(
                "HOLD_ZOOM_IN",
                f"events[{i}] zoom={zoom} held for {hold_sec:.1f}s without pull-back",
                t,
            )
        if isinstance(rot, float) and abs(_rot_mod_deg(rot)) > 10.0:
            warn(
                "HOLD_TILT",
                f"events[{i}] rotate={rot} (tilt {_rot_mod_deg(rot):+.1f} deg) held for {hold_sec:.1f}s",
                t,
            )

    # 8. hitSounds overlap & lead-time checks
    for i, sec in enumerate(hit_sounds):
        frm = sec.get("from")
        if i > 0 and isinstance(frm, float):
            prev_to = hit_sounds[i - 1].get("to")
            if isinstance(prev_to, float) and prev_to > frm + 1e-6:
                warn(
                    "HITSOUND_OVERLAP",
                    f"hitSounds[{i-1}].to={prev_to} > hitSounds[{i}].from={frm} (overlap {(prev_to - frm)*1000:.0f}ms)",
                    frm,
                )
        if isinstance(frm, float) and frm > 0.0 and taps:
            after = [x for x in taps if x >= frm - 0.005]
            if after:
                lead_ms = (after[0] - frm) * 1000.0
                if 0.0 <= lead_ms < 35.0:
                    warn(
                        "HITSOUND_LEAD",
                        f"hitSounds[{i}] from={frm} leads first tap {after[0]} by only {lead_ms:.0f}ms (< 40ms)",
                        frm,
                    )

    verdict = "ERROR" if errors else ("WARN" if warnings else "OK")
    return {
        "file": os.path.basename(path),
        "path": path,
        "title": data["title"],
        "bpm": bpm,
        "events": len(events),
        "hitSounds": len(hit_sounds),
        "verdict": verdict,
        "errors": errors,
        "warnings": warnings,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Lint music-birds beatmap choreography.")
    parser.add_argument("files", nargs="*", help="Beatmap .ts files to lint")
    parser.add_argument("--all", action="store_true", help="Lint all src/game/beatmaps/*.ts")
    parser.add_argument("--brief", action="store_true", help="One-line summary per file")
    parser.add_argument("--json", action="store_true", help="Output JSON report")
    parser.add_argument("--strict", action="store_true", help="Exit 1 on warnings too")
    args = parser.parse_args()

    targets = list(args.files)
    if args.all:
        targets = sorted(glob.glob("src/game/beatmaps/*.ts"))
    if not targets:
        parser.error("Provide beatmap paths or --all")

    results = [lint_file(p) for p in targets]
    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
    elif args.brief:
        for r in results:
            print(
                f"{r['verdict']:5s}  {r['file']:26s}  events={r['events']:2d}  "
                f"err={len(r['errors'])}  warn={len(r['warnings'])}"
            )
    else:
        for r in results:
            print(f"=== {r['file']} ({r['title']}) -> {r['verdict']} ===")
            for e in r["errors"]:
                print(f"  [ERR]  {e['code']:16s} {e['msg']}")
            for w in r["warnings"]:
                print(f"  [WARN] {w['code']:16s} {w['msg']}")
            if not r["errors"] and not r["warnings"]:
                print("  Clean.")

    has_err = any(r["errors"] for r in results)
    has_warn = any(r["warnings"] for r in results)
    sys.exit(1 if (has_err or (args.strict and has_warn)) else 0)


if __name__ == "__main__":
    main()
