#!/usr/bin/env python3
"""
Headless CLI tool to import word/syllable-level lyrics into a Music Birds beatmap as `beatTexts`.
Zero GUI / zero Desktop Environment / pure Python standard library.

Sources supported:
  1. `amll`  - AMLL TTML DB (`amll-dev/amll-ttml-db`, community-verified TTML)
  2. `kugou` - Kugou KRC word-by-word karaoke lyrics (high coverage for CJK/Vocaloid/Pop)
  3. `auto`  - Tries AMLL TTML DB first, automatically falls back to Kugou KRC
  4. Local files (`.ttml`, `.krc`, or Enhanced `.lrc` with `<mm:ss.xx>`) or direct `--url`

Examples:
  # Auto-fetch best word-level lyrics (AMLL -> Kugou KRC) and inject into beatmap
  python3 scripts/import-ttml-lyrics.py --search "ねむれないよる" --artist "可不" src/game/beatmaps/nemurenai-yoru.ts

  # List matching candidates from Kugou or AMLL without editing files
  python3 scripts/import-ttml-lyrics.py --search "Henceforth" --source kugou --list

  # Import from a local .ttml / .krc / Enhanced .lrc file with custom offset
  python3 scripts/import-ttml-lyrics.py --file ./song.ttml src/game/beatmaps/my-song.ts --offset -0.15
"""

from __future__ import annotations

import argparse
import base64
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zlib
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional, Tuple

AMLL_INDEX_URL = (
    "https://raw.githubusercontent.com/amll-dev/amll-ttml-db/main/metadata/raw-lyrics-index.jsonl"
)
AMLL_RAW_BASE_URL = (
    "https://raw.githubusercontent.com/amll-dev/amll-ttml-db/main/raw-lyrics/"
)
KRC_XOR_KEY = bytes([64, 71, 97, 119, 94, 50, 116, 71, 81, 54, 49, 45, 206, 210, 110, 105])

CREDIT_LINE_RE = re.compile(
    r"^\s*(?:"
    r"作词|作曲|编曲|词|曲|编|演唱|原唱|翻唱|和声|混音|母带|录音|监制|制作人|统筹|出品|发行|策划|调校|调教|曲绘|视频|pv|"
    r"lyrics?(?:\s+by)?|composed?(?:\s+by)?|written(?:\s+by)?|arranged?(?:\s+by)?|vocals?|produced?(?:\s+by)?|"
    r"mixed?(?:\s+by)?|mix|mastered?(?:\s+by)?|mastering|music|op|sp|"
    r"illustration|illust|guitar|bass|drums?|piano|strings|movie|video|artwork|tuning|engineering|"
    r"作詞|作曲|編曲|歌|唄|絵|動画"
    r")\s*[:：/\-]",
    re.IGNORECASE,
)

INSTRUMENTAL_RE = re.compile(r"纯音乐|请欣赏|instrumental", re.IGNORECASE)

BAD_VERSION_RE = re.compile(
    r"\b(?:sped\s*up|nightcore|slowed|reverb|inst\.?|instrumental|karaoke|off\s*vocal|remix|live|cover)\b|伴奏|纯音乐|降调|升调|加快",
    re.IGNORECASE,
)


@dataclass
class Syllable:
    begin: float
    end: float
    text: str
    space_after: bool = False


def local_name(tag: str) -> str:
    return tag.split("}", 1)[1] if "}" in tag else tag


def get_attr_local(elem: ET.Element, name: str) -> Optional[str]:
    for k, v in elem.attrib.items():
        if local_name(k) == name:
            return v
    return None


def parse_ttml_time(raw: Optional[str]) -> Optional[float]:
    if not raw:
        return None
    s = raw.strip()
    if not s:
        return None
    if s.endswith("ms"):
        try:
            return float(s[:-2]) / 1000.0
        except ValueError:
            return None
    if s.endswith("s"):
        try:
            return float(s[:-1])
        except ValueError:
            return None
    parts = s.split(":")
    try:
        if len(parts) == 3:
            return int(parts[0]) * 3600.0 + int(parts[1]) * 60.0 + float(parts[2])
        if len(parts) == 2:
            return int(parts[0]) * 60.0 + float(parts[1])
        return float(parts[0])
    except ValueError:
        return None


