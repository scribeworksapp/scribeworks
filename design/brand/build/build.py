#!/usr/bin/env python3
"""Build the ScribeWorks brand files (SCR-13) from tokens.json and two OFL fonts.

Writes, next to this folder (design/brand/):
  logo/   mark, mark-dark, mark-mono, favicon, lockup-light, lockup-dark (SVG, text outlined to paths)
  png/    app icon (plus standard sizes), Android adaptive foreground, splash, favicons and favicon.ico, PWA icons,
          lockups, social cards
  tokens.css, overview.png

Every SVG it writes is plain paths, so nothing depends on a font being installed.

    uv venv /tmp/brand-venv && VIRTUAL_ENV=/tmp/brand-venv uv pip install -r requirements.txt
    /tmp/brand-venv/bin/python build.py --fonts /tmp/brand-fonts

--fonts is a cache folder: the two variable fonts are downloaded there once from github.com/google/fonts.
"""

import argparse
import io
import json
import struct
import urllib.request
from pathlib import Path

import resvg_py
import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

BRAND = Path(__file__).resolve().parent.parent
FONT_URLS = {
    "Fraunces.ttf": "https://github.com/google/fonts/raw/main/ofl/fraunces/Fraunces%5BSOFT,WONK,opsz,wght%5D.ttf",
    "Inter.ttf": "https://github.com/google/fonts/raw/main/ofl/inter/Inter%5Bopsz,wght%5D.ttf",
}
# The logo's S: Fraunces Bold at the optical size it was approved at in round 1 (40), no soft or wonky forms.
FRAUNCES_S = {"wght": 700, "opsz": 40, "SOFT": 0, "WONK": 0}
# The wordmark: Inter Bold, display optical size. Labels on overview.png: Inter Medium.
INTER_WORDMARK = {"wght": 700, "opsz": 28}
INTER_LABEL = {"wght": 500, "opsz": 14}

# The waveform under the S, on the 64-unit grid the mark is drawn on.
WAVE = "17,48 22,48 24,45 27,51 30,44 33,51 36,45 38.5,48 47,48"
S_SIZE = 40
S_BASELINE = 41


def num(n):
    return f"{n:.2f}".rstrip("0").rstrip(".")


class Face:
    """One static instance of a variable font, for shaping (HarfBuzz) and outlines (fontTools)."""

    def __init__(self, path, axes):
        font = instantiateVariableFont(TTFont(path), axes)
        data = io.BytesIO()
        font.save(data)
        self.tt = TTFont(io.BytesIO(data.getvalue()))
        self.glyphs = self.tt.getGlyphSet()
        self.order = self.tt.getGlyphOrder()
        self.hb = hb.Font(hb.Face(data.getvalue()))
        self.upem = self.tt["head"].unitsPerEm

    def _shape(self, text):
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(self.hb, buf, {"kern": True, "liga": True})
        return buf.glyph_infos, buf.glyph_positions

    def width(self, text, size, tracking=0.0):
        _, positions = self._shape(text)
        advance = sum(p.x_advance for p in positions) + tracking * self.upem * (len(positions) - 1)
        return advance * size / self.upem

    def path(self, text, size, x, y, tracking=0.0):
        """SVG path data for text set at size with its baseline starting at (x, y). tracking is in em."""
        infos, positions = self._shape(text)
        scale = size / self.upem
        pen_x, parts = 0.0, []
        for info, pos in zip(infos, positions):
            pen = SVGPathPen(self.glyphs, ntos=num)
            moved = TransformPen(pen, (scale, 0, 0, -scale, x + (pen_x + pos.x_offset) * scale, y - pos.y_offset * scale))
            self.glyphs[self.order[info.codepoint]].draw(moved)
            parts.append(pen.getCommands())
            pen_x += pos.x_advance + tracking * self.upem
        return " ".join(p for p in parts if p)

    def bounds(self, char, size):
        pen = BoundsPen(self.glyphs)
        self.glyphs[self.tt.getBestCmap()[ord(char)]].draw(pen)
        x0, y0, x1, y1 = pen.bounds
        k = size / self.upem
        return x0 * k, y0 * k, x1 * k, y1 * k


def fetch_fonts(cache):
    cache.mkdir(parents=True, exist_ok=True)
    for name, url in FONT_URLS.items():
        if not (cache / name).exists():
            urllib.request.urlretrieve(url, cache / name)


