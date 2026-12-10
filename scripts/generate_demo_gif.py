"""
Generates assets/demo-sync.gif — the landing-page demo of the
canvas-to-code sync. Pure PIL, no screen recorder involved.
Run from the project root:  python scripts/generate_demo_gif.py
"""

from PIL import Image, ImageDraw, ImageFont
import math
import os

WIDTH, HEIGHT = 720, 420
FRAMES = 64
BG = (30, 27, 36)        # #1E1B24
PANEL = (42, 38, 49)     # #2A2631
RAISED = (51, 45, 59)    # #332D3B
PLUM = (142, 69, 133)    # #8E4585
PLUM_LIGHT = (221, 160, 221)  # #DDA0DD
PLUM_DARK = (74, 25, 66)      # #4A1942
TEXT = (234, 230, 236)   # #EAE6EC
MUTED = (164, 157, 170)  # #A49DAA
FAINT = (107, 100, 114)  # #6B6472
CANVAS_BG = (32, 29, 37) # #201D25
BORDER = (63, 51, 65)    # #3F3341

FONT = ImageFont.truetype("C:\\Windows\\Fonts\\segoeui.ttf", 13)
FONT_BOLD = ImageFont.truetype("C:\\Windows\\Fonts\\segoeuib.ttf", 13)
FONT_CODE = ImageFont.truetype("C:\\Windows\\Fonts\\consola.ttf", 12)

SB_X = 190          # sidebar right edge
MID = WIDTH // 2    # canvas / code divider


def lerp(a, b, t):
    return a + (b - a) * t


def ease(t):
    return t * t * (3 - 2 * t)


def alpha(t):
    return max(0.0, min(1.0, t))


def draw_chrome(draw):
    """toolbar + sidebar + pane headers, always static"""
    draw.rectangle([0, 0, WIDTH, 34], fill=PANEL)
    draw.rectangle([0, 34, WIDTH, 35], fill=BORDER)
    # logo dot + name
    draw.rounded_rectangle([12, 9, 30, 27], radius=6, fill=PLUM)
    draw.text((38, 10), "EtaWeb —", font=FONT_BOLD, fill=PLUM_LIGHT)
    draw.text((96, 12), "v2", font=FONT_CODE, fill=MUTED)
    # share button
    draw.rounded_rectangle([WIDTH - 78, 7, WIDTH - 12, 29], radius=5, fill=PLUM)
    draw.text((WIDTH - 68, 12), "Share", font=FONT, fill=(255, 255, 255))

    # sidebar
    draw.rectangle([0, 35, SB_X, HEIGHT], fill=PANEL)
    draw.text((14, 46), "COMPONENTS", font=FONT_BOLD, fill=MUTED)
    comps = [("Row", "\u21b9"), ("Heading", "H"), ("Paragraph", "\u00b6"), ("Button", "\u2b52")]
    for i, (name, glyph) in enumerate(comps):
        y = 74 + i * 36
        draw.rounded_rectangle([12, y, SB_X - 12, y + 28], radius=5, fill=RAISED, outline=BORDER)
        draw.text((22, y + 7), glyph, font=FONT_CODE, fill=PLUM_LIGHT)
        draw.text((44, y + 7), name, font=FONT, fill=TEXT)

    # canvas pane
    draw.rectangle([SB_X, 35, MID, 63], fill=PANEL)
    draw.rectangle([SB_X, 63, MID, HEIGHT], fill=CANVAS_BG)
    draw.text((SB_X + 12, 43), "VISUAL CANVAS", font=FONT_BOLD, fill=MUTED)
    # faint grid on canvas
    for gx in range(SB_X + 16, MID, 24):
        draw.line([gx, 68, gx, HEIGHT], fill=(38, 34, 44), width=1)
    for gy in range(80, HEIGHT, 24):
        draw.line([SB_X, gy, MID, gy], fill=(38, 34, 44), width=1)

    # code pane
    draw.rectangle([MID, 35, WIDTH, 63], fill=PANEL)
    draw.rectangle([MID, 63, WIDTH, HEIGHT], fill=BG)
    draw.text((MID + 12, 43), "CODE", font=FONT_BOLD, fill=MUTED)
    draw.text((MID + 56, 43), "\u2713 synced", font=FONT_CODE, fill=(123, 201, 111))


CODE_LINES_STATIC = [
    ('<span', 0), None,
]