def is_credit_line(line_text: str, line_begin_s: float) -> bool:
    t = line_text.strip()
    if not t:
        return True
    if CREDIT_LINE_RE.match(t) or INSTRUMENTAL_RE.search(t):
        return True
    # Title/artist banner at the very start of KRC files (e.g. "空耳 - ナナツカゼ", "IA-シャナ")
    if line_begin_s < 5.0 and ("-" in t or "—" in t) and len(t) <= 80:
        return True
    return False


def parse_ttml(xml_text: str, include_bg: bool = False) -> List[Syllable]:
    root = ET.fromstring(xml_text)
    syllables: List[Syllable] = []

    def walk_p(p_elem: ET.Element) -> None:
        child_spans = [c for c in p_elem if local_name(c.tag) == "span"]
        if not child_spans:
            b = parse_ttml_time(get_attr_local(p_elem, "begin"))
            e = parse_ttml_time(get_attr_local(p_elem, "end"))
            txt = "".join(p_elem.itertext()).strip()
            if b is not None and txt and not is_credit_line(txt, b):
                syllables.append(Syllable(b, e if e is not None else b, txt, True))
            return

        line_items: List[Syllable] = []
        for sp in child_spans:
            role = (get_attr_local(sp, "role") or "").strip().lower()
            if role in ("x-translation", "x-roman"):
                continue
            if role == "x-bg":
                if include_bg:
                    walk_p(sp)
                continue

            b = parse_ttml_time(get_attr_local(sp, "begin"))
            e = parse_ttml_time(get_attr_local(sp, "end"))
            txt = "".join(sp.itertext())
            if b is None or not txt.strip():
                continue
            has_space = bool(sp.tail and (" " in sp.tail or "\t" in sp.tail)) or txt.endswith(" ")
            line_items.append(
                Syllable(
                    begin=b,
                    end=e if e is not None else b,
                    text=txt.strip(),
                    space_after=has_space,
                )
            )
        if line_items and not is_credit_line(join_syllables(line_items), line_items[0].begin):
            syllables.extend(line_items)

    for elem in root.iter():
        if local_name(elem.tag) == "p":
            walk_p(elem)

    syllables.sort(key=lambda s: s.begin)
    return syllables


def decode_krc_bytes(data: bytes) -> str:
    if data[:4] != b"krc1":
        return data.decode("utf-8", errors="ignore")
    body = bytes(b ^ KRC_XOR_KEY[i % 16] for i, b in enumerate(data[4:]))
    return zlib.decompress(body).decode("utf-8", errors="ignore")


def parse_krc(krc_text: str) -> List[Syllable]:
    syllables: List[Syllable] = []
    line_re = re.compile(r"^\[(\d+),(\d+)\](.*)$")
    word_re = re.compile(r"<(\d+),(\d+),\d+>([^<]*)")

    for raw_line in krc_text.splitlines():
        m = line_re.match(raw_line.strip())
        if not m:
            continue
        line_start_ms = int(m.group(1))
        rest = m.group(3)
        line_items: List[Syllable] = []
        for wm in word_re.finditer(rest):
            off_ms = int(wm.group(1))
            dur_ms = int(wm.group(2))
            raw_tok = wm.group(3)
            if not raw_tok.strip():
                if line_items and (" " in raw_tok or "\t" in raw_tok):
                    line_items[-1].space_after = True
                continue
            b = (line_start_ms + off_ms) / 1000.0
            e = (line_start_ms + off_ms + dur_ms) / 1000.0
            line_items.append(
                Syllable(
                    begin=b,
                    end=e,
                    text=raw_tok.strip(),
                    space_after=raw_tok.endswith(" ") or raw_tok.endswith("\t"),
                )
            )
        if line_items and not is_credit_line(join_syllables(line_items), line_start_ms / 1000.0):
            syllables.extend(line_items)

    syllables.sort(key=lambda s: s.begin)
    return syllables


