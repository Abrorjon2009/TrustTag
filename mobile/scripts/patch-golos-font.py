"""Golos Text has no glyph for U+02BB (MODIFIER LETTER TURNED COMMA), which Uzbek
Latin uses in oʻ / gʻ. This maps U+02BB to Golos's own quoteleft (U+2018) glyph,
which is how the letter is normally drawn, and writes the result to assets/fonts.

Golos Text is SIL OFL 1.1 with no Reserved Font Name, so a modified copy may keep
its name. Re-run after upgrading @expo-google-fonts/golos-text:
    python -I scripts/patch-golos-font.py
"""
import pathlib
import shutil
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "node_modules" / "@expo-google-fonts" / "golos-text"
OUT = ROOT / "assets" / "fonts"
WEIGHTS = ["400Regular", "500Medium", "600SemiBold", "700Bold"]

OUT.mkdir(parents=True, exist_ok=True)
for w in WEIGHTS:
    font = TTFont(SRC / w / f"GolosText_{w}.ttf")
    glyph = font.getBestCmap()[0x2018]
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[0x02BB] = glyph
    font.save(OUT / f"GolosText_{w}.ttf")
    print("patched", w, "->", glyph)
shutil.copy(SRC / "LICENSE_FONT", OUT / "OFL-GolosText.txt")