def glyphs_of_mark(fraunces, ink):
    """The S and the waveform under it, on the 64-unit grid, centred on x = 32."""
    x0, _, x1, _ = fraunces.bounds("S", S_SIZE)
    left = 32 - (x0 + x1) / 2
    s = fraunces.path("S", S_SIZE, left, S_BASELINE)
    return (
        f'<path d="{s}" fill="{ink}"/>'
        f'<polyline points="{WAVE}" fill="none" stroke="{ink}" stroke-width="2" '
        f'stroke-linejoin="round" stroke-linecap="round"/>'
    )


def svg(view_box, body, w=None, h=None, label="ScribeWorks"):
    size = f' width="{w}" height="{h}"' if w else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view_box}"{size} role="img" aria-label="{label}">'
        f"<title>{label}</title>{body}</svg>\n"
    )


def tile(fill, ink, fraunces):
    """The mark: a rounded square from 6 to 58 on the 64 grid, viewBox cropped to it."""
    return svg("6 6 52 52", f'<rect x="6" y="6" width="52" height="52" rx="10" fill="{fill}"/>' + glyphs_of_mark(fraunces, ink))


def mono(fraunces):
    """One colour (currentColor) with the S and waveform knocked out, for inline use and print."""
    body = (
        '<defs><mask id="sw-knock"><rect x="6" y="6" width="52" height="52" fill="#fff"/>'
        + glyphs_of_mark(fraunces, "#000")
        + "</mask></defs>"
        '<rect x="6" y="6" width="52" height="52" rx="10" fill="currentColor" mask="url(#sw-knock)"/>'
    )
    return svg("6 6 52 52", body)


def app_icon(fill, ink, fraunces):
    """Full-bleed square (the OS rounds the corners): signal ground, S in signal-ink."""
    return svg("0 0 64 64", f'<rect width="64" height="64" fill="{fill}"/>' + glyphs_of_mark(fraunces, ink))


def adaptive_foreground(ink, fraunces):
    """Android adaptive icon foreground: 108-unit canvas, content inside the central 66-unit safe zone."""
    return svg("0 0 108 108", f'<g transform="translate(6 6) scale(1.5)">{glyphs_of_mark(fraunces, ink)}</g>')


def lockup(fill, ink, mark_ink, fraunces, inter):
    """Mark plus "ScribeWorks" in Inter Bold. Square is 52 high; Works is the ink at 62%."""
    size, gap, tracking = 47, 21, -0.02
    cap = inter.bounds("H", size)[3]
    baseline = 26 + cap / 2
    scribe_w = inter.width("Scribe", size, tracking) + tracking * size
    works_x = 52 + gap + scribe_w
    total = works_x + inter.width("Works", size, tracking)
    body = (
        f'<g transform="translate(-6 -6)"><rect x="6" y="6" width="52" height="52" rx="10" fill="{fill}"/>'
        + glyphs_of_mark(fraunces, mark_ink)
        + "</g>"
        f'<path d="{inter.path("Scribe", size, 52 + gap, baseline, tracking)}" fill="{ink}"/>'
        f'<path d="{inter.path("Works", size, works_x, baseline, tracking)}" fill="{ink}" fill-opacity=".62"/>'
    )
    width = round(total + 2, 2)
    return svg(f"0 0 {num(width)} 52", body), width


def png(svg_text, out, width, height, background=None):
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(png_bytes(svg_text, width, height, background))


def png_bytes(svg_text, width, height, background=None):
    data = resvg_py.svg_to_bytes(svg_string=svg_text, width=width, height=height, background=background, skip_system_fonts=True)
    return bytes(data)


def ico(svg_text, out, sizes):
    """A .ico holding one PNG per size (Vista and later read PNG entries), for /favicon.ico requests."""
    images = [png_bytes(svg_text, s, s) for s in sizes]
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = len(header) + 16 * len(images)
    entries, blobs = b"", b""
    for size, data in zip(sizes, images):
        dim = 0 if size >= 256 else size
        entries += struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(data), offset)
        blobs += data
        offset += len(data)
    out.write_bytes(header + entries + blobs)


def social_card(ground, lockup_svg, lockup_width):
    """1200 x 630 link preview (Open Graph, X, Slack, LinkedIn): the lockup centred on the ground colour."""
    W, H = 1200, 630
    scale = min(0.7 * W / lockup_width, 2.6)
    inner = lockup_svg.split("</title>", 1)[1].rsplit("</svg>", 1)[0]
    x, y = (W - lockup_width * scale) / 2, (H - 52 * scale) / 2
    body = f'<rect width="{W}" height="{H}" fill="{ground}"/><g transform="translate({num(x)} {num(y)}) scale({num(scale)})">{inner}</g>'
    return svg(f"0 0 {W} {H}", body, W, H)