def parse_enhanced_lrc(lrc_text: str) -> List[Syllable]:
    syllables: List[Syllable] = []
    tag_re = re.compile(r"<(\d{1,2}):(\d{2}(?:\.\d{1,3})?)>([^<]*)")
    line_ts_re = re.compile(r"^\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\](.*)$")

    for raw_line in lrc_text.splitlines():
        lm = line_ts_re.match(raw_line.strip())
        if not lm:
            continue
        line_begin = int(lm.group(1)) * 60.0 + float(lm.group(2))
        body = lm.group(3)
        word_matches = list(tag_re.finditer(body))
        if not word_matches:
            continue
        line_items: List[Syllable] = []
        for wm in word_matches:
            t = int(wm.group(1)) * 60.0 + float(wm.group(2))
            raw_tok = wm.group(3)
            if not raw_tok.strip():
                if line_items and " " in raw_tok:
                    line_items[-1].space_after = True
                continue
            line_items.append(
                Syllable(
                    begin=t,
                    end=t,
                    text=raw_tok.strip(),
                    space_after=raw_tok.endswith(" "),
                )
            )
        if line_items and not is_credit_line(join_syllables(line_items), line_begin):
            syllables.extend(line_items)

    syllables.sort(key=lambda s: s.begin)
    return syllables


def fetch_text(url: str, timeout: int = 25) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8")


def search_amll_db(
    query: str,
    artist_filter: Optional[str] = None,
) -> List[Tuple[str, str, str]]:
    raw = fetch_text(AMLL_INDEX_URL)
    q_low = query.strip().lower()
    a_low = artist_filter.strip().lower() if artist_filter else ""
    matches: List[Tuple[str, str, str]] = []

    for line in raw.splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        meta = {k: v for k, v in row.get("metadata", [])}
        names = meta.get("musicName", [])
        artists = meta.get("artists", [])
        name_joined = " / ".join(names)
        artist_joined = " / ".join(artists)
        if q_low in name_joined.lower():
            if a_low and a_low not in artist_joined.lower():
                continue
            matches.append((name_joined, artist_joined, row["rawLyricFile"]))

    return matches


def search_kugou_songs(
    query: str,
    artist_filter: Optional[str] = None,
    target_duration_s: Optional[float] = None,
) -> List[dict]:
    kw = f"{query} {artist_filter}".strip() if artist_filter else query.strip()
    surl = "http://mobilecdn.kugou.com/api/v3/search/song?" + urllib.parse.urlencode(
        {"keyword": kw, "page": 1, "pagesize": 10}
    )
    sd = json.loads(fetch_text(surl, timeout=12))
    songs = sd.get("data", {}).get("info", []) or []

    def score_song(item: dict) -> Tuple[int, float]:
        fname = item.get("filename", "") or ""
        bad = 1 if BAD_VERSION_RE.search(fname) else 0
        dur = float(item.get("duration", 0) or 0)
        dur_diff = abs(dur - target_duration_s) if (target_duration_s and dur > 0) else 0.0
        return (bad, dur_diff)

    songs.sort(key=score_song)
    return songs


def fetch_kugou_krc(song: dict) -> Optional[str]:
    h = song.get("hash", "")
    dur_ms = int(song.get("duration", 0) or 0) * 1000
    kw = song.get("filename", "") or song.get("songname", "")
    curl = "http://krcs.kugou.com/search?" + urllib.parse.urlencode(
        {"ver": 1, "man": "yes", "client": "mobi", "hash": h, "duration": dur_ms, "keyword": kw}
    )
    cd = json.loads(fetch_text(curl, timeout=12))
    cands = cd.get("candidates", []) or []
    if not cands:
        return None
    best = cands[0]
    durl = "http://lyrics.kugou.com/download?" + urllib.parse.urlencode(
        {
            "ver": 1,
            "client": "pc",
            "id": best["id"],
            "accesskey": best["accesskey"],
            "fmt": "krc",
            "charset": "utf8",
        }
    )
    dd = json.loads(fetch_text(durl, timeout=12))
    content_b64 = dd.get("content", "")
    if not content_b64:
        return None
    return decode_krc_bytes(base64.b64decode(content_b64))


def is_ascii_word_char(ch: str) -> bool:
    return ch.isascii() and (ch.isalnum() or ch in ("'", "-"))


