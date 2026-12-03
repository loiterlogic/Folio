#!/usr/bin/env python3
"""Rebuilds public/fonts/NotoSerifSC-subset.woff2 from Noto Serif CJK SC.

The app's display voice is a serif (Fraunces for Latin). Fraunces has no Han
glyphs, so Chinese headings used to fall back to the sans system face and lose
the editorial contrast the layout depends on. Shipping the whole Noto Serif CJK
SC is ~9MB; subsetting to the characters the UI actually contains is ~350KB.

Run after adding new Chinese copy:

    python3 scripts/subset-cjk-serif.py

Requires fonttools + brotli and a Noto Serif CJK SC file on disk. The script
scans src/, index.html and the web manifest, so anything you can see in the app
is guaranteed to be in the subset.
"""

from __future__ import annotations

import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTCollection, TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "fonts" / "NotoSerifSC-subset.woff2"

# Common locations for the source font, in preference order.
CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSerifCJKsc-Regular.otf",
    "/System/Library/Fonts/Supplemental/Songti.ttc",
]

# .json is deliberately excluded: dictionaryData.json alone contains thousands of
# Han characters that are rendered in the platform sans face, not the display
# serif, and would quadruple the subset for no benefit.
SCAN_SUFFIXES = {".tsx", ".ts", ".css", ".html", ".webmanifest"}

# Punctuation, digits and Latin that must survive even if a given screen does not
# happen to use them today: user-typed word lists, AI output and error copy all
# pass through the display face.
ALWAYS = (
    "　、。〃々〈〉《》「」『』【】〔〕〖〗〘〙〚〛〜〝〞〟〰〾〿"
    "‐‑‒–—―‖‗‘’‚‛“”„‟†‡•‣․‥…‧﹏！＂＃＄％＆＇（）＊＋，－．／"
    "０１２３４５６７８９：；＜＝＞？＠［＼］＾＿｀｛｜｝～"
    "0123456789"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    " .,:;!?-–—()[]{}%#@&*+=/\\'\"<>·•…"
)


def collect_text() -> str:
    chars: set[str] = set()
    for path in ROOT.rglob("*"):
        if not path.is_file() or path.suffix not in SCAN_SUFFIXES:
            continue
        rel = path.relative_to(ROOT)
        if rel.parts[0] in {"node_modules", "dist", "android", "release", ".git", "tools"}:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        chars.update(text)
    return "".join(sorted(chars)) + ALWAYS


def load_sc() -> TTFont:
    for candidate in CANDIDATES:
        path = pathlib.Path(candidate)
        if not path.exists():
            continue
        if path.suffix == ".ttc":
            collection = TTCollection(str(path))
            for font in collection.fonts:
                name = font["name"].getDebugName(1) or ""
                if "SC" in name:
                    return font
            return collection.fonts[0]
        return TTFont(str(path))
    sys.exit(
        "No CJK serif source font found. Install fonts-noto-cjk "
        "(apt install fonts-noto-cjk) or edit CANDIDATES."
    )


def main() -> None:
    text = collect_text()
    han = sum(1 for ch in text if "\u4e00" <= ch <= "\u9fff")
    font = load_sc()
    family = font["name"].getDebugName(1)

    options = subset.Options()
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.notdef_outline = True
    options.recalc_bounds = True
    options.drop_tables += ["DSIG"]

    subsetter = subset.Subsetter(options=options)
    subsetter.populate(text=text)
    subsetter.subset(font)

    font.flavor = "woff2"
    OUT.parent.mkdir(parents=True, exist_ok=True)
    font.save(OUT)
    print(f"{family}: {han} Han chars -> {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
