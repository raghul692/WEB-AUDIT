"""Pure vector ReportLab Drawing components (brand mark, severity bar, score bars)."""

from __future__ import annotations

from typing import Dict, Optional

from reportlab.graphics.shapes import Circle, Drawing, Line, Rect, String
from reportlab.lib import colors

from .theme import (
    BORDER_HAIRLINE,
    GRAPHITE_DARK,
    INK_MUTED,
    PAPER_WHITE,
    SEVERITY_PALETTE,
)


def build_brand_mark_drawing(accent_color: colors.Color, size: float = 24.0) -> Drawing:
    """Render the Warm Graphite circular aperture crosshair bisected by the copper-amber rule."""
    d = Drawing(size, size)
    d.add(
        Rect(
            0.5,
            0.5,
            size - 1.0,
            size - 1.0,
            rx=4,
            ry=4,
            fillColor=GRAPHITE_DARK,
            strokeColor=BORDER_HAIRLINE,
            strokeWidth=0.6,
        )
    )
    scale = size / 18.0
    cx = 9.0 * scale
    cy = 9.0 * scale
    d.add(Circle(cx, cy, 5.2 * scale, fillColor=None, strokeColor=PAPER_WHITE, strokeWidth=1.2))
    # Crosshair ticks
    d.add(Line(cx, 1.8 * scale, cx, 4.4 * scale, strokeColor=PAPER_WHITE, strokeWidth=1.1))
    d.add(Line(cx, 13.6 * scale, cx, 16.2 * scale, strokeColor=PAPER_WHITE, strokeWidth=1.1))
    d.add(Line(1.8 * scale, cy, 4.4 * scale, cy, strokeColor=PAPER_WHITE, strokeWidth=1.1))
    d.add(Line(13.6 * scale, cy, 16.2 * scale, cy, strokeColor=PAPER_WHITE, strokeWidth=1.1))
    # Verification rule + center pip
    d.add(Line(5.2 * scale, cy, 12.8 * scale, cy, strokeColor=accent_color, strokeWidth=1.5))
    d.add(Circle(cx, cy, 1.45 * scale, fillColor=accent_color, strokeColor=None))
    return d


def build_severity_bar_drawing(
    counts: Dict[str, int],
    width_pt: float,
    height_pt: float = 11.0,
) -> Drawing:
    """Render a proportional stacked horizontal severity breakdown bar."""
    d = Drawing(width_pt, height_pt)
    order = ("critical", "high", "medium", "low", "informational")
    total = sum(max(0, int(counts.get(k, 0))) for k in order)

    if total <= 0:
        d.add(
            Rect(
                0,
                0,
                width_pt,
                height_pt,
                rx=2,
                ry=2,
                fillColor=colors.HexColor("#ECFDF3"),
                strokeColor=colors.HexColor("#ABEFC6"),
                strokeWidth=0.6,
            )
        )
        d.add(
            String(
                width_pt / 2.0,
                3.0,
                "0 findings recorded by executed checks",
                fontName="Helvetica",
                fontSize=7,
                fillColor=colors.HexColor("#067647"),
                textAnchor="middle",
            )
        )
        return d

    x = 0.0
    for idx, sev in enumerate(order):
        cnt = max(0, int(counts.get(sev, 0)))
        if cnt == 0:
            continue
        seg_w = (width_pt - x) if idx == len(order) - 1 else (width_pt * (cnt / total))
        # Ensure remaining positive segments get remaining width accurately
        remaining_after = sum(max(0, int(counts.get(k, 0))) for k in order[idx + 1 :])
        if remaining_after == 0:
            seg_w = max(0.0, width_pt - x)
        fg_color, _, _ = SEVERITY_PALETTE[sev]
        d.add(Rect(x, 0, max(1.0, seg_w), height_pt, fillColor=fg_color, strokeColor=PAPER_WHITE, strokeWidth=0.5))
        x += seg_w

    d.add(Rect(0, 0, width_pt, height_pt, fillColor=None, strokeColor=BORDER_HAIRLINE, strokeWidth=0.6))
    return d


def build_score_bar_drawing(
    score: Optional[float],
    status: str,
    width_pt: float = 82.0,
    height_pt: float = 7.0,
) -> Drawing:
    """Render a vector progress bar for category score (0-100) or muted empty track."""
    d = Drawing(width_pt, height_pt)
    d.add(
        Rect(
            0,
            0,
            width_pt,
            height_pt,
            rx=2,
            ry=2,
            fillColor=colors.HexColor("#EFECE6"),
            strokeColor=BORDER_HAIRLINE,
            strokeWidth=0.5,
        )
    )
    if status != "scored" or not isinstance(score, (int, float)):
        d.add(
            Line(
                2,
                height_pt / 2.0,
                width_pt - 2,
                height_pt / 2.0,
                strokeColor=INK_MUTED,
                strokeWidth=0.5,
                strokeDashArray=[2, 2],
            )
        )
        return d

    clamped = max(0.0, min(100.0, float(score)))
    fill_w = width_pt * (clamped / 100.0)
    if clamped >= 85.0:
        fill = colors.HexColor("#067647")
    elif clamped >= 65.0:
        fill = colors.HexColor("#C4782B")
    else:
        fill = colors.HexColor("#B42318")

    if fill_w > 0.5:
        d.add(Rect(0, 0, fill_w, height_pt, rx=1.5, ry=1.5, fillColor=fill, strokeColor=None))
    return d
