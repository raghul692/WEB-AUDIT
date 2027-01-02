"""Reusable Platypus flowables, semantic pills, and KeepTogether finding cards."""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional, Tuple

from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import KeepTogether, Paragraph, Spacer, Table, TableStyle

from workers.base.sanitizer import EvidenceSanitizer

from .theme import (
    BORDER_HAIRLINE,
    CODE_WELL_BG,
    CONTENT_WIDTH,
    GRAPHITE_DARK,
    INK_MUTED,
    INK_PRIMARY,
    INK_SECONDARY,
    PANEL_SUBTLE,
    PAPER_WHITE,
    SEVERITY_PALETTE,
    STATUS_PALETTE,
    pdf_escape,
)

_CARD_SANITIZER = EvidenceSanitizer(strict_mode=True)


def make_pill(
    label: str,
    palette_entry: Tuple[colors.Color, colors.Color, colors.Color],
    styles: Dict[str, ParagraphStyle],
    *,
    width_pt: Optional[float] = None,
) -> Table:
    """Create a compact bordered semantic pill Table suitable for inline or cell placement."""
    fg, bg, border = palette_entry
    pill_style = ParagraphStyle(
        f"Pill_{id(palette_entry)}_{label[:8]}",
        parent=styles["pill"],
        textColor=fg,
    )
    tbl = Table(
        [[Paragraph(pdf_escape(label), pill_style)]],
        colWidths=[width_pt] if width_pt else None,
    )
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), bg),
                ("BOX", (0, 0), (-1, -1), 0.6, border),
                ("TOPPADDING", (0, 0), (-1, -1), 2.0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2.0),
                ("LEFTPADDING", (0, 0), (-1, -1), 5.0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5.0),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )
    return tbl


def section_heading(
    kicker: str,
    title: str,
    styles: Dict[str, ParagraphStyle],
    accent_color: colors.Color,
) -> List[Any]:
    """Return an atomic section header (kicker + title + hairline rule) that never orphans."""
    rule = Table([[""]], colWidths=[CONTENT_WIDTH], rowHeights=[1.5])
    rule.setStyle(
        TableStyle(
            [
                ("LINEABOVE", (0, 0), (-1, -1), 0.75, BORDER_HAIRLINE),
                ("LINEABOVE", (0, 0), (0, 0), 1.4, accent_color),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
            ]
        )
    )
    return [
        KeepTogether(
            [
                Paragraph(pdf_escape(kicker.upper()), styles["section_kicker"]),
                Paragraph(pdf_escape(title), styles["h1"]),
                rule,
                Spacer(1, 6),
            ]
        )
    ]


def bound_prose(text: str, max_chars: int = 700) -> str:
    """Clamp prose cleanly without breaking words abruptly."""
    clean = (text or "").strip()
    if len(clean) <= max_chars:
        return clean
    return clean[: max_chars - 44].rstrip() + " ... [truncated; full text in web app]"


def format_bounded_evidence(
    evidence: Any,
    *,
    max_lines: int = 16,
    max_chars: int = 950,
) -> str:
    """Re-sanitize and pretty-format evidence JSON with strict line/char print bounds."""
    if not evidence:
        return ""
    redacted = _CARD_SANITIZER.redact_json(evidence)
    raw_text = json.dumps(redacted, indent=2, sort_keys=True, ensure_ascii=False, default=str)
    sanitized_text = _CARD_SANITIZER.sanitize(raw_text.encode("utf-8")).data.decode("utf-8")

    lines = sanitized_text.splitlines()
    truncated = False
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        truncated = True
    joined = "\n".join(lines)
    if len(joined) > max_chars:
        joined = joined[:max_chars].rstrip()
        truncated = True
    if truncated:
        joined += "\n... [truncated for PDF display; full sanitized evidence in web app]"
    return joined


def _severity_label(severity: str) -> str:
    s = (severity or "informational").lower()
    return "INFO" if s == "informational" else s.upper()


def _verification_label(verification: str) -> str:
    return (verification or "not_tested").replace("_", " ").title()


def _confidence_label(confidence: str) -> str:
    return f"{(confidence or 'medium').title()} Conf."


_CATEGORY_DISPLAY: Dict[str, str] = {
    "security": "Security",
    "reliability": "Reliability",
    "performance": "Performance",
    "accessibility": "Accessibility",
    "seo": "SEO",
    "frontend_ux": "Frontend UX",
    "api": "API",
    "privacy": "Privacy",
    "discovery": "Discovery",
}


def format_category_label(raw: object) -> str:
    key = str(raw or "general").strip().lower()
    return _CATEGORY_DISPLAY.get(key, key.replace("_", " ").title())


