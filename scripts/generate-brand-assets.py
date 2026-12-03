#!/usr/bin/env python3
"""Regenerate every bitmap brand asset from the single SVG master.

`public/folio-icon.svg` is the one source of truth for the logo. Everything
below is derived from it, so changing the mark only means editing that file and
re-running:

    python3 scripts/generate-brand-assets.py

Requires `rsvg-convert` (librsvg2-bin) on PATH. Outputs:

  android/app/src/main/res/mipmap-*/ic_launcher.png            legacy icon
  android/app/src/main/res/mipmap-*/ic_launcher_round.png      legacy round icon
  android/app/src/main/res/mipmap-*/ic_launcher_foreground.png adaptive foreground
  android/app/src/main/res/drawable*/splash.png                pre-Android-12 splash
  public/apple-touch-icon.png                                  iOS home screen
  public/icon-192.png, icon-512.png, icon-maskable-512.png     PWA manifest
  public/og-cover.png                                          social share card
"""

from __future__ import annotations

import re
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ICON_SVG = ROOT / "public" / "folio-icon.svg"
ANDROID_RES = ROOT / "android" / "app" / "src" / "main" / "res"
PUBLIC = ROOT / "public"

PAPER = "#F5F5F2"  # matches the app shell + status bar colour
PLATE = "#17322A"  # matches the logo plate gradient midpoint
INK = "#0E3A2C"

DENSITIES = {  # folder -> legacy icon size (48dp), adaptive canvas is 108dp
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}

SPLASH_SIZES = {  # mirrors the dimensions Capacitor generated originally
    "drawable/splash.png": (480, 320),
    "drawable-land-mdpi/splash.png": (480, 320),
    "drawable-land-hdpi/splash.png": (800, 480),
    "drawable-land-xhdpi/splash.png": (1280, 720),
    "drawable-land-xxhdpi/splash.png": (1600, 960),
    "drawable-land-xxxhdpi/splash.png": (1920, 1280),
    "drawable-port-mdpi/splash.png": (320, 480),
    "drawable-port-hdpi/splash.png": (480, 800),
    "drawable-port-xhdpi/splash.png": (720, 1280),
    "drawable-port-xxhdpi/splash.png": (960, 1600),
    "drawable-port-xxxhdpi/splash.png": (1280, 1920),
}


def inner_svg(markup: str) -> str:
    """Strip the outer <svg> element, keeping <defs> and geometry."""
    body = re.sub(r"<\?xml[^>]*\?>", "", markup).strip()
    body = re.sub(r"^<svg[^>]*>", "", body)
    body = re.sub(r"</svg>\s*$", "", body)
    return body.strip()


def quantize_png(path: Path, colors: int = 256) -> None:
    """Palette-quantize flat artwork PNGs.

    The logo is a handful of gradients on a solid plate, so a 256-colour palette
    is visually lossless and cuts these files by 60-80%. Done in place so the
    APK ships the small version.
    """
    image = Image.open(path)
    if image.mode != "RGB":
        # Alpha + soft drop shadow: a 256-colour palette visibly bands the
        # gradient, and these files are small anyway. Leave them truecolour.
        image.save(path, "PNG", optimize=True)
        return
    reduced = image.quantize(colors=colors, method=Image.MEDIANCUT, dither=Image.FLOYDSTEINBERG)
    reduced.save(path, "PNG", optimize=True)


def render(svg: str, width: int, height: int, out: Path, reduce: bool = True) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False) as fh:
        fh.write(svg)
        tmp = Path(fh.name)
    try:
        subprocess.run(
            ["rsvg-convert", "-w", str(width), "-h", str(height), "-o", str(out), str(tmp)],
            check=True,
        )
        if reduce:
            quantize_png(out)
    finally:
        tmp.unlink(missing_ok=True)


def write_svg(svg: str, out: Path) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(svg, encoding="utf-8")


def full_icon_svg(content: str, width: int, height: int) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" '
        f'width="{width}" height="{height}">{content}</svg>'
    )


def round_icon_svg(content: str, width: int, height: int) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" '
        f'width="{width}" height="{height}">'
        f'<defs><clipPath id="roundClip"><circle cx="128" cy="128" r="128"/></clipPath></defs>'
        f'<g clip-path="url(#roundClip)">{content}</g></svg>'
    )


# Geometry of the cream page mark inside folio-icon.svg's 256-unit viewBox,
# measured from the rendered artwork (x 60.75-205.25, y 37.75-234.75).
MARK_CX, MARK_CY = 133.0, 136.25
MARK_HALF_DIAGONAL = 122.2
SAFE_RADIUS_DP = 33.0  # Android guarantees a 66dp circle inside the 108dp canvas


def adaptive_foreground_svg(content: str) -> str:
    """Cream page mark alone, on a transparent 108dp adaptive-icon canvas.

    The adaptive background supplies the deep green plate, so the foreground only
    carries the pages. The mark is scaled so its diagonal fits the launcher's
    visible circle and re-centred on its own bounding box, because the artwork is
    visually off-centre inside the square.
    """
    scale = SAFE_RADIUS_DP / MARK_HALF_DIAGONAL
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" '
        'width="108" height="108">'
        f'<g transform="translate(54 54) scale({scale:.6f}) '
        f'translate({-MARK_CX} {-MARK_CY})">'
        f'{strip_plate(content)}'
        "</g></svg>"
    )