def tokens_css(tokens):
    def block(theme, indent):
        return "\n".join(f"{indent}--color-{k}: {v};" for k, v in tokens[theme].items())

    shared = "\n".join(f"  --{k}: {v};" for k, v in tokens["shared"].items())
    return (
        "/* ScribeWorks Rubric tokens (SCR-13). Generated by design/brand/build/build.py from tokens.json; edit that, not this.\n"
        "   Plain CSS: link it or paste it into any page. Light is the default and dark follows the system;\n"
        "   data-theme=\"light\" or data-theme=\"dark\" on <html> forces one. The web app has its own Tailwind copy in\n"
        "   src/ScribeWorks.Client/src/styles/tokens.css. */\n\n"
        ":root {\n  color-scheme: light dark;\n\n" + block("light", "  ") + "\n\n" + shared + "\n}\n\n"
        "@media (prefers-color-scheme: dark) {\n  :root:not([data-theme=\"light\"]) {\n" + block("dark", "    ") + "\n  }\n}\n\n"
        ":root[data-theme=\"dark\"] {\n  color-scheme: dark;\n\n" + block("dark", "  ") + "\n}\n\n"
        ":root[data-theme=\"light\"] {\n  color-scheme: light;\n}\n"
    )


def luminance(hex_colour):
    channels = [int(hex_colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


CHECKS = [
    ("ink", "ground", 4.5),
    ("ink", "panel", 4.5),
    ("ink-dim", "ground", 4.5),
    ("ink-muted", "ground", 4.5),
    ("ink-muted", "panel", 4.5),
    ("ink-faint", "ground", 4.5),
    ("ink-faint", "panel", 4.5),
    ("signal-text", "ground", 4.5),
    ("signal-text", "panel", 4.5),
    ("signal-text", "signal-soft", 4.5),
    ("signal-ink", "signal", 4.5),
    ("ink", "signal-soft", 4.5),
    ("signal", "ground", 3.0),
    ("signal", "panel", 3.0),
    ("danger", "ground", 4.5),
    ("danger", "panel", 4.5),
    ("danger", "danger-soft", 4.5),
    ("ok", "ground", 4.5),
    ("ok", "panel", 4.5),
    ("ok", "ok-soft", 4.5),
    ("wait", "ground", 4.5),
    ("wait", "panel", 4.5),
    ("wait", "wait-soft", 4.5),
    ("info", "ground", 4.5),
    ("info", "panel", 4.5),
    ("info", "info-soft", 4.5),
]


def contrast_table(tokens):
    rows = ["| Pair | Needs | Light | Dark |", "|---|---|---|---|"]
    for fg, bg, need in CHECKS:
        cells = []
        for theme in ("light", "dark"):
            r = contrast(tokens[theme][fg], tokens[theme][bg])
            cells.append(f"{r:.1f}" + (" ✓" if r >= need else " ✗"))
        rows.append(f"| `{fg}` on `{bg}` | {need} | {cells[0]} | {cells[1]} |")
    return "\n".join(rows)


def overview(tokens, fraunces, inter, label_face, marks):
    """One picture of the kit: lockups, icons at real sizes, swatches, for READMEs and the work item."""
    W, H = 1600, 980
    parts = []
    for i, theme in enumerate(("light", "dark")):
        t = tokens[theme]
        x0 = i * W / 2
        parts.append(f'<rect x="{x0}" y="0" width="{W / 2}" height="{H}" fill="{t["ground"]}"/>')

        def label(text, x, y, size=15, colour=t["ink-muted"]):
            parts.append(f'<path d="{label_face.path(text, size, x, y)}" fill="{colour}"/>')

        label(f"{theme.capitalize()} · Rubric", x0 + 56, 64, 18, t["ink"])
        lock_svg = marks[f"lockup-{theme}"]
        inner = lock_svg.split("</title>", 1)[1].rsplit("</svg>", 1)[0]
        parts.append(f'<g transform="translate({x0 + 56} 104) scale(1.6)">{inner}</g>')

        y = 300
        label("App icon", x0 + 56, y - 14)
        icon_inner = marks["app-icon"].split("</title>", 1)[1].rsplit("</svg>", 1)[0]
        for k, size in enumerate((120, 60, 32, 16)):
            x = x0 + 56 + sum((120, 60, 32, 16)[:k]) + 28 * k
            parts.append(
                f'<svg x="{x}" y="{y}" width="{size}" height="{size}" viewBox="0 0 64 64">'
                f'<clipPath id="r{theme}{k}"><rect width="64" height="64" rx="14.5"/></clipPath>'
                f'<g clip-path="url(#r{theme}{k})">{icon_inner}</g></svg>'
            )
            label(f"{size}", x, y + size + 22, 13)
        mark_key = "mark" if theme == "light" else "mark-dark"
        mark_inner = marks[mark_key].split("</title>", 1)[1].rsplit("</svg>", 1)[0]
        label("Mark / favicon", x0 + 470, y - 14)
        for k, size in enumerate((64, 32, 16)):
            x = x0 + 470 + sum((64, 32, 16)[:k]) + 24 * k
            parts.append(f'<svg x="{x}" y="{y}" width="{size}" height="{size}" viewBox="6 6 52 52">{mark_inner}</svg>')

        y = 520
        label("Tokens", x0 + 56, y - 14)
        names = list(t.keys())
        for k, name in enumerate(names):
            col, row = k % 4, k // 4
            x, yy = x0 + 56 + col * 172, y + row * 108
            parts.append(f'<rect x="{x}" y="{yy}" width="156" height="56" rx="8" fill="{t[name]}" stroke="{t["edge-strong"]}"/>')
            label(name, x, yy + 76, 13, t["ink"])
            label(t[name], x, yy + 94, 12)
    return svg(f"0 0 {W} {H}", "".join(parts), W, H, "ScribeWorks brand overview")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--fonts", type=Path, required=True, help="font cache folder")
    args = parser.parse_args()
    fetch_fonts(args.fonts)

    tokens = json.loads((BRAND / "tokens.json").read_text())
    tokens = {k: v for k, v in tokens.items() if not k.startswith("$")}
    light, dark = tokens["light"], tokens["dark"]
    fraunces = Face(args.fonts / "Fraunces.ttf", FRAUNCES_S)
    inter = Face(args.fonts / "Inter.ttf", INTER_WORDMARK)
    label_face = Face(args.fonts / "Inter.ttf", INTER_LABEL)

    marks = {
        "mark": tile(light["signal"], light["ground"], fraunces),
        "mark-dark": tile(dark["signal"], dark["ground"], fraunces),
        "mark-mono": mono(fraunces),
        "favicon": tile(light["signal"], light["ground"], fraunces),
        "app-icon": app_icon(light["signal"], light["signal-ink"], fraunces),
        "adaptive-icon-foreground": adaptive_foreground(light["signal-ink"], fraunces),
    }
    marks["lockup-light"], light_w = lockup(light["signal"], light["ink"], light["ground"], fraunces, inter)
    marks["lockup-dark"], dark_w = lockup(dark["signal"], dark["ink"], dark["ground"], fraunces, inter)

    logo = BRAND / "logo"
    logo.mkdir(exist_ok=True)
    for name in ("mark", "mark-dark", "mark-mono", "favicon", "app-icon", "adaptive-icon-foreground", "lockup-light", "lockup-dark"):
        (logo / f"{name}.svg").write_text(marks[name])

    out = BRAND / "png"
    png(marks["app-icon"], out / "app-icon-1024.png", 1024, 1024)
    png(marks["adaptive-icon-foreground"], out / "adaptive-icon-foreground-1024.png", 1024, 1024)
    png(marks["mark"], out / "splash-icon-1024.png", 1024, 1024)
    png(marks["mark-dark"], out / "splash-icon-dark-1024.png", 1024, 1024)
    png(marks["app-icon"], out / "apple-touch-icon-180.png", 180, 180)
    png(marks["app-icon"], out / "icon-192.png", 192, 192)
    png(marks["app-icon"], out / "icon-512.png", 512, 512)
    png(marks["favicon"], out / "favicon-32.png", 32, 32)
    png(marks["favicon"], out / "favicon-16.png", 16, 16)
    png(marks["lockup-light"], out / "lockup-light-104h.png", round(light_w * 2), 104)
    png(marks["lockup-dark"], out / "lockup-dark-104h.png", round(dark_w * 2), 104)
    # Standard square sizes of the app icon for third-party sites: 120 is the Google OAuth consent-screen logo,
    # 500 suits GitHub, Slack and other avatars, the rest cover extension stores and integrations.
    for size in (48, 64, 96, 120, 128, 256, 500):
        png(marks["app-icon"], out / f"app-icon-{size}.png", size, size)
    ico(marks["favicon"], out / "favicon.ico", (16, 32, 48))
    png(social_card(light["ground"], marks["lockup-light"], light_w), out / "social-card-1200x630.png", 1200, 630)
    png(social_card(dark["ground"], marks["lockup-dark"], dark_w), out / "social-card-dark-1200x630.png", 1200, 630)

    (BRAND / "tokens.css").write_text(tokens_css(tokens))
    png(overview(tokens, fraunces, inter, label_face, marks), BRAND / "overview.png", 1600, 980)
    print(contrast_table(tokens))


if __name__ == "__main__":
    main()
