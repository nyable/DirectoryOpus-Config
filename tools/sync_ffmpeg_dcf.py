#!/usr/bin/env python3
"""Sync the embedded FFmpeg script in resource/buttons/FFmpeg.dcf.

The .dcf is an XML button package with one <instruction> per script line.
Keeping the script in both script/FFmpegInvoke.js and the .dcf by hand is
error-prone, so this tool is the single writer for the embedded copy.

Usage:
    python tools/sync_ffmpeg_dcf.py
    python tools/sync_ffmpeg_dcf.py --check
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
SCRIPT_PATH = REPO_ROOT / "script" / "FFMpegInvoke.js"
DCF_PATH = REPO_ROOT / "resource" / "buttons" / "FFmpeg.dcf"
BUTTON_LABEL = "快速压制"
REFERENCE_OLD = '///<reference path="../types/_DOpusDefinitions.d.ts" />'
REFERENCE_NEW = '///<reference path="./_DOpusDefinitions.d.ts" />'


def xml_escape(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )


def script_lines() -> list[str]:
    text = SCRIPT_PATH.read_text(encoding="utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace(REFERENCE_OLD, REFERENCE_NEW)
    return text.split("\n")


def embedded_block() -> str:
    lines = ["\t\t\t<instruction>@script JScript</instruction>"]
    for line in script_lines():
        if line:
            lines.append(f"\t\t\t<instruction>{xml_escape(line)}</instruction>")
        else:
            lines.append("\t\t\t<instruction />")
    return "\n".join(lines)


def replace_block(dcf: str, block: str) -> str:
    label_index = dcf.find(f"<label>{BUTTON_LABEL}</label>")
    if label_index < 0:
        raise ValueError(f"button label not found: {BUTTON_LABEL}")
    function_start = dcf.find('<function type="script">', label_index)
    if function_start < 0:
        raise ValueError("script function not found after button label")
    content_start = function_start + len('<function type="script">')
    function_end = dcf.find("</function>", content_start)
    if function_end < 0:
        raise ValueError("closing </function> not found")
    return dcf[:content_start] + "\n" + block + "\n\t\t" + dcf[function_end:]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="only check whether the .dcf is current")
    args = parser.parse_args()

    original = DCF_PATH.read_text(encoding="utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
    updated = replace_block(original, embedded_block())

    if args.check:
        if original != updated:
            print("FFmpeg.dcf is out of date; run python tools/sync_ffmpeg_dcf.py", file=sys.stderr)
            return 1
        print("FFmpeg.dcf is up to date")
        return 0

    DCF_PATH.write_text(updated, encoding="utf-8-sig", newline="\r\n")
    print(f"Updated {DCF_PATH.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
