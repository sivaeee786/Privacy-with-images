"""Draws the Play Store icon (512x512) and feature graphic (1024x500) to match
android/app/src/main/res/drawable/ic_launcher_foreground.xml. Run: python make_graphics.py"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "graphics")
TEAL, PALE, GOLD, WHITE = (15, 76, 92), (205, 231, 239), (244, 185, 66), (255, 255, 255)

def draw_glyph(d, ox, oy, s):
    """Icon artwork in 108-unit icon space, scaled by s and offset by (ox, oy)."""
    P = lambda x, y: (ox + x * s, oy + y * s)
    w = round(3.5 * s)
    d.rounded_rectangle([P(27, 33), P(77, 70)], radius=4 * s, outline=WHITE, width=w)
    d.ellipse([P(38, 40), P(46, 48)], fill=PALE)
    d.polygon([P(30, 67), P(44, 51), P(52, 60), P(59, 53), P(68, 63), P(68, 67)], fill=WHITE)
    d.arc([P(67, 56), P(79, 68)], 180, 360, fill=GOLD, width=w)
    d.line([P(67, 62), P(67, 67)], fill=GOLD, width=w)
    d.line([P(79, 62), P(79, 67)], fill=GOLD, width=w)
    d.rounded_rectangle([P(61, 66), P(85, 82)], radius=2 * s, fill=GOLD)
    d.ellipse([P(70.8, 68.8), P(75.2, 73.2)], fill=TEAL)
    d.polygon([P(72, 72), P(74, 72), P(74.6, 77.5), P(71.4, 77.5)], fill=TEAL)

def font(size, bold=False):
    for name in (["segoeuib.ttf", "arialbd.ttf"] if bold else ["segoeui.ttf", "arial.ttf"]):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()

SS = 4  # supersample
# 512x512 store icon (Play adds its own rounded mask, so fill the square)
img = Image.new("RGB", (512 * SS, 512 * SS), TEAL)
s = 512 * SS / 108 * 1.25
draw_glyph(ImageDraw.Draw(img), 512 * SS / 2 - 56 * s, 512 * SS / 2 - 57.5 * s, s)
img.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, "icon_512.png"))

# 1024x500 feature graphic
W, H = 1024 * SS, 500 * SS
img = Image.new("RGB", (W, H), TEAL)
d = ImageDraw.Draw(img)
s = 4.6 * SS
draw_glyph(d, 40 * SS - 27 * s + 30 * SS, H / 2 - 57.5 * s, s)
x = 430 * SS
d.text((x, 150 * SS), "StegoVault", font=font(92 * SS, True), fill=WHITE)
d.text((x, 270 * SS), "Hide encrypted files", font=font(40 * SS), fill=PALE)
d.text((x, 322 * SS), "inside ordinary photos", font=font(40 * SS), fill=PALE)
img.resize((1024, 500), Image.LANCZOS).save(os.path.join(OUT, "feature_graphic_1024x500.png"))
print("written to", OUT)