def _build_card_header_block(
    idx: int,
    finding: Dict[str, Any],
    styles: Dict[str, ParagraphStyle],
) -> Table:
    """Build the finding card header row with rule ID, full title, and semantic pills."""
    sev = str(finding.get("severity") or "informational").lower()
    ver = str(finding.get("verification") or "not_tested").lower()
    conf = str(finding.get("confidence") or "medium").lower()
    rule_id = str(finding.get("rule_id") or "RULE")
    title = str(finding.get("title") or "Untitled observation")
    category = format_category_label(finding.get("category"))
    ev_source = str(finding.get("evidence_source") or "public_observation").replace("_", " ").title()

    inner_w = CONTENT_WIDTH - 4.0 - 16.0  # minus left stripe & cell padding
    sev_pill = make_pill(_severity_label(sev), SEVERITY_PALETTE.get(sev, SEVERITY_PALETTE["informational"]), styles)
    ver_pill = make_pill(_verification_label(ver), STATUS_PALETTE.get(ver, STATUS_PALETTE["not_tested"]), styles)
    conf_pill = make_pill(
        _confidence_label(conf),
        (INK_SECONDARY, PANEL_SUBTLE, BORDER_HAIRLINE),
        styles,
    )

    pills_row = Table(
        [[sev_pill, ver_pill, conf_pill, Paragraph(pdf_escape(f"{category} · {ev_source}"), styles["small"])]],
        colWidths=[54, 72, 74, max(60.0, inner_w - 200)],
    )
    pills_row.setStyle(
        TableStyle(
            [
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )

    meta_line = Paragraph(
        f"<b>#{idx}</b> &nbsp;·&nbsp; <font name='Courier'><b>{pdf_escape(rule_id, mono=True)}</b></font>",
        styles["small"],
    )
    title_para = Paragraph(pdf_escape(title), styles["card_title"])

    header_tbl = Table([[meta_line], [title_para], [pills_row]], colWidths=[inner_w])
    header_tbl.setStyle(
        TableStyle(
            [
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 1),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ]
        )
    )
    return header_tbl


def _build_remediation_text(finding: Dict[str, Any]) -> str:
    rec = str(finding.get("recommendation") or "").strip()
    guidance = finding.get("remediation_guidance")
    if isinstance(guidance, dict):
        steps = guidance.get("steps") or guidance.get("actions")
        if isinstance(steps, list) and steps:
            joined = " ".join(f"({i + 1}) {str(s).strip()}" for i, s in enumerate(steps[:4]))
            rec = f"{rec} {joined}".strip() if rec else joined
    return rec


def build_finding_card(
    idx: int,
    finding: Dict[str, Any],
    styles: Dict[str, ParagraphStyle],
) -> Any:
    """Build a bordered Light Paper remediation card safe from KeepTogether LayoutErrors."""
    sev = str(finding.get("severity") or "informational").lower()
    stripe_color, _, _ = SEVERITY_PALETTE.get(sev, SEVERITY_PALETTE["informational"])
    inner_w = CONTENT_WIDTH - 4.0 - 16.0

    body_rows: List[List[Any]] = [[_build_card_header_block(idx, finding, styles)]]

    desc = bound_prose(str(finding.get("description") or ""), max_chars=650)
    if desc:
        body_rows.append([Paragraph("IMPACT / WHAT WAS OBSERVED", styles["card_label"])])
        body_rows.append([Paragraph(pdf_escape(desc), styles["body"])])

    asset = bound_prose(str(finding.get("affected_asset") or ""), max_chars=300)
    location = bound_prose(str(finding.get("location_pointer") or ""), max_chars=240)
    selector = bound_prose(str(finding.get("selector") or ""), max_chars=240)
    loc_parts = []
    if asset:
        loc_parts.append(f"<b>Asset:</b> <font name='Courier'>{pdf_escape(asset, mono=True)}</font>")
    if location:
        loc_parts.append(f"<b>Pointer:</b> <font name='Courier'>{pdf_escape(location, mono=True)}</font>")
    if selector and selector not in location:
        loc_parts.append(f"<b>Selector:</b> <font name='Courier'>{pdf_escape(selector, mono=True)}</font>")
    if loc_parts:
        body_rows.append([Paragraph("AFFECTED LOCATION / ASSETS", styles["card_label"])])
        body_rows.append([Paragraph("<br/>".join(loc_parts), styles["small"])])

    evidence_text = format_bounded_evidence(finding.get("evidence_summary"))
    if evidence_text:
        body_rows.append([Paragraph("SANITIZED EVIDENCE", styles["card_label"])])
        escaped_code = pdf_escape(evidence_text, mono=True).replace("\n", "<br/>").replace("  ", "&nbsp;&nbsp;")
        code_box = Table(
            [[Paragraph(escaped_code, styles["mono_code"])]],
            colWidths=[inner_w],
        )
        code_box.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), CODE_WELL_BG),
                    ("BOX", (0, 0), (-1, -1), 0.5, BORDER_HAIRLINE),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        body_rows.append([code_box])

    rec_text = bound_prose(_build_remediation_text(finding), max_chars=600)
    if rec_text:
        body_rows.append([Paragraph("RECOMMENDED REMEDIATION", styles["card_label"])])
        body_rows.append([Paragraph(pdf_escape(rec_text), styles["body"])])

    inner_tbl = Table(body_rows, colWidths=[inner_w])
    inner_tbl.setStyle(
        TableStyle(
            [
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ]
        )
    )

    outer = Table([["", inner_tbl]], colWidths=[4.0, CONTENT_WIDTH - 4.0])
    outer.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, 0), stripe_color),
                ("BACKGROUND", (1, 0), (1, 0), PAPER_WHITE),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER_HAIRLINE),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ("LEFTPADDING", (1, 0), (1, 0), 8),
                ("RIGHTPADDING", (1, 0), (1, 0), 8),
                ("LEFTPADDING", (0, 0), (0, 0), 0),
                ("RIGHTPADDING", (0, 0), (0, 0), 0),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    # Bounded inner prose & evidence keeps each card well under 180mm (< A4 printable frame)
    return KeepTogether([outer, Spacer(1, 7)])


def dark_table_style(header_bg: colors.Color = GRAPHITE_DARK) -> TableStyle:
    """Standard crisp dark-header archival data table style."""
    return TableStyle(
        [
            ("BACKGROUND", (0, 0), (-1, 0), header_bg),
            ("TEXTCOLOR", (0, 0), (-1, 0), PAPER_WHITE),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [PAPER_WHITE, PANEL_SUBTLE]),
            ("GRID", (0, 0), (-1, -1), 0.45, BORDER_HAIRLINE),
            ("LINEBELOW", (0, 0), (-1, 0), 1.0, header_bg),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ]
    )
