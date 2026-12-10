"""
Generates assets/demo-sync.gif — the landing-page demo of the
canvas-to-code sync in Split view. Pure PIL, no screen recorder involved.
Run from the project root:  python scripts/generate_demo_gif.py
"""

from PIL import Image, ImageDraw, ImageFont
import math
import os

WIDTH, HEIGHT = 720, 420
FRAMES = 64
BG = (24, 24, 24)           # #181818
PANEL = (34, 34, 34)        # #222222
RAISED = (45, 45, 45)       # #2d2d2d
BLUE = (59, 130, 246)       # #3b82f6
BLUE_LIGHT = (96, 165, 250) # #60a5fa
TEXT = (232, 232, 232)      # #e8e8e8
MUTED = (154, 154, 154)     # #9a9a9a
FAINT = (107, 107, 107)     # #6b6b6b
CANVAS_BG = (24, 24, 24)    # #181818
BORDER = (58, 58, 58)       # #3a3a3a
OK_GREEN = (34, 197, 94)    # #22c55e
PINK_STR = (244, 114, 182)  # #f472b6
PURPLE_ATTR = (192, 132, 252) # #c084fc

def load_font(paths, size):
    for p in paths:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

FONT = load_font([r"C:\Windows\Fonts\segoeui.ttf"], 12)
FONT_BOLD = load_font([r"C:\Windows\Fonts\segoeuib.ttf"], 12)
FONT_SMALL = load_font([r"C:\Windows\Fonts\segoeui.ttf"], 11)
FONT_CODE = load_font([r"C:\Windows\Fonts\consola.ttf"], 11)

SB_X = 166
MID = 418


def lerp(a, b, t):
    return a + (b - a) * t


def ease(t):
    return t * t * (3 - 2 * t)


def alpha(t):
    return max(0.0, min(1.0, t))


def draw_chrome(draw):
    """toolbar + sidebar + pane headers, rectangular dark theme"""
    draw.rectangle([0, 0, WIDTH, 36], fill=PANEL)
    draw.line([0, 36, WIDTH, 36], fill=BORDER, width=1)

    # brand
    draw.text((14, 11), "EtaWeb", font=FONT_BOLD, fill=TEXT)

    # center toggle: DESIGN | SPLIT | CODE (SPLIT active)
    tx = 252
    modes = [("DESIGN", False), ("SPLIT", True), ("CODE", False)]
    for label, active in modes:
        w = 64
        fill = BLUE if active else RAISED
        outline = BLUE if active else BORDER
        tcol = (255, 255, 255) if active else MUTED
        draw.rectangle([tx, 7, tx + w, 29], fill=fill, outline=outline)
        draw.text((tx + 12, 12), label, font=FONT_SMALL, fill=tcol)
        tx += w

    # right export button
    draw.rectangle([WIDTH - 134, 7, WIDTH - 74, 29], fill=RAISED, outline=BORDER)
    draw.text((WIDTH - 120, 12), "Share", font=FONT_SMALL, fill=TEXT)
    draw.rectangle([WIDTH - 68, 7, WIDTH - 10, 29], fill=BLUE, outline=BLUE)
    draw.text((WIDTH - 57, 12), "Export", font=FONT_SMALL, fill=(255, 255, 255))

    # sidebar
    draw.rectangle([0, 37, SB_X, HEIGHT], fill=PANEL)
    draw.line([SB_X, 37, SB_X, HEIGHT], fill=BORDER, width=1)
    draw.text((12, 47), "COMPONENTS", font=FONT_SMALL, fill=BLUE_LIGHT)
    comps = [("Row", "<->"), ("Grid", "##"), ("Card", "[]"), ("Heading", "H1"), ("Button", "btn")]
    for i, (name, glyph) in enumerate(comps):
        y = 72 + i * 34
        draw.rectangle([12, y, SB_X - 12, y + 26], fill=RAISED, outline=BORDER)
        draw.text((20, y + 6), glyph, font=FONT_CODE, fill=BLUE_LIGHT)
        draw.text((48, y + 6), name, font=FONT_SMALL, fill=TEXT)

    # canvas bar + canvas
    draw.rectangle([SB_X + 1, 37, MID, 62], fill=PANEL)
    draw.line([SB_X + 1, 62, MID, 62], fill=BORDER, width=1)
    draw.rectangle([SB_X + 10, 42, SB_X + 62, 57], fill=BLUE, outline=BLUE)
    draw.text((SB_X + 16, 43), "Desktop", font=FONT_SMALL, fill=(255, 255, 255))
    draw.rectangle([SB_X + 62, 42, SB_X + 106, 57], fill=RAISED, outline=BORDER)
    draw.text((SB_X + 69, 43), "Tablet", font=FONT_SMALL, fill=MUTED)
    draw.rectangle([SB_X + 106, 42, SB_X + 150, 57], fill=RAISED, outline=BORDER)
    draw.text((SB_X + 112, 43), "Mobile", font=FONT_SMALL, fill=MUTED)

    draw.rectangle([SB_X + 1, 63, MID, HEIGHT], fill=CANVAS_BG)
    # crisp 20px grid
    for gx in range(SB_X + 18, MID, 20):
        draw.line([gx, 63, gx, HEIGHT], fill=(32, 32, 32), width=1)
    for gy in range(80, HEIGHT, 20):
        draw.line([SB_X + 1, gy, MID, gy], fill=(32, 32, 32), width=1)

    # divider
    draw.line([MID, 37, MID, HEIGHT], fill=BORDER, width=1)

    # code pane tabs
    draw.rectangle([MID + 1, 37, WIDTH, 62], fill=PANEL)
    draw.line([MID + 1, 62, WIDTH, 62], fill=BORDER, width=1)
    draw.text((MID + 10, 44), "index.html", font=FONT_SMALL, fill=BLUE_LIGHT)
    draw.line([MID + 8, 61, MID + 68, 61], fill=BLUE, width=2)
    draw.text((MID + 80, 44), "styles.css", font=FONT_SMALL, fill=MUTED)
    draw.text((MID + 144, 44), "Component.jsx", font=FONT_SMALL, fill=MUTED)
    draw.text((WIDTH - 54, 44), "synced", font=FONT_CODE, fill=OK_GREEN)
    draw.rectangle([MID + 1, 63, WIDTH, HEIGHT], fill=BG)