def join_syllables(items: List[Syllable]) -> str:
    out = ""
    for idx, syl in enumerate(items):
        piece = syl.text
        if not piece:
            continue
        if out:
            prev = items[idx - 1]
            need_space = prev.space_after and (
                is_ascii_word_char(out[-1]) and is_ascii_word_char(piece[0])
            )
            if need_space:
                out += " "
        out += piece
    return out.strip()


def align_syllables_to_beats(
    syllables: List[Syllable],
    taps: List[float],
    beatmap_offset: float = 0.0,
    lyric_offset: float = 0.0,
    lead_sec: float = 0.08,
    max_after_last: float = 0.6,
    max_chars: int = 16,
) -> List[Tuple[int, str]]:
    if not taps or not syllables:
        return []

    n = len(taps)
    beat_times = [beatmap_offset + t for t in taps]
    buckets: List[List[Syllable]] = [[] for _ in range(n)]

    bi = 0
    for syl in syllables:
        t = syl.begin + lyric_offset
        if t < beat_times[0] - max(0.35, lead_sec):
            continue
        if t > beat_times[-1] + max_after_last:
            continue

        while bi + 1 < n and t >= beat_times[bi + 1] - lead_sec:
            bi += 1

        gap = (beat_times[bi + 1] - beat_times[bi]) if bi + 1 < n else max_after_last
        if t - beat_times[bi] > min(1.8, gap + 0.15):
            continue

        buckets[bi].append(syl)

    results: List[Tuple[int, str]] = []
    for idx, group in enumerate(buckets):
        if not group:
            continue
        text = join_syllables(group)
        if not text or not re.search(r"[\w\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]", text):
            continue
        if len(text) > max_chars:
            text = text[:max_chars].rstrip()
        results.append((idx, text))

    return results


def load_beatmap_taps(path: Path) -> Tuple[List[float], float]:
    raw = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".json":
        obj = json.loads(raw)
        taps = [float(x) for x in obj.get("taps", [])]
        offset = float(obj.get("offset", 0.0) or 0.0)
        return taps, offset

    m_taps = re.search(r"\btaps\s*:\s*\[([\s\S]*?)\]", raw)
    if not m_taps:
        raise ValueError(f"Could not find `taps: [...]` in {path}")
    taps = [float(num) for num in re.findall(r"-?\d+(?:\.\d+)?", m_taps.group(1))]
    m_off = re.search(r"\boffset\s*:\s*(-?\d+(?:\.\d+)?)", raw)
    offset = float(m_off.group(1)) if m_off else 0.0
    return taps, offset


def format_ts_beat_texts(entries: List[Tuple[int, str]]) -> str:
    lines = ["  beatTexts: ["]
    for beat_idx, text in entries:
        escaped = json.dumps(text, ensure_ascii=False)
        lines.append(f"    {{ beat: {beat_idx}, text: {escaped} }},")
    lines.append("  ],")
    return "\n".join(lines)