def code_tokens():
    """(text, color) tuples for each code line"""
    lines = [
        [("<!DOCTYPE html>", FAINT)],
        [("<html", PLUM_LIGHT), (" lang=", MUTED), ('"en"', (244, 169, 200)), (">", PLUM_LIGHT)],
        [("  <style>", PLUM_LIGHT)],
        [("    #eta-root", PLUM_LIGHT), (" {", TEXT)],
        [("      display: flex;", TEXT)],
        [("      flex-direction: column;", TEXT)],
        [("    }", TEXT)],
        [("    #eta-1", PLUM_LIGHT), (" {", TEXT)],
        [("      display: flex;", TEXT)],
        [("      flex-direction: row;", TEXT)],
        [("    }", TEXT)],
        [("  </style>", PLUM_LIGHT)],
        [("  <body", PLUM_LIGHT), (" id=", MUTED), ('"eta-root"', (244, 169, 200)), (">", PLUM_LIGHT)],
    ]
    return lines


def draw_code(draw, p):
    x0, y0 = MID + 12, 74
    for i, line in enumerate(code_tokens()):
        y = y0 + i * 17
        for text, color in line:
            draw.text((x0, y), text, font=FONT_CODE, fill=color)
            x0 += draw.textlength(text, font=FONT_CODE)
        x0 = MID + 12

    # the <section> line appears with the drop
    if p > 0.55:
        a = alpha((p - 0.55) / 0.2)
        y = y0 + 13 * 17
        col = tuple(int(lerp(c, tc, a)) for c, tc in zip(BG, PLUM_LIGHT))
        draw.text((x0, y), '  <section id="eta-1">', font=FONT_CODE, fill=col)
        y2 = y0 + 14 * 17
        col2 = tuple(int(lerp(c, tc, a)) for c, tc in zip(BG, (244, 169, 200)))
        draw.text((x0, y2), '    <h1 id="eta-2">', font=FONT_CODE, fill=col2)


def draw_canvas(draw, p):
    """hero row appears on the canvas as the drop lands"""
    if p <= 0.5:
        return
    a = alpha((p - 0.5) / 0.3)
    cx0, cy0 = SB_X + 24, 92
    cw, ch = MID - SB_X - 48, 300

    # hero container
    box = [cx0, cy0, cx0 + cw, cy0 + ch]
    shade = tuple(int(lerp(c, tc, a)) for c, tc in zip(CANVAS_BG, RAISED))
    draw.rounded_rectangle(box, radius=8, fill=shade, outline=tuple(int(lerp(c, tc, a)) for c, tc in zip(CANVAS_BG, PLUM)), width=2)

    # badge <section>
    draw.rounded_rectangle([cx0 + 4, cy0 - 9, cx0 + 62, cy0 + 8], radius=3, fill=PLUM)
    draw.text((cx0 + 10, cy0 - 7), "<section>", font=FONT_CODE, fill=(255, 255, 255))

    # h1 text (typed in)
    if a > 0.3:
        h1a = alpha((a - 0.3) / 0.6)
        msg = "Ship interfaces"[: int(len("Ship interfaces") * h1a)]
        draw.text((cx0 + 16, cy0 + 24), msg, font=FONT_BOLD, fill=PLUM_LIGHT)
        draw.text((cx0 + 16, cy0 + 46), "at the speed"[: int(len("at the speed") * h1a)], font=FONT_BOLD, fill=PLUM_LIGHT)

    # button appears last
    if a > 0.6:
        ba = alpha((a - 0.6) / 0.4)
        btn = [cx0 + 16, cy0 + 84, cx0 + 110, cy0 + 116]
        fill = tuple(int(lerp(c, tc, ba)) for c, tc in zip(RAISED, PLUM))
        draw.rounded_rectangle(btn, radius=6, fill=fill, outline=PLUM_LIGHT, width=1)
        draw.text((cx0 + 28, cy0 + 92), "Start", font=FONT, fill=(255, 255, 255))


def draw_ghost(draw, p):
    """the dragged component travels from the sidebar to the canvas"""
    if p >= 0.55:
        return
    t = ease(min(1.0, p / 0.5))
    gx = lerp(70, SB_X + 90, t)
    gy = lerp(120, 200, math.sin(t * math.pi / 2))
    draw.rounded_rectangle([gx - 34, gy - 13, gx + 38, gy + 13], radius=5, fill=PLUM, outline=PLUM_LIGHT)
    draw.text((gx - 26, gy - 6), "Heading", font=FONT, fill=(255, 255, 255))


def make_frame(i):
    p = ease(i / FRAMES)
    img = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(img)

    draw_chrome(draw)
    draw_canvas(draw, p)
    draw_code(draw, p)
    draw_ghost(draw, p)

    # drop indicator line while ghost is mid-flight
    if 0.25 < p < 0.5:
        draw.rectangle([SB_X + 22, 196, MID - 26, 199], fill=PLUM_LIGHT)

    return img


frames = [make_frame(i) for i in range(FRAMES)]
out = os.path.join(os.path.dirname(__file__), "..", "assets", "demo-sync.gif")
frames[0].save(out, save_all=True, append_images=frames[1:], duration=55, loop=0, optimize=True)
print(f"wrote {os.path.abspath(out)} ({FRAMES} frames)")