def code_tokens():
    return [
        [("<!DOCTYPE html>", FAINT)],
        [("<html", BLUE_LIGHT), (" lang=", PURPLE_ATTR), ('"en"', PINK_STR), (">", BLUE_LIGHT)],
        [("  <style>", MUTED)],
        [("    #eta-root", BLUE_LIGHT), (" {", TEXT)],
        [("      display: ", PURPLE_ATTR), ("flex;", PINK_STR)],
        [("      flex-direction: ", PURPLE_ATTR), ("column;", PINK_STR)],
        [("    }", TEXT)],
        [("    #eta-1", BLUE_LIGHT), (" {", TEXT)],
        [("      display: ", PURPLE_ATTR), ("flex;", PINK_STR)],
        [("      flex-direction: ", PURPLE_ATTR), ("row;", PINK_STR)],
        [("    }", TEXT)],
        [("  </style>", MUTED)],
        [("  <body", BLUE_LIGHT), (" id=", PURPLE_ATTR), ('"eta-root"', PINK_STR), (">", BLUE_LIGHT)],
    ]


def draw_code(draw, p):
    x0, y0 = MID + 12, 74
    for i, line in enumerate(code_tokens()):
        y = y0 + i * 17
        for text, color in line:
            draw.text((x0, y), text, font=FONT_CODE, fill=color)
            x0 += draw.textlength(text, font=FONT_CODE)
        x0 = MID + 12

    if p > 0.52:
        a = alpha((p - 0.52) / 0.22)
        y1 = y0 + 13 * 17
        y2 = y0 + 14 * 17
        y3 = y0 + 15 * 17
        c_tag = tuple(int(lerp(b, t, a)) for b, t in zip(BG, BLUE_LIGHT))
        c_txt = tuple(int(lerp(b, t, a)) for b, t in zip(BG, TEXT))
        draw.text((x0, y1), '    <section id="eta-1">', font=FONT_CODE, fill=c_tag)
        draw.text((x0, y2), '      <h1 id="eta-2">', font=FONT_CODE, fill=c_tag)
        draw.text((x0, y3), '        Ship interfaces</h1>', font=FONT_CODE, fill=c_txt)


def draw_canvas(draw, p):
    if p <= 0.48:
        return
    a = alpha((p - 0.48) / 0.3)
    cx0, cy0 = SB_X + 22, 92
    cw, ch = MID - SB_X - 44, 240

    shade = tuple(int(lerp(b, t, a)) for b, t in zip(CANVAS_BG, PANEL))
    outline = tuple(int(lerp(b, t, a)) for b, t in zip(CANVAS_BG, BLUE))
    draw.rectangle([cx0, cy0, cx0 + cw, cy0 + ch], fill=shade, outline=outline, width=1)

    # tag badge
    draw.rectangle([cx0 + 6, cy0 - 8, cx0 + 66, cy0 + 6], fill=BLUE)
    draw.text((cx0 + 11, cy0 - 7), "<section>", font=FONT_CODE, fill=(255, 255, 255))

    if a > 0.3:
        h1a = alpha((a - 0.3) / 0.6)
        msg = "Ship interfaces"[: int(len("Ship interfaces") * h1a)]
        draw.text((cx0 + 16, cy0 + 22), msg, font=FONT_BOLD, fill=BLUE_LIGHT)
        draw.text((cx0 + 16, cy0 + 42), "at the speed"[: int(len("at the speed") * h1a)], font=FONT_BOLD, fill=TEXT)

    if a > 0.6:
        ba = alpha((a - 0.6) / 0.4)
        fill = tuple(int(lerp(b, t, ba)) for b, t in zip(PANEL, BLUE))
        draw.rectangle([cx0 + 16, cy0 + 78, cx0 + 104, cy0 + 108], fill=fill)
        draw.text((cx0 + 27, cy0 + 86), "Get started", font=FONT_SMALL, fill=(255, 255, 255))


def draw_ghost(draw, p):
    if p >= 0.52:
        return
    t = ease(min(1.0, p / 0.48))
    gx = lerp(75, SB_X + 110, t)
    gy = lerp(186, 170, math.sin(t * math.pi / 2))
    draw.rectangle([gx - 34, gy - 12, gx + 38, gy + 12], fill=BLUE, outline=BLUE_LIGHT)
    draw.text((gx - 24, gy - 6), "Heading", font=FONT_SMALL, fill=(255, 255, 255))


def make_frame(i):
    p = ease(i / FRAMES)
    img = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(img)

    draw_chrome(draw)
    draw_canvas(draw, p)
    draw_code(draw, p)
    draw_ghost(draw, p)

    if 0.22 < p < 0.48:
        draw.rectangle([SB_X + 22, 168, MID - 22, 170], fill=BLUE_LIGHT)

    return img


frames = [make_frame(i) for i in range(FRAMES)]
out = os.path.join(os.path.dirname(__file__), "..", "assets", "demo-sync.gif")
frames[0].save(out, save_all=True, append_images=frames[1:], duration=55, loop=0, optimize=True)
print(f"wrote {os.path.abspath(out)} ({FRAMES} frames)")
