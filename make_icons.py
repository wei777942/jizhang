#!/usr/bin/env python3
"""Draw bookkeeping app icons with Pillow (no image model)."""
from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
BG = (196, 114, 50)  # warm terracotta
BOOK = (251, 243, 227)
SPINE = (90, 46, 24)
LINE = (212, 184, 140)
INK = (58, 42, 28)
SHADOW = (120, 62, 24)


def rounded_rect(draw, box, radius, fill):
    draw.rounded_rectangle(box, radius=radius, fill=fill)


def draw_icon(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), BG)
    d = ImageDraw.Draw(img)
    s = size

    # Soft inner vignette
    pad = int(s * 0.07)
    rounded_rect(d, [pad, pad, s - pad, s - pad], int(s * 0.18), (184, 102, 42))

    # Book shadow
    m = int(s * 0.18)
    top = int(s * 0.20)
    bot = int(s * 0.82)
    right = s - m
    rounded_rect(
        d,
        [m + int(s * 0.03), top + int(s * 0.03), right + int(s * 0.02), bot + int(s * 0.03)],
        int(s * 0.05),
        SHADOW,
    )
    # Book body
    rounded_rect(d, [m, top, right, bot], int(s * 0.05), BOOK)
    # Spine
    sw = int(s * 0.09)
    d.rectangle([m, top, m + sw, bot], fill=SPINE)
    # Spine highlight
    d.rectangle([m + int(sw * 0.35), top, m + int(sw * 0.5), bot], fill=(120, 64, 32))

    # Ruled lines
    lx0 = m + sw + int(s * 0.08)
    lx1 = right - int(s * 0.08)
    w = max(2, s // 80)
    for i in range(3):
        y = int(s * (0.40 + i * 0.12))
        d.line([(lx0, y), (lx1, y)], fill=LINE, width=w)

    # Character 記
    try:
        font = ImageFont.truetype(FONT, int(s * 0.28), index=3)
    except Exception:
        font = ImageFont.truetype(FONT, int(s * 0.28))
    text = "記"
    bbox = d.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = m + sw + (right - (m + sw) - tw) // 2 - bbox[0]
    ty = int(s * 0.46) - th // 2 - bbox[1]
    d.text((tx, ty), text, font=font, fill=INK)

    return img


def main():
    for size, name in ((192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png")):
        draw_icon(size).save(name, "PNG", optimize=True)
        print("wrote", name, size)


if __name__ == "__main__":
    main()
