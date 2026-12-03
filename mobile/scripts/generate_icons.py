"""Generate the complete 100LS app icon set.

Design: film/play button (watch movies) + subtitle bars (learn English)
+ segmented loop ring and the "100LS" wordmark (listen & speak 100 times).

All assets are rendered from vector-like primitives at 4x resolution and
downsampled with LANCZOS, so every file is pixel-exact and spec-compliant.

Run:  python scripts/generate_icons.py
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
ASSETS.mkdir(exist_ok=True)

BG = "#0B1F1C"
GREEN = "#10B981"
AMBER = "#FCD34D"
WHITE = "#F4FFFB"
PERF = "#1C4A3E"
GRAY = "#3E6A5F"

FONT_BOLD = "C:/Windows/Fonts/arialbd.ttf"
FONT_CJK = "C:/Windows/Fonts/msyhbd.ttc"

SS = 4
BASE = 1024
CANVAS = BASE * SS


def scaled(K, *values):
    return tuple(int(round(v * K)) for v in values)


def circle_box(K, cx, cy, r):
    return scaled(K, cx - r, cy - r, cx + r, cy + r)


def rounded(draw, K, x1, y1, x2, y2, radius, fill):
    draw.rounded_rectangle(
        scaled(K, x1, y1, x2, y2), radius=int(round(radius * K)), fill=fill
    )


def badge(draw, K, cx, cy, r, circle=GREEN, triangle=WHITE, arc=AMBER):
    """The core loop-ring + play button mark, drawn at any center/radius."""
    outer = r * 1.23
    width = max(1, int(round(r * 0.075 * K)))
    for start in (0, 120, 240):
        draw.arc(circle_box(K, cx, cy, outer), start, start + 92, fill=arc, width=width)
    draw.ellipse(circle_box(K, cx, cy, r), fill=circle)
    points = [
        (cx - 0.22 * r, cy - 0.52 * r),
        (cx - 0.22 * r, cy + 0.52 * r),
        (cx + 0.68 * r, cy),
    ]
    draw.polygon([scaled(K, x, y) for x, y in points], fill=triangle)


def wordmark(draw, K, center_x, baseline, big_size=168, small_size=112, gap=14):
    """Draw "100LS": big white "100" with a smaller amber "LS" on the same baseline.

    Returns the rendered width in base (unscaled) units so surrounding elements
    (subtitle bars) can be sized to match automatically.
    """
    big_font = ImageFont.truetype(FONT_BOLD, int(big_size * K))
    small_font = ImageFont.truetype(FONT_BOLD, int(small_size * K))
    big_box = draw.textbbox((0, 0), "100", font=big_font, anchor="ls")
    small_box = draw.textbbox((0, 0), "LS", font=small_font, anchor="ls")
    big_w = big_box[2] - big_box[0]
    small_w = small_box[2] - small_box[0]
    total = big_w + gap * K + small_w
    x = center_x * K - total / 2
    y = baseline * K
    draw.text((x, y), "100", font=big_font, fill=WHITE, anchor="ls")
    draw.text((x + big_w + gap * K, y), "LS", font=small_font, fill=AMBER, anchor="ls")
    return total / K


def make_main_icon():
    """Full 1024x1024 opaque square icon for iOS / generic launcher."""
    K = SS
    img = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, 0, CANVAS, CANVAS], fill=BG)

    # Film perforations on both edges
    for y in (250, 350, 450, 550):
        rounded(draw, K, 88, y, 128, y + 40, 10, PERF)
        rounded(draw, K, 896, y, 936, y + 40, 10, PERF)

    badge(draw, K, 512, 420, 238)
    wordmark_width = wordmark(draw, K, 512, 858)

    # Two subtitle lines whose widths follow the wordmark, keeping the block balanced
    half = wordmark_width / 2
    rounded(draw, K, 512 - half, 918, 512 + half, 934, 8, AMBER)
    rounded(draw, K, 512 - half * 0.62, 952, 512 + half * 0.62, 968, 8, GRAY)

    return img.resize((BASE, BASE), Image.LANCZOS).convert("RGB")


def make_mark(radius=250, mono=False):
    """Core mark centered inside the Android adaptive-icon safe zone."""
    K = SS
    img = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    if mono:
        badge(
            draw,
            K,
            512,
            512,
            radius,
            circle=WHITE,
            triangle=(0, 0, 0, 0),
            arc=WHITE,
        )
    else:
        badge(draw, K, 512, 512, radius)
    return img.resize((BASE, BASE), Image.LANCZOS)


def make_background():
    img = Image.new("RGB", (BASE, BASE), BG)
    return img


def make_feature_graphic():
    """1024x500 opaque Google Play feature graphic."""
    W, H = 1024, 500
    K = SS
    img = Image.new("RGB", (W * K, H * K), BG)
    draw = ImageDraw.Draw(img)
    badge(draw, K, 215, 250, 112)
    title = ImageFont.truetype(FONT_CJK, int(58 * K), index=0)
    sub = ImageFont.truetype(FONT_CJK, int(38 * K), index=0)
    draw.text(scaled(K, 390, 176), "看电影 · 学英语", font=title, fill=WHITE)
    draw.text(scaled(K, 390, 272), "听说 100 遍", font=sub, fill=AMBER)
    rounded(draw, K, 390, 350, 590, 358, 4, GREEN)
    return img.resize((W, H), Image.LANCZOS)


def save(name, image, mode=None):
    if mode:
        image = image.convert(mode)
    path = ASSETS / name
    image.save(path, "PNG", optimize=True)
    print(f"{name:38} {image.size[0]}x{image.size[1]}  {image.mode:5}  {path.stat().st_size // 1024:>4} KB")


def main():
    main_icon = make_main_icon()
    save("icon.png", main_icon, "RGB")
    save("android-icon-foreground.png", make_mark(250), "RGBA")
    save("android-icon-background.png", make_background(), "RGB")
    save("android-icon-monochrome.png", make_mark(250, mono=True), "RGBA")
    save("splash-icon.png", make_mark(170), "RGBA")
    save("play-store-icon.png", main_icon.resize((512, 512), Image.LANCZOS), "RGBA")
    save("play-store-feature-graphic.png", make_feature_graphic(), "RGB")
    save("favicon.png", main_icon.resize((48, 48), Image.LANCZOS), "RGBA")
    print("Done.")


if __name__ == "__main__":
    main()
