"""Light Paper Archival Dossier visual design tokens, font registration & glyph-safe text helpers."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Dict, Tuple
from xml.sax.saxutils import escape as _xml_escape

import reportlab
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.pdfmetrics import registerFontFamily
from reportlab.pdfbase.ttfonts import TTFont

# A4 Page Geometry (210 x 297 mm)
PAGE_SIZE = A4
PAGE_WIDTH, PAGE_HEIGHT = PAGE_SIZE
MARGIN_X = 17 * mm
MARGIN_TOP = 21 * mm
MARGIN_BOTTOM = 21 * mm
CONTENT_WIDTH = PAGE_WIDTH - (2 * MARGIN_X)  # ~176 mm

# Light Paper Archival Dossier Palette
PAPER_WHITE = colors.HexColor("#FFFFFF")
PANEL_SUBTLE = colors.HexColor("#F7F5F0")
CODE_WELL_BG = colors.HexColor("#F4F1EA")
GRAPHITE_DARK = colors.HexColor("#171614")
INK_PRIMARY = colors.HexColor("#1B1917")
INK_SECONDARY = colors.HexColor("#3F3B36")
INK_MUTED = colors.HexColor("#5F5A52")
BORDER_HAIRLINE = colors.HexColor("#DCD6CC")
BORDER_STRONG = colors.HexColor("#C5BEB2")
DEFAULT_ACCENT_HEX = "#C4782B"
DEFAULT_ACCENT = colors.HexColor(DEFAULT_ACCENT_HEX)

# Semantic Severity & Status Tokens: (text_fg, pill_bg, pill_border)
SEVERITY_PALETTE: Dict[str, Tuple[colors.Color, colors.Color, colors.Color]] = {
    "critical": (colors.HexColor("#B42318"), colors.HexColor("#FEF3F2"), colors.HexColor("#FECDCA")),
    "high": (colors.HexColor("#C2410C"), colors.HexColor("#FFF7ED"), colors.HexColor("#FED7AA")),
    "medium": (colors.HexColor("#A16207"), colors.HexColor("#FEFCE8"), colors.HexColor("#FDE68A")),
    "low": (colors.HexColor("#1D4ED8"), colors.HexColor("#EFF6FF"), colors.HexColor("#BFDBFE")),
    "informational": (colors.HexColor("#475569"), colors.HexColor("#F1F5F9"), colors.HexColor("#CBD5E1")),
}

STATUS_PALETTE: Dict[str, Tuple[colors.Color, colors.Color, colors.Color]] = {
    "good": (colors.HexColor("#067647"), colors.HexColor("#ECFDF3"), colors.HexColor("#ABEFC6")),
    "passed": (colors.HexColor("#067647"), colors.HexColor("#ECFDF3"), colors.HexColor("#ABEFC6")),
    "confirmed": (colors.HexColor("#067647"), colors.HexColor("#ECFDF3"), colors.HexColor("#ABEFC6")),
    "needs_improvement": (colors.HexColor("#A16207"), colors.HexColor("#FEFCE8"), colors.HexColor("#FDE68A")),
    "likely": (colors.HexColor("#1D4ED8"), colors.HexColor("#EFF6FF"), colors.HexColor("#BFDBFE")),
    "potential": (colors.HexColor("#A16207"), colors.HexColor("#FEFCE8"), colors.HexColor("#FDE68A")),
    "poor": (colors.HexColor("#B42318"), colors.HexColor("#FEF3F2"), colors.HexColor("#FECDCA")),
    "failed": (colors.HexColor("#B42318"), colors.HexColor("#FEF3F2"), colors.HexColor("#FECDCA")),
    "not_tested": (colors.HexColor("#5F5A52"), colors.HexColor("#F7F5F0"), colors.HexColor("#DCD6CC")),
    "not_applicable": (colors.HexColor("#5F5A52"), colors.HexColor("#F7F5F0"), colors.HexColor("#DCD6CC")),
    "insufficient_evidence": (colors.HexColor("#A16207"), colors.HexColor("#FEFCE8"), colors.HexColor("#FDE68A")),
}

_HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

_COMMON_REPLACEMENTS = {
    "\u2192": "->",
    "\u2190": "<-",
    "\u21d2": "=>",
    "\u2265": ">=",
    "\u2264": "<=",
    "\u2260": "!=",
    "\u2713": "[OK]",
    "\u2714": "[OK]",
    "\u2717": "[X]",
    "\u2718": "[X]",
    "\u200b": "",
    "\u200c": "",
    "\u200d": "",
    "\ufeff": "",
    "\u00a0": " ",
}

_MONO_EXTRA_REPLACEMENTS = {
    "\u2014": "--",
    "\u2013": "-",
    "\u2018": "'",
    "\u2019": "'",
    "\u201c": '"',
    "\u201d": '"',
    "\u2026": "...",
    "\u2022": "*",
    "\u00b7": ".",
    "\u00d7": "x",
    "\u20ac": "EUR",
}

_FONT_STATE = {"initialized": False, "sans": "Helvetica", "sans_bold": "Helvetica-Bold", "sans_italic": "Helvetica-Oblique"}


def ensure_fonts_registered() -> Tuple[str, str, str]:
    """Register bundled Bitstream Vera TTF fonts once (zero disk writes, full Latin/punctuation support)."""
    if _FONT_STATE["initialized"]:
        return _FONT_STATE["sans"], _FONT_STATE["sans_bold"], _FONT_STATE["sans_italic"]

    fonts_dir = Path(reportlab.__file__).resolve().parent / "fonts"
    files = {
        "DossierSans": fonts_dir / "Vera.ttf",
        "DossierSans-Bold": fonts_dir / "VeraBd.ttf",
        "DossierSans-Italic": fonts_dir / "VeraIt.ttf",
        "DossierSans-BoldItalic": fonts_dir / "VeraBI.ttf",
    }
    if all(p.exists() for p in files.values()):
        for name, path in files.items():
            if name not in pdfmetrics.getRegisteredFontNames():
                pdfmetrics.registerFont(TTFont(name, str(path)))
        registerFontFamily(
            "DossierSans",
            normal="DossierSans",
            bold="DossierSans-Bold",
            italic="DossierSans-Italic",
            boldItalic="DossierSans-BoldItalic",
        )
        _FONT_STATE.update(
            {
                "initialized": True,
                "sans": "DossierSans",
                "sans_bold": "DossierSans-Bold",
                "sans_italic": "DossierSans-Italic",
            }
        )
    else:
        _FONT_STATE["initialized"] = True
    return _FONT_STATE["sans"], _FONT_STATE["sans_bold"], _FONT_STATE["sans_italic"]


def _is_vera_supported(ch: str) -> bool:
    cp = ord(ch)
    if ch in ("\n", "\r", "\t"):
        return True
    if 0x20 <= cp <= 0x7E:
        return True
    if 0xA0 <= cp <= 0xFF:
        return True
    if cp in (0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20AC):
        return True
    return False


def sanitize_pdf_text(value: object, *, mono: bool = False) -> str:
    """Replace unsupported Unicode glyphs (emojis, CJK, obscure symbols) so no missing-glyph boxes render."""
    raw = "" if value is None else str(value)
    cleaned = _CONTROL_CHARS_RE.sub("", raw)
    for src, dst in _COMMON_REPLACEMENTS.items():
        cleaned = cleaned.replace(src, dst)
    if mono:
        for src, dst in _MONO_EXTRA_REPLACEMENTS.items():
            cleaned = cleaned.replace(src, dst)
        return "".join(ch if (ch in ("\n", "\r", "\t") or 0x20 <= ord(ch) <= 0xFF) else "?" for ch in cleaned)

    if _FONT_STATE["sans"] == "Helvetica":
        for src, dst in _MONO_EXTRA_REPLACEMENTS.items():
            cleaned = cleaned.replace(src, dst)
        return "".join(ch if (ch in ("\n", "\r", "\t") or 0x20 <= ord(ch) <= 0xFF) else "?" for ch in cleaned)

    return "".join(ch if _is_vera_supported(ch) else "?" for ch in cleaned)


def pdf_escape(value: object, *, mono: bool = False) -> str:
    """Sanitize glyphs and escape XML entities for ReportLab Paragraph."""
    return _xml_escape(sanitize_pdf_text(value, mono=mono))


def _srgb_channel_linear(c: int) -> float:
    s = c / 255.0
    return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4


def resolve_brand_accent(raw_hex: object) -> colors.Color:
    """Validate #RRGGBB and enforce readable print contrast against white paper, else return Copper-Amber."""
    candidate = str(raw_hex or "").strip()
    if not _HEX_COLOR_RE.match(candidate):
        return DEFAULT_ACCENT
    r = int(candidate[1:3], 16)
    g = int(candidate[3:5], 16)
    b = int(candidate[5:7], 16)
    luminance = 0.2126 * _srgb_channel_linear(r) + 0.7152 * _srgb_channel_linear(g) + 0.0722 * _srgb_channel_linear(b)
    if luminance > 0.42:
        return DEFAULT_ACCENT
    return colors.HexColor(candidate)


