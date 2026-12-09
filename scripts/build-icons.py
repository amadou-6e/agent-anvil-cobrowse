"""Build the bundled status-bar WOFF from SVG; requires requirements-icons.txt."""
from pathlib import Path
import xml.etree.ElementTree as ET
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path


def main():
    """Convert line-art paths into U+E001 with deterministic metadata."""
    media = Path(__file__).resolve().parents[1] / "media"
    pen = TTGlyphPen(None)
    transform = TransformPen(pen, (1000 / 820, 0, 0, -1000 / 820, -360000 / 820, 920000 / 820))
    for path in ET.parse(media / "cobrowse-line.svg").iter("{http://www.w3.org/2000/svg}path"):
        parse_path(path.attrib["d"], transform)
    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder([".notdef", "cobrowse"])
    font.setupCharacterMap({0xE001: "cobrowse"})
    font.setupGlyf({".notdef": TTGlyphPen(None).glyph(), "cobrowse": pen.glyph()})
    font.setupHorizontalMetrics({".notdef": (1000, 0), "cobrowse": (1000, 110)})
    font.setupHorizontalHeader(ascent=1000, descent=0)
    font.setupNameTable({"familyName": "CoBrowse Icons", "styleName": "Regular", "uniqueFontIdentifier": "CoBrowseIcons-Regular-1", "fullName": "CoBrowse Icons", "psName": "CoBrowseIcons-Regular", "version": "Version 1.0"})
    font.setupOS2(sTypoAscender=1000, sTypoDescender=0, usWinAscent=1000, usWinDescent=0)
    font.setupPost()
    font.font.recalcTimestamp = False
    font.font["head"].created = font.font["head"].modified = 2082844800
    font.font.flavor = "woff"
    font.save(media / "cobrowse-icons.woff")


if __name__ == "__main__":
    main()