def write_beat_texts(path: Path, entries: List[Tuple[int, str]]) -> None:
    raw = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".json":
        obj = json.loads(raw)
        obj["beatTexts"] = [{"beat": b, "text": t} for b, t in entries]
        path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return

    block = format_ts_beat_texts(entries)
    existing_re = re.compile(r"\n?  beatTexts\s*:\s*\[[\s\S]*?\n  \],?")
    if existing_re.search(raw):
        updated = existing_re.sub("\n" + block, raw, count=1)
    else:
        pos = raw.rfind("};")
        if pos == -1:
            raise ValueError(f"Could not find closing `}};` in {path}")
        prefix = raw[:pos].rstrip()
        if not prefix.endswith(","):
            prefix += ","
        updated = prefix + "\n" + block + "\n" + raw[pos:]
    path.write_text(updated, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Headless CLI importer for word-level lyrics (AMLL TTML / Kugou KRC / Enhanced LRC) into Music Birds `beatTexts`."
    )
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument("--search", help="Search song title online (AMLL TTML DB / Kugou KRC)")
    src.add_argument("--file", "--ttml", dest="file", type=Path, help="Local .ttml / .krc / .lrc file")
    src.add_argument("--url", help="Direct URL to a .ttml file")

    parser.add_argument("beatmap", nargs="?", type=Path, help="Target beatmap (.ts or .json)")
    parser.add_argument(
        "--source",
        choices=("auto", "amll", "kugou"),
        default="auto",
        help="Online lyric source for --search (default: auto = AMLL -> Kugou KRC)",
    )
    parser.add_argument("--artist", help="Optional artist filter when using --search")
    parser.add_argument("--list", action="store_true", help="List matching online entries only")
    parser.add_argument("--offset", type=float, default=0.0, help="Lyric time shift in seconds")
    parser.add_argument(
        "--lead",
        type=float,
        default=0.08,
        help="Anticipation lead before each beat in seconds (default: 0.08)",
    )
    parser.add_argument(
        "--include-bg",
        action="store_true",
        help="Include background vocal spans (TTML ttm:role='x-bg')",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview aligned beatTexts without writing to the beatmap file",
    )
    args = parser.parse_args()

    taps: List[float] = []
    bm_offset = 0.0
    target_dur: Optional[float] = None
    if args.beatmap:
        taps, bm_offset = load_beatmap_taps(args.beatmap)
        if taps:
            target_dur = taps[-1] + 5.0

    syllables: List[Syllable] = []

    if args.search:
        amll_matches: List[Tuple[str, str, str]] = []
        if args.source in ("auto", "amll"):
            amll_matches = search_amll_db(args.search, args.artist)

        if args.list:
            if args.source in ("auto", "amll"):
                print(f"[AMLL TTML DB] {len(amll_matches)} matches:")
                for name, artist, fname in amll_matches:
                    print(f"  {name}  |  {artist}  |  {fname}")
            if args.source in ("auto", "kugou"):
                kg_songs = search_kugou_songs(args.search, args.artist, target_dur)
                print(f"[Kugou KRC] {len(kg_songs)} matches:")
                for item in kg_songs[:8]:
                    print(
                        f"  {item.get('filename', '')}  |  {item.get('duration', 0)}s  |  hash={item.get('hash', '')}"
                    )
            return 0

        if amll_matches and args.source in ("auto", "amll"):
            name, artist, fname = amll_matches[-1]
            print(f"[AMLL] Selected latest ({len(amll_matches)} total): {name} - {artist} ({fname})")
            syllables = parse_ttml(fetch_text(AMLL_RAW_BASE_URL + fname), include_bg=args.include_bg)
        elif args.source in ("auto", "kugou"):
            kg_songs = search_kugou_songs(args.search, args.artist, target_dur)
            for song in kg_songs:
                krc = fetch_kugou_krc(song)
                if krc:
                    parsed = parse_krc(krc)
                    if parsed:
                        print(
                            f"[Kugou KRC] Selected: {song.get('filename', '')} ({song.get('duration', 0)}s)"
                        )
                        syllables = parsed
                        break
            if not syllables:
                print(f"No word-level lyrics found for {args.search!r}", file=sys.stderr)
                return 1
        else:
            print(f"No AMLL TTML matches found for {args.search!r}", file=sys.stderr)
            return 1
    elif args.url:
        syllables = parse_ttml(fetch_text(args.url), include_bg=args.include_bg)
    else:
        raw_bytes = args.file.read_bytes()
        ext = args.file.suffix.lower()
        if ext == ".krc" or raw_bytes[:4] == b"krc1":
            syllables = parse_krc(decode_krc_bytes(raw_bytes))
        elif ext == ".lrc":
            syllables = parse_enhanced_lrc(raw_bytes.decode("utf-8", errors="ignore"))
        else:
            syllables = parse_ttml(raw_bytes.decode("utf-8"), include_bg=args.include_bg)

    if not args.beatmap:
        parser.error("beatmap path is required unless --list is specified")

    entries = align_syllables_to_beats(
        syllables,
        taps,
        beatmap_offset=bm_offset,
        lyric_offset=args.offset,
        lead_sec=args.lead,
    )

    print(f"Parsed {len(syllables)} syllables -> aligned {len(entries)} / {len(taps)} beats")
    for beat_idx, txt in entries[:12]:
        print(f"  beat {beat_idx:3d} ({taps[beat_idx]:7.3f}s): {txt}")
    if len(entries) > 12:
        print(f"  ... ({len(entries) - 12} more)")

    if not args.dry_run:
        write_beat_texts(args.beatmap, entries)
        print(f"Updated {args.beatmap}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