def strip_plate(content: str) -> str:
    """Remove the green plate rects from the full icon, keeping defs and pages."""
    defs = re.search(r"<defs>.*?</defs>", content, re.S)
    pages = re.search(r'<g filter="url\(#va-drop\)">.*?</g>', content, re.S)
    if not defs or not pages:
        raise SystemExit("folio-icon.svg no longer matches the expected structure")
    return defs.group(0) + pages.group(0)


def splash_svg(width: int, height: int, logo_ratio: float = 0.30) -> str:
    logo = int(min(width, height) * logo_ratio)
    x = (width - logo) // 2
    y = (height - logo) // 2
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}">'
        f'<rect width="{width}" height="{height}" fill="{PAPER}"/>'
        f'<image x="{x}" y="{y}" width="{logo}" height="{logo}" href="data:image/png;base64,__LOGO__"/>'
        "</svg>"
    )


def splash_png(width: int, height: int, logo_png: Path, out: Path) -> None:
    """Compose paper background + logo at exact pixel size (no SVG <image> needed)."""
    import base64

    logo_size = int(min(width, height) * 0.30)
    canvas = Image.new("RGB", (width, height), PAPER)
    logo = Image.open(logo_png).convert("RGBA").resize((logo_size, logo_size), Image.LANCZOS)
    canvas.paste(logo, ((width - logo_size) // 2, (height - logo_size) // 2), logo)
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out, "PNG", optimize=True)
    quantize_png(out)


def maskable_svg(content: str) -> str:
    """Full-bleed plate with the mark inside the 80% maskable safe circle."""
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" '
        'width="512" height="512">'
        f'<rect width="256" height="256" fill="{PLATE}"/>'
        '<g transform="translate(128 128) scale(0.68) translate(-128 -128)">'
        f"{strip_plate(content)}"
        "</g></svg>"
    )


OG_SVG = f"""<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="ogBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FBFAF7"/>
      <stop offset="1" stop-color="#EFEDE6"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#ogBg)"/>
  <rect x="0" y="0" width="1200" height="6" fill="#124938"/>
  <g transform="translate(96 132) scale(0.62)">__LOGO__</g>
  <text x="96" y="392" font-family="Fraunces" font-size="96" font-weight="600"
        letter-spacing="-2" fill="#12352A">Folio</text>
  <text x="96" y="456" font-family="Noto Sans CJK SC" font-size="34" fill="#3C4A44">
    考研 List 刷词 · 四本词书 · 艾宾浩斯复习
  </text>
  <text x="96" y="512" font-family="Noto Sans CJK SC" font-size="24" fill="#6E7873">
    极简移动端刷词 · 分级熟记度 · Markdown 导出
  </text>
  <g opacity="0.10" transform="translate(760 150) scale(1.35)">__LOGO__</g>
</svg>"""


def main() -> None:
    content = inner_svg(ICON_SVG.read_text(encoding="utf-8"))
    tmp = Path(tempfile.mkdtemp(prefix="folio-brand-"))

    # --- Android launcher icons ------------------------------------------------
    for density, size in DENSITIES.items():
        folder = ANDROID_RES / f"mipmap-{density}"
        render(full_icon_svg(content, size, size), size, size, folder / "ic_launcher.png")
        render(round_icon_svg(content, size, size), size, size, folder / "ic_launcher_round.png")
        adaptive = round(size / 48 * 108)
        render(
            adaptive_foreground_svg(content),
            adaptive,
            adaptive,
            folder / "ic_launcher_foreground.png",
        )

    # --- Pre-Android-12 splash screens ----------------------------------------
    logo_master = tmp / "logo.png"
    render(full_icon_svg(content, 1024, 1024), 1024, 1024, logo_master)
    for rel, (w, h) in SPLASH_SIZES.items():
        splash_png(w, h, logo_master, ANDROID_RES / rel)

    # --- Web: iOS / PWA / social ----------------------------------------------
    render(full_icon_svg(content, 180, 180), 180, 180, PUBLIC / "apple-touch-icon.png")
    render(full_icon_svg(content, 192, 192), 192, 192, PUBLIC / "icon-192.png")
    render(full_icon_svg(content, 512, 512), 512, 512, PUBLIC / "icon-512.png")
    render(maskable_svg(content), 512, 512, PUBLIC / "icon-maskable-512.png")

    import base64

    logo_b64 = base64.b64encode(logo_master.read_bytes()).decode("ascii")
    logo_tag = (
        f'<image width="256" height="256" x="0" y="0" '
        f'href="data:image/png;base64,{logo_b64}"/>'
    )
    # No palette reduction: the watermark logo sits on a wide gradient and bands.
    render(OG_SVG.replace("__LOGO__", logo_tag), 1200, 630, PUBLIC / "og-cover.png", reduce=False)

    print(f"adaptive icon background is @color/ic_launcher_background = {PLATE}")
    print("brand assets regenerated")


if __name__ == "__main__":
    main()