def build_styles(accent_color: colors.Color) -> Dict[str, ParagraphStyle]:
    """Create the cohesive Light Paper Archival typography hierarchy."""
    sans, sans_bold, sans_italic = ensure_fonts_registered()
    return {
        "eyebrow": ParagraphStyle(
            "DossierEyebrow",
            fontName=sans_bold,
            fontSize=8,
            leading=11,
            textColor=accent_color,
            spaceAfter=4,
        ),
        "cover_title": ParagraphStyle(
            "DossierCoverTitle",
            fontName=sans_bold,
            fontSize=24,
            leading=29,
            textColor=INK_PRIMARY,
            spaceAfter=6,
        ),
        "cover_subtitle": ParagraphStyle(
            "DossierCoverSubtitle",
            fontName=sans,
            fontSize=10,
            leading=14,
            textColor=INK_MUTED,
        ),
        "brand_name": ParagraphStyle(
            "DossierBrandName",
            fontName=sans_bold,
            fontSize=11,
            leading=14,
            textColor=INK_PRIMARY,
        ),
        "section_kicker": ParagraphStyle(
            "DossierSectionKicker",
            fontName=sans_bold,
            fontSize=7.5,
            leading=10,
            textColor=accent_color,
            spaceAfter=2,
        ),
        "h1": ParagraphStyle(
            "DossierH1",
            fontName=sans_bold,
            fontSize=14,
            leading=18,
            textColor=INK_PRIMARY,
            spaceAfter=6,
            keepWithNext=True,
        ),
        "h2": ParagraphStyle(
            "DossierH2",
            fontName=sans_bold,
            fontSize=10.5,
            leading=14,
            textColor=INK_PRIMARY,
            spaceBefore=8,
            spaceAfter=4,
            keepWithNext=True,
        ),
        "body": ParagraphStyle(
            "DossierBody",
            fontName=sans,
            fontSize=9,
            leading=13,
            textColor=INK_SECONDARY,
            wordWrap="LTR",
            splitLongWords=True,
        ),
        "body_bold": ParagraphStyle(
            "DossierBodyBold",
            fontName=sans_bold,
            fontSize=9,
            leading=13,
            textColor=INK_PRIMARY,
            wordWrap="LTR",
            splitLongWords=True,
        ),
        "small": ParagraphStyle(
            "DossierSmall",
            fontName=sans,
            fontSize=8,
            leading=11,
            textColor=INK_MUTED,
            wordWrap="LTR",
            splitLongWords=True,
        ),
        "small_italic": ParagraphStyle(
            "DossierSmallItalic",
            fontName=sans_italic,
            fontSize=8,
            leading=11,
            textColor=INK_MUTED,
            wordWrap="LTR",
            splitLongWords=True,
        ),
        "kpi_label": ParagraphStyle(
            "DossierKpiLabel",
            fontName=sans_bold,
            fontSize=7.5,
            leading=10,
            textColor=INK_MUTED,
            alignment=TA_LEFT,
        ),
        "kpi_value": ParagraphStyle(
            "DossierKpiValue",
            fontName=sans_bold,
            fontSize=20,
            leading=24,
            textColor=INK_PRIMARY,
        ),
        "kpi_value_sm": ParagraphStyle(
            "DossierKpiValueSm",
            fontName=sans_bold,
            fontSize=14,
            leading=18,
            textColor=INK_PRIMARY,
            alignment=TA_CENTER,
        ),
        "table_header": ParagraphStyle(
            "DossierTableHeader",
            fontName=sans_bold,
            fontSize=8,
            leading=10.5,
            textColor=PAPER_WHITE,
            wordWrap="LTR",
        ),
        "table_cell": ParagraphStyle(
            "DossierTableCell",
            fontName=sans,
            fontSize=8,
            leading=11,
            textColor=INK_PRIMARY,
            wordWrap="LTR",
            splitLongWords=True,
        ),
        "table_cell_muted": ParagraphStyle(
            "DossierTableCellMuted",
            fontName=sans,
            fontSize=8,
            leading=11,
            textColor=INK_MUTED,
            wordWrap="LTR",
            splitLongWords=True,
        ),
        "table_cell_right": ParagraphStyle(
            "DossierTableCellRight",
            fontName=sans,
            fontSize=8,
            leading=11,
            textColor=INK_PRIMARY,
            alignment=TA_RIGHT,
        ),
        "mono": ParagraphStyle(
            "DossierMono",
            fontName="Courier",
            fontSize=7.6,
            leading=10.2,
            textColor=INK_PRIMARY,
            wordWrap="CJK",
            splitLongWords=True,
        ),
        "mono_compact": ParagraphStyle(
            "DossierMonoCompact",
            fontName="Courier",
            fontSize=6.8,
            leading=9.4,
            textColor=INK_PRIMARY,
            wordWrap="CJK",
            splitLongWords=True,
        ),
        "mono_code": ParagraphStyle(
            "DossierMonoCode",
            fontName="Courier",
            fontSize=7.3,
            leading=9.8,
            textColor=INK_PRIMARY,
            wordWrap="CJK",
            splitLongWords=True,
        ),
        "card_title": ParagraphStyle(
            "DossierCardTitle",
            fontName=sans_bold,
            fontSize=10,
            leading=13.5,
            textColor=INK_PRIMARY,
            wordWrap="LTR",
            splitLongWords=True,
        ),
        "card_label": ParagraphStyle(
            "DossierCardLabel",
            fontName=sans_bold,
            fontSize=7.5,
            leading=10,
            textColor=INK_MUTED,
        ),
        "pill": ParagraphStyle(
            "DossierPill",
            fontName=sans_bold,
            fontSize=7,
            leading=9,
            alignment=TA_CENTER,
            textColor=INK_PRIMARY,
        ),
    }
