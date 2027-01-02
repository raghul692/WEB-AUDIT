"""Multi-page Light Paper Archival Dossier PDF generator (ReportLab Platypus)."""

from __future__ import annotations

import hashlib
import io
from typing import Any, Dict, List
from urllib.parse import urlparse

from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

from .charts import (
    build_brand_mark_drawing,
    build_score_bar_drawing,
    build_severity_bar_drawing,
)
from .components import build_finding_card, dark_table_style, format_category_label, make_pill, section_heading
from .snapshot import CATEGORY_META, ENGINE_METADATA, SEVERITY_ORDER, format_utc_pair
from .theme import (
    BORDER_HAIRLINE,
    BORDER_STRONG,
    CONTENT_WIDTH,
    GRAPHITE_DARK,
    INK_MUTED,
    INK_PRIMARY,
    INK_SECONDARY,
    MARGIN_BOTTOM,
    MARGIN_TOP,
    MARGIN_X,
    PAGE_HEIGHT,
    PAGE_SIZE,
    PAGE_WIDTH,
    PANEL_SUBTLE,
    PAPER_WHITE,
    SEVERITY_PALETTE,
    STATUS_PALETTE,
    build_styles,
    ensure_fonts_registered,
    pdf_escape,
    resolve_brand_accent,
    sanitize_pdf_text,
)


class NumberedCanvas(canvas.Canvas):
    """Two-pass canvas that renders accurate 'Page X of Y' footers on body pages (2+)."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._saved_page_states: List[Dict[str, Any]] = []

    def showPage(self) -> None:
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        total_pages = len(self._saved_page_states)
        sans, _, _ = ensure_fonts_registered()
        for state in self._saved_page_states:
            self.__dict__.update(state)
            if self._pageNumber >= 2:
                self.saveState()
                self.setFont(sans, 7.5)
                self.setFillColor(INK_MUTED)
                self.drawRightString(
                    PAGE_WIDTH - MARGIN_X,
                    12.5 * mm,
                    f"Page {self._pageNumber} of {total_pages}",
                )
                self.restoreState()
            super().showPage()
        super().save()


def _short_id(raw: object) -> str:
    s = str(raw or "").strip()
    return s[:8] if s else "N/A"


def _extract_host(snapshot: Dict[str, Any]) -> str:
    host = str(snapshot.get("canonical_host") or snapshot.get("target_domain") or "").strip()
    if host:
        return host
    parsed = urlparse(str(snapshot.get("target_url") or ""))
    return parsed.netloc or str(snapshot.get("target_url") or "target")


def _severity_counts(findings: List[Dict[str, Any]]) -> Dict[str, int]:
    counts = {k: 0 for k in ("critical", "high", "medium", "low", "informational")}
    for f in findings:
        sev = str(f.get("severity") or "informational").lower()
        if sev in counts:
            counts[sev] += 1
        else:
            counts["informational"] += 1
    return counts


def _draw_cover_chrome(
    canv: canvas.Canvas,
    doc: BaseDocTemplate,
    accent_color: colors.Color,
) -> None:
    canv.saveState()
    canv.setFillColor(GRAPHITE_DARK)
    canv.rect(0, PAGE_HEIGHT - 8.5 * mm, PAGE_WIDTH, 8.5 * mm, stroke=0, fill=1)
    canv.setFillColor(accent_color)
    canv.rect(0, PAGE_HEIGHT - 9.3 * mm, PAGE_WIDTH, 0.8 * mm, stroke=0, fill=1)
    canv.restoreState()


def _draw_body_chrome(
    canv: canvas.Canvas,
    doc: BaseDocTemplate,
    brand_name: str,
    target_host: str,
    run_short: str,
    report_short: str,
    accent_color: colors.Color,
) -> None:
    sans, sans_bold, _ = ensure_fonts_registered()
    canv.saveState()

    # Running Header
    header_y = PAGE_HEIGHT - 13.0 * mm
    canv.setFont(sans_bold, 7.5)
    canv.setFillColor(INK_PRIMARY)
    canv.drawString(MARGIN_X, header_y, sanitize_pdf_text(f"{brand_name} — Technical Audit Report"))

    canv.setFont(sans, 7.5)
    canv.setFillColor(INK_MUTED)
    canv.drawRightString(
        PAGE_WIDTH - MARGIN_X,
        header_y,
        sanitize_pdf_text(f"{target_host}  ·  Run {run_short}"),
    )

    rule_y = PAGE_HEIGHT - 15.5 * mm
    canv.setStrokeColor(BORDER_HAIRLINE)
    canv.setLineWidth(0.6)
    canv.line(MARGIN_X, rule_y, PAGE_WIDTH - MARGIN_X, rule_y)
    canv.setStrokeColor(accent_color)
    canv.setLineWidth(1.2)
    canv.line(MARGIN_X, rule_y, MARGIN_X + 26 * mm, rule_y)

    # Running Footer (Page X of Y drawn by NumberedCanvas)
    footer_rule_y = 16.5 * mm
    canv.setStrokeColor(BORDER_HAIRLINE)
    canv.setLineWidth(0.6)
    canv.line(MARGIN_X, footer_rule_y, PAGE_WIDTH - MARGIN_X, footer_rule_y)

    canv.setFont(sans, 7.3)
    canv.setFillColor(INK_MUTED)
    canv.drawString(
        MARGIN_X,
        12.5 * mm,
        "Point-in-time bounded audit  ·  Not a security certification",
    )
    canv.drawCentredString(
        PAGE_WIDTH / 2.0 + 8 * mm,
        12.5 * mm,
        sanitize_pdf_text(f"Report {report_short}"),
    )
    canv.restoreState()


def _build_cover_page(
    snapshot: Dict[str, Any],
    styles: Dict[str, Any],
    accent_color: colors.Color,
    brand_name: str,
    readable_utc: str,
    iso_utc: str,
) -> List[Any]:
    story: List[Any] = [Spacer(1, 6)]

    # Brand lockup
    mark = build_brand_mark_drawing(accent_color, size=24.0)
    brand_row = Table(
        [[mark, Paragraph(pdf_escape(brand_name), styles["brand_name"])]],
        colWidths=[28, CONTENT_WIDTH - 28],
    )
    brand_row.setStyle(
        TableStyle(
            [
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )
    story.append(brand_row)
    story.append(Spacer(1, 14))

    mode = str(snapshot.get("mode") or "public").lower()
    eyebrow = (
        "AUTHORIZED DEEP TECHNICAL AUDIT" if mode == "deep" else "BOUNDED PASSIVE TECHNICAL AUDIT"
    )
    story.append(Paragraph(eyebrow, styles["eyebrow"]))
    story.append(Paragraph("Website Audit Report", styles["cover_title"]))
    story.append(
        Paragraph(
            "Archival technical posture dossier generated from an immutable PostgreSQL scan snapshot.",
            styles["cover_subtitle"],
        )
    )
    story.append(Spacer(1, 12))

    # Target URL block
    target_url = str(snapshot.get("target_url") or "N/A")
    project_name = str(snapshot.get("project_name") or "").strip()
    workspace_name = str(snapshot.get("workspace_name") or "").strip()
    context_parts = [p for p in (workspace_name, project_name) if p]
    target_lines = [
        Paragraph("TARGET UNDER ASSESSMENT", styles["kpi_label"]),
        Spacer(1, 2),
        Paragraph(f"<font name='Courier'><b>{pdf_escape(target_url, mono=True)}</b></font>", styles["body_bold"]),
    ]
    if context_parts:
        target_lines.append(Spacer(1, 2))
        target_lines.append(Paragraph(pdf_escape(" · ".join(context_parts)), styles["small"]))

    target_box = Table([[target_lines]], colWidths=[CONTENT_WIDTH])
    target_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PANEL_SUBTLE),
                ("BOX", (0, 0), (-1, -1), 0.7, BORDER_HAIRLINE),
                ("LINEBEFORE", (0, 0), (0, -1), 2.5, accent_color),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story.append(target_box)
    story.append(Spacer(1, 12))

    # Dual Hero KPI Box
    score = snapshot.get("risk_score")
    cov = snapshot.get("coverage_pct")
    comp_cnt = int(snapshot.get("completed_applicable") or 0)
    plan_cnt = int(snapshot.get("planned_applicable") or 0)

    if isinstance(score, (int, float)):
        score_val_para = Paragraph(f"{score:.2f} <font size='11' color='#5F5A52'>/ 100</font>", styles["kpi_value"])
        score_hint = "Weighted risk-burden posture index (higher is healthier)."
    else:
        score_val_para = Paragraph("<font color='#B42318'>Not scored</font>", styles["kpi_value"])
        if isinstance(cov, (int, float)) and cov < 50.0:
            score_hint = "Withheld: coverage below 50% or critical TLS failure blocked inspection."
        else:
            score_hint = "Withheld: insufficient applicable evidence for composite index."

    if isinstance(cov, (int, float)):
        cov_val_para = Paragraph(f"{cov:.2f}%", styles["kpi_value"])
        cov_hint = (
            f"{comp_cnt} of {plan_cnt} applicable checks completed."
            if plan_cnt > 0
            else "Measured applicable check coverage."
        )
    else:
        cov_val_para = Paragraph("<font color='#5F5A52'>N/A</font>", styles["kpi_value"])
        cov_hint = "No applicable automated checks recorded."

    kpi_col_w = (CONTENT_WIDTH - 8) / 2.0
    left_kpi = Table(
        [
            [Paragraph("MEASURED POSTURE SCORE", styles["kpi_label"])],
            [score_val_para],
            [Paragraph(pdf_escape(score_hint), styles["small"])],
        ],
        colWidths=[kpi_col_w - 16],
    )
    right_kpi = Table(
        [
            [Paragraph("INDEPENDENT CHECK COVERAGE", styles["kpi_label"])],
            [cov_val_para],
            [Paragraph(pdf_escape(cov_hint), styles["small"])],
        ],
        colWidths=[kpi_col_w - 16],
    )
    for sub in (left_kpi, right_kpi):
        sub.setStyle(
            TableStyle(
                [
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 1),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                ]
            )
        )

    hero_grid = Table([[left_kpi, "", right_kpi]], colWidths=[kpi_col_w, 8, kpi_col_w])
    hero_grid.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, 0), PAPER_WHITE),
                ("BACKGROUND", (2, 0), (2, 0), PAPER_WHITE),
                ("BOX", (0, 0), (0, 0), 0.75, BORDER_STRONG),
                ("BOX", (2, 0), (2, 0), 0.75, BORDER_STRONG),
                ("LINEABOVE", (0, 0), (0, 0), 2.2, GRAPHITE_DARK),
                ("LINEABOVE", (2, 0), (2, 0), 2.2, accent_color),
                ("TOPPADDING", (0, 0), (-1, -1), 9),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
                ("LEFTPADDING", (0, 0), (0, 0), 8),
                ("RIGHTPADDING", (0, 0), (0, 0), 8),
                ("LEFTPADDING", (2, 0), (2, 0), 8),
                ("RIGHTPADDING", (2, 0), (2, 0), 8),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(hero_grid)
    story.append(Spacer(1, 12))

    # 2-Column Metadata Grid
    findings = snapshot.get("findings") or []
    report_id = str(snapshot.get("report_id") or "Legacy Snapshot")
    scan_run_id = str(snapshot.get("scan_run_id") or "N/A")
    mode_label = "Deep Authorized Audit" if mode == "deep" else "Public Passive Audit"
    state_label = str(snapshot.get("state") or "completed").replace("_", " ").title()
    formula_v = f"v{snapshot.get('formula_version') or '1.0.0'}"
    assets_count = str(snapshot.get("assets_count") if snapshot.get("assets_count") is not None else 0)
    rep_ver = snapshot.get("report_version")
    report_id_disp = f"{report_id} (v{rep_ver})" if rep_ver else report_id

    def _meta_pair(lbl: str, val: str, *, mono: bool = False) -> List[Any]:
        style = styles["mono_compact"] if mono else styles["table_cell"]
        return [
            Paragraph(pdf_escape(lbl), styles["card_label"]),
            Paragraph(pdf_escape(val, mono=mono), style),
        ]

    meta_rows = [
        _meta_pair("Report ID", report_id_disp, mono=True) + _meta_pair("Scan Run ID", scan_run_id, mono=True),
        _meta_pair("Audit Mode", mode_label) + _meta_pair("Scan State", state_label),
        _meta_pair("Generated (UTC)", f"{readable_utc}\n({iso_utc})") + _meta_pair("Scoring Formula", formula_v),
        _meta_pair("Assets Discovered", assets_count) + _meta_pair("Total Findings", str(len(findings))),
    ]
    w_lbl = CONTENT_WIDTH * 0.145
    w_val = CONTENT_WIDTH * 0.355
    meta_tbl = Table(meta_rows, colWidths=[w_lbl, w_val, w_lbl, w_val])
    meta_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), PANEL_SUBTLE),
                ("BACKGROUND", (2, 0), (2, -1), PANEL_SUBTLE),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_HAIRLINE),
                ("TOPPADDING", (0, 0), (-1, -1), 5.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(meta_tbl)
    story.append(Spacer(1, 16))

    # Bottom disclaimer callout
    custom_footer = str((snapshot.get("brand_profile") or {}).get("footer_disclaimer") or "").strip()
    disclaimer_text = (
        "<b>Confidential — Point-in-Time Technical Assessment:</b> Observations in this dossier reflect bounded "
        "automated checks executed against externally reachable endpoints at scan time. This report is an "
        "engineering diagnostic aid and does not constitute a compliance certification (SOC 2, ISO 27001, PCI-DSS) "
        "or guarantee future security."
    )
    if custom_footer:
        disclaimer_text += f"<br/><br/><i>{pdf_escape(custom_footer[:500])}</i>"

    disc_box = Table([[Paragraph(disclaimer_text, styles["small"])]], colWidths=[CONTENT_WIDTH])
    disc_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PANEL_SUBTLE),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER_HAIRLINE),
                ("LINEBEFORE", (0, 0), (0, -1), 2.5, GRAPHITE_DARK),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story.append(disc_box)
    story.append(NextPageTemplate("body"))
    story.append(PageBreak())
    return story


def _deterministic_summary_prose(
    snapshot: Dict[str, Any],
    counts: Dict[str, int],
    findings: List[Dict[str, Any]],
) -> str:
    host = _extract_host(snapshot)
    state = str(snapshot.get("state") or "completed").replace("_", " ")
    score = snapshot.get("risk_score")
    cov = snapshot.get("coverage_pct")
    assets = int(snapshot.get("assets_count") or 0)
    total = len(findings)

    parts = [f"Bounded automated inspection of <b>{pdf_escape(host)}</b> finished with state <b>{pdf_escape(state)}</b>"]
    if assets > 0:
        parts[0] += f" across {assets} discovered asset(s)."
    else:
        parts[0] += "."

    if isinstance(score, (int, float)) and isinstance(cov, (int, float)):
        parts.append(
            f"The composite posture index is <b>{score:.2f} / 100</b> at <b>{cov:.2f}%</b> independent check coverage."
        )
    elif isinstance(cov, (int, float)):
        parts.append(
            f"Composite posture scoring was withheld (<b>Not scored</b>) at <b>{cov:.2f}%</b> check coverage due to "
            "incomplete category evidence or critical transport/TLS blocking."
        )
    else:
        parts.append("Composite posture scoring and coverage percentages were not available for this snapshot.")

    if total == 0:
        parts.append("Executed checks recorded 0 active findings within the bounded scan scope.")
    else:
        non_zero = [
            f"{counts[k]} {k}"
            for k in ("critical", "high", "medium", "low", "informational")
            if counts[k] > 0
        ]
        parts.append(f"A total of <b>{total}</b> finding(s) were recorded ({', '.join(non_zero)}).")
    return " ".join(parts)


def _build_category_scorecard(
    snapshot: Dict[str, Any],
    styles: Dict[str, Any],
) -> List[Any]:
    cat_scores = snapshot.get("category_scores") or {}
    if not isinstance(cat_scores, dict) or not cat_scores:
        return [
            Paragraph("Category Scorecard", styles["h2"]),
            Paragraph(
                "Per-category score breakdown was not recorded in this legacy snapshot.",
                styles["small_italic"],
            ),
            Spacer(1, 6),
        ]

    rows: List[List[Any]] = [
        [
            Paragraph("Category", styles["table_header"]),
            Paragraph("Weight", styles["table_header"]),
            Paragraph("Score", styles["table_header"]),
            Paragraph("Posture Bar", styles["table_header"]),
            Paragraph("Coverage", styles["table_header"]),
            Paragraph("Status", styles["table_header"]),
        ]
    ]
    for key, label, weight_pct in CATEGORY_META:
        entry = cat_scores.get(key)
        if not isinstance(entry, dict):
            entry = {"score": None, "status": "not_applicable", "coverage_pct": None}
        status = str(entry.get("status") or "not_applicable").lower()
        score_val = entry.get("score")
        cov_val = entry.get("coverage_pct")
        comp = entry.get("completed_applicable")
        plan = entry.get("planned_applicable")

        score_str = f"{float(score_val):.1f}" if isinstance(score_val, (int, float)) else "N/A"
        if isinstance(cov_val, (int, float)) and isinstance(plan, int) and plan > 0:
            cov_str = f"{float(cov_val):.0f}% ({comp}/{plan})"
        elif isinstance(cov_val, (int, float)):
            cov_str = f"{float(cov_val):.0f}%"
        else:
            cov_str = "N/A"

        status_label = {
            "scored": "Scored",
            "insufficient_evidence": "Insufficient",
            "not_applicable": "N/A",
        }.get(status, status.replace("_", " ").title())
        status_palette = STATUS_PALETTE.get(
            "passed" if status == "scored" else status,
            STATUS_PALETTE["not_tested"],
        )

        rows.append(
            [
                Paragraph(pdf_escape(label), styles["table_cell"]),
                Paragraph(f"{weight_pct}%", styles["table_cell_right"]),
                Paragraph(score_str, styles["table_cell_right"]),
                build_score_bar_drawing(score_val if isinstance(score_val, (int, float)) else None, status, width_pt=72.0),
                Paragraph(cov_str, styles["table_cell_muted"]),
                make_pill(status_label, status_palette, styles, width_pt=62.0),
            ]
        )

    col_w = [
        CONTENT_WIDTH * 0.25,
        CONTENT_WIDTH * 0.09,
        CONTENT_WIDTH * 0.10,
        CONTENT_WIDTH * 0.18,
        CONTENT_WIDTH * 0.20,
        CONTENT_WIDTH * 0.18,
    ]
    tbl = Table(rows, colWidths=col_w, repeatRows=1)
    tbl.setStyle(dark_table_style())
    return [Paragraph("Category Scorecard", styles["h2"]), tbl, Spacer(1, 8)]


def _cwv_threshold_pill(metric: str, val: Any, styles: Dict[str, Any]) -> Any:
    if not isinstance(val, (int, float)):
        return make_pill("Not measured", STATUS_PALETTE["not_tested"], styles, width_pt=68)
    thresholds = {
        "ttfb": (800.0, 1800.0),
        "fcp": (1800.0, 3000.0),
        "lcp": (2500.0, 4000.0),
        "cls": (0.1, 0.25),
        "tbt": (200.0, 600.0),
    }
    good_max, ni_max = thresholds[metric]
    if float(val) <= good_max:
        return make_pill("Good", STATUS_PALETTE["good"], styles, width_pt=68)
    if float(val) <= ni_max:
        return make_pill("Needs Impr.", STATUS_PALETTE["needs_improvement"], styles, width_pt=68)
    return make_pill("Poor", STATUS_PALETTE["poor"], styles, width_pt=68)


def _build_telemetry_panel(
    snapshot: Dict[str, Any],
    styles: Dict[str, Any],
) -> List[Any]:
    cwv = snapshot.get("cwv_telemetry") or {}
    axe = snapshot.get("axe_telemetry") or {}
    if not cwv and not axe:
        return []

    items: List[Any] = [Paragraph("Core Web Vitals & Accessibility Telemetry", styles["h2"])]

    # CWV Table
    if cwv.get("available"):
        cwv_rows = [
            [
                Paragraph("Metric (Chromium Lab PerformanceObserver)", styles["table_header"]),
                Paragraph("Measured Value", styles["table_header"]),
                Paragraph("Good Threshold", styles["table_header"]),
                Paragraph("Assessment", styles["table_header"]),
            ],
            [
                Paragraph("Time to First Byte (TTFB)", styles["table_cell"]),
                Paragraph(f"{cwv['ttfb_ms']} ms" if cwv.get("ttfb_ms") is not None else "N/A", styles["table_cell"]),
                Paragraph("<= 800 ms", styles["table_cell_muted"]),
                _cwv_threshold_pill("ttfb", cwv.get("ttfb_ms"), styles),
            ],
            [
                Paragraph("First Contentful Paint (FCP)", styles["table_cell"]),
                Paragraph(f"{cwv['fcp_ms']} ms" if cwv.get("fcp_ms") is not None else "N/A", styles["table_cell"]),
                Paragraph("<= 1800 ms", styles["table_cell_muted"]),
                _cwv_threshold_pill("fcp", cwv.get("fcp_ms"), styles),
            ],
            [
                Paragraph("Largest Contentful Paint (LCP)", styles["table_cell"]),
                Paragraph(f"{cwv['lcp_ms']} ms" if cwv.get("lcp_ms") is not None else "N/A", styles["table_cell"]),
                Paragraph("<= 2500 ms", styles["table_cell_muted"]),
                _cwv_threshold_pill("lcp", cwv.get("lcp_ms"), styles),
            ],
            [
                Paragraph("Cumulative Layout Shift (CLS)", styles["table_cell"]),
                Paragraph(f"{cwv['cls']}" if cwv.get("cls") is not None else "N/A", styles["table_cell"]),
                Paragraph("<= 0.1", styles["table_cell_muted"]),
                _cwv_threshold_pill("cls", cwv.get("cls"), styles),
            ],
            [
                Paragraph("Total Blocking Time (TBT)", styles["table_cell"]),
                Paragraph(
                    f"{cwv['tbt_ms']} ms ({cwv.get('long_task_count', 0)} long tasks)"
                    if cwv.get("tbt_ms") is not None
                    else "N/A",
                    styles["table_cell"],
                ),
                Paragraph("<= 200 ms", styles["table_cell_muted"]),
                _cwv_threshold_pill("tbt", cwv.get("tbt_ms"), styles),
            ],
        ]
        cwv_tbl = Table(
            cwv_rows,
            colWidths=[CONTENT_WIDTH * 0.42, CONTENT_WIDTH * 0.22, CONTENT_WIDTH * 0.18, CONTENT_WIDTH * 0.18],
            repeatRows=1,
        )
        cwv_tbl.setStyle(dark_table_style())
        items.append(cwv_tbl)
    else:
        eng_st = str(cwv.get("engine_state") or "not_tested").replace("_", " ")
        err = str(cwv.get("engine_error") or "").strip()
        msg = f"<b>Chromium Lab Core Web Vitals (PerformanceObserver):</b> Not measured (lighthouse engine state: {pdf_escape(eng_st)})."
        if err:
            msg += f" Reason: <font name='Courier'>{pdf_escape(err[:180], mono=True)}</font>"
        cwv_box = Table([[Paragraph(msg, styles["small"])]], colWidths=[CONTENT_WIDTH])
        cwv_box.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), PANEL_SUBTLE),
                    ("BOX", (0, 0), (-1, -1), 0.5, BORDER_HAIRLINE),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ]
            )
        )
        items.append(cwv_box)

    items.append(Spacer(1, 6))

    # axe-core Accessibility panel
    if axe.get("available"):
        ver = pdf_escape(axe.get("axe_core_version") or "4.14.1")
        viol = int(axe.get("violations_count") or 0)
        nodes = int(axe.get("nodes_count") or 0)
        passes = axe.get("passes_count")
        passes_str = str(passes) if passes is not None else "Not reported"
        axe_msg = (
            f"<b>Automated Accessibility (axe-core v{ver}):</b> "
            f"<b>{viol}</b> rule violation(s) across <b>{nodes}</b> DOM node(s) · "
            f"<b>{passes_str}</b> rule pass(es). "
            "<i>Note: Automated WCAG 2.0/2.1 A & AA checks do not establish full WCAG 2.2 manual conformance.</i>"
        )
    elif str(axe.get("engine_state") or "").lower() in ("completed", "passed"):
        axe_msg = (
            "<b>Automated Accessibility (axe-core):</b> Completed with <b>0</b> rule violations detected "
            "(rule pass count not separately recorded when 0 violations occur). "
            "<i>Manual keyboard and screen-reader testing remains required for WCAG 2.2 conformance.</i>"
        )
    else:
        eng_st = str(axe.get("engine_state") or "not_tested").replace("_", " ")
        err = str(axe.get("engine_error") or "").strip()
        axe_msg = f"<b>Automated Accessibility (axe-core):</b> Not tested (engine state: {pdf_escape(eng_st)})."
        if err:
            axe_msg += f" Reason: <font name='Courier'>{pdf_escape(err[:180], mono=True)}</font>"

    axe_box = Table([[Paragraph(axe_msg, styles["small"])]], colWidths=[CONTENT_WIDTH])
    axe_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PANEL_SUBTLE),
                ("BOX", (0, 0), (-1, -1), 0.5, BORDER_HAIRLINE),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    items.append(axe_box)
    items.append(Spacer(1, 8))
    return items


def _build_executive_summary(
    snapshot: Dict[str, Any],
    styles: Dict[str, Any],
    accent_color: colors.Color,
    findings: List[Dict[str, Any]],
) -> List[Any]:
    story: List[Any] = section_heading("Section 01", "Executive Summary & Telemetry Snapshot", styles, accent_color)
    counts = _severity_counts(findings)
    story.append(Paragraph(_deterministic_summary_prose(snapshot, counts, findings), styles["body"]))
    story.append(Spacer(1, 8))

    # 5-box Severity Strip
    labels = [
        ("critical", "CRITICAL"),
        ("high", "HIGH"),
        ("medium", "MEDIUM"),
        ("low", "LOW"),
        ("informational", "INFO"),
    ]
    strip_cells = []
    for key, lbl in labels:
        fg, bg, border = SEVERITY_PALETTE[key]
        tile_style = ParagraphStyle(f"KpiTile_{key}", parent=styles["kpi_value_sm"], textColor=fg)
        lbl_style = ParagraphStyle(f"KpiTileLbl_{key}", parent=styles["kpi_label"], alignment=1, textColor=fg)
        sub = Table(
            [
                [Paragraph(lbl, lbl_style)],
                [Paragraph(str(counts[key]), tile_style)],
            ],
            colWidths=[(CONTENT_WIDTH - 16) / 5.0 - 4],
        )
        sub.setStyle(
            TableStyle(
                [
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 1),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
                ]
            )
        )
        strip_cells.append((sub, bg, border))

    w_tile = (CONTENT_WIDTH - 16) / 5.0
    strip_row = [strip_cells[0][0], "", strip_cells[1][0], "", strip_cells[2][0], "", strip_cells[3][0], "", strip_cells[4][0]]
    strip_tbl = Table([strip_row], colWidths=[w_tile, 4, w_tile, 4, w_tile, 4, w_tile, 4, w_tile])
    strip_style_cmds = [
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 2),
        ("RIGHTPADDING", (0, 0), (-1, -1), 2),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]
    for i, (_, bg, border) in enumerate(strip_cells):
        col = i * 2
        strip_style_cmds.append(("BACKGROUND", (col, 0), (col, 0), bg))
        strip_style_cmds.append(("BOX", (col, 0), (col, 0), 0.7, border))
    strip_tbl.setStyle(TableStyle(strip_style_cmds))

    story.append(strip_tbl)
    story.append(Spacer(1, 5))
    story.append(build_severity_bar_drawing(counts, CONTENT_WIDTH, height_pt=11.0))
    story.append(Spacer(1, 10))

    story.extend(_build_category_scorecard(snapshot, styles))
    story.extend(_build_telemetry_panel(snapshot, styles))
    return story


def _build_scope_and_engines(
    snapshot: Dict[str, Any],
    styles: Dict[str, Any],
    accent_color: colors.Color,
) -> List[Any]:
    story: List[Any] = section_heading("Section 02", "Scope, Methodology & Engine Execution Matrix", styles, accent_color)

    prof = snapshot.get("profile_snapshot") or {}
    bounds_parts = []
    if prof.get("max_pages") is not None:
        bounds_parts.append(f"max_pages={prof['max_pages']}")
    if prof.get("max_depth") is not None:
        bounds_parts.append(f"max_depth={prof['max_depth']}")
    if prof.get("max_requests") is not None:
        bounds_parts.append(f"max_requests={prof['max_requests']}")
    bounds_parts.append("robots.txt respected")
    bounds_parts.append("SSRF egress guardrails active")

    scope_hash = str(snapshot.get("scope_hash") or "N/A")
    scope_rows = [
        [Paragraph("Canonical Target", styles["card_label"]), Paragraph(f"<font name='Courier'>{pdf_escape(snapshot.get('target_url', 'N/A'), mono=True)}</font>", styles["table_cell"])],
        [Paragraph("Scan Profile & Mode", styles["card_label"]), Paragraph(pdf_escape(f"{prof.get('profile_name', 'public-standard')} ({snapshot.get('mode', 'public')})"), styles["table_cell"])],
        [Paragraph("Execution Bounds", styles["card_label"]), Paragraph(pdf_escape(" · ".join(bounds_parts)), styles["table_cell"])],
        [Paragraph("Crawl Results", styles["card_label"]), Paragraph(pdf_escape(f"Assets discovered: {snapshot.get('assets_count', 0)}"), styles["table_cell"])],
        [Paragraph("Scope Snapshot Hash", styles["card_label"]), Paragraph(pdf_escape(scope_hash, mono=True), styles["mono"])],
    ]
    scope_tbl = Table(scope_rows, colWidths=[CONTENT_WIDTH * 0.26, CONTENT_WIDTH * 0.74])
    scope_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), PANEL_SUBTLE),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_HAIRLINE),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(scope_tbl)
    story.append(Spacer(1, 10))
    story.append(Paragraph("Engine Execution Matrix", styles["h2"]))

    engine_jobs = list(snapshot.get("engine_jobs") or [])
    if not engine_jobs and isinstance(snapshot.get("engine_versions"), dict) and snapshot["engine_versions"]:
        for eng, ver in sorted(snapshot["engine_versions"].items()):
            label, cat = ENGINE_METADATA.get(eng, (eng, "security"))
            engine_jobs.append(
                {
                    "engine": eng,
                    "label": label,
                    "category": cat,
                    "version": ver,
                    "state": "completed",
                    "outcome": "Recorded",
                    "findings_count": None,
                    "duration_seconds": None,
                }
            )

    if engine_jobs:
        eng_rows: List[List[Any]] = [
            [
                Paragraph("Engine", styles["table_header"]),
                Paragraph("Category", styles["table_header"]),
                Paragraph("Status", styles["table_header"]),
                Paragraph("Outcome", styles["table_header"]),
                Paragraph("Findings", styles["table_header"]),
                Paragraph("Duration", styles["table_header"]),
            ]
        ]
        for job in engine_jobs:
            eng_name = str(job.get("engine") or "")
            label = str(job.get("label") or ENGINE_METADATA.get(eng_name, (eng_name, "security"))[0])
            cat = format_category_label(job.get("category") or "security")
            st = str(job.get("state") or "not_tested").lower()
            outcome = str(job.get("outcome") or st.replace("_", " ").title())
            cnt = job.get("findings_count")
            dur = job.get("duration_seconds")

            outcome_lower = outcome.lower()
            if outcome_lower == "passed":
                out_pill = make_pill("Passed", STATUS_PALETTE["passed"], styles, width_pt=66)
            elif "finding" in outcome_lower:
                out_pill = make_pill("Findings", STATUS_PALETTE["needs_improvement"], styles, width_pt=66)
            elif st in ("failed",):
                out_pill = make_pill("Failed", STATUS_PALETTE["failed"], styles, width_pt=66)
            elif st == "not_applicable":
                out_pill = make_pill("N/A", STATUS_PALETTE["not_applicable"], styles, width_pt=66)
            else:
                out_pill = make_pill(outcome[:14], STATUS_PALETTE["not_tested"], styles, width_pt=66)

            eng_rows.append(
                [
                    Paragraph(f"<b>{pdf_escape(eng_name)}</b><br/><font size='7' color='#5F5A52'>{pdf_escape(label)}</font>", styles["table_cell"]),
                    Paragraph(pdf_escape(cat), styles["table_cell_muted"]),
                    Paragraph(pdf_escape(st.replace("_", " ")), styles["table_cell"]),
                    out_pill,
                    Paragraph(str(cnt) if cnt is not None else "—", styles["table_cell_right"]),
                    Paragraph(f"{dur:.2f}s" if isinstance(dur, (int, float)) else "—", styles["table_cell_right"]),
                ]
            )

        eng_tbl = Table(
            eng_rows,
            colWidths=[
                CONTENT_WIDTH * 0.30,
                CONTENT_WIDTH * 0.14,
                CONTENT_WIDTH * 0.14,
                CONTENT_WIDTH * 0.18,
                CONTENT_WIDTH * 0.11,
                CONTENT_WIDTH * 0.13,
            ],
            repeatRows=1,
        )
        eng_tbl.setStyle(dark_table_style())
        story.append(eng_tbl)
    else:
        story.append(
            Paragraph(
                "Per-engine execution telemetry was not recorded in this legacy snapshot.",
                styles["small_italic"],
            )
        )

    story.append(Spacer(1, 5))
    story.append(
        Paragraph(
            "Note: Optional active or authenticated deep-audit modules (Nuclei CLI templates, Git source review, "
            "cloud/IaC export analysis, DB catalog metadata) remain inactive unless explicitly enabled and authorized.",
            styles["small_italic"],
        )
    )
    story.append(Spacer(1, 10))
    return story


def _build_findings_section(
    findings: List[Dict[str, Any]],
    styles: Dict[str, Any],
    accent_color: colors.Color,
) -> List[Any]:
    story: List[Any] = [PageBreak()]
    story.extend(section_heading("Section 03", "Normalized Findings & Remediation Guidance", styles, accent_color))

    if not findings:
        clean_box = Table(
            [
                [
                    Paragraph(
                        "<b>No findings recorded by executed checks.</b><br/>"
                        "All completed passive checks for this scan returned zero active issues. "
                        "This reflects bounded automated observations only and is not a guarantee of zero vulnerabilities.",
                        styles["body"],
                    )
                ]
            ],
            colWidths=[CONTENT_WIDTH],
        )
        fg, bg, border = STATUS_PALETTE["passed"]
        clean_box.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), bg),
                    ("BOX", (0, 0), (-1, -1), 0.7, border),
                    ("LINEBEFORE", (0, 0), (0, -1), 3.0, fg),
                    ("TOPPADDING", (0, 0), (-1, -1), 9),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
                    ("LEFTPADDING", (0, 0), (-1, -1), 10),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ]
            )
        )
        story.append(clean_box)
        story.append(Spacer(1, 10))
        return story

    sorted_findings = sorted(
        findings,
        key=lambda f: (
            SEVERITY_ORDER.get(str(f.get("severity") or "informational").lower(), 9),
            str(f.get("rule_id") or ""),
            str(f.get("affected_asset") or ""),
        ),
    )

    story.append(Paragraph("Findings Summary Index", styles["h2"]))
    idx_rows: List[List[Any]] = [
        [
            Paragraph("#", styles["table_header"]),
            Paragraph("Rule ID", styles["table_header"]),
            Paragraph("Severity", styles["table_header"]),
            Paragraph("Verification", styles["table_header"]),
            Paragraph("Confidence", styles["table_header"]),
            Paragraph("Title", styles["table_header"]),
        ]
    ]
    for i, f in enumerate(sorted_findings, start=1):
        sev = str(f.get("severity") or "informational").lower()
        ver = str(f.get("verification") or "not_tested").lower()
        conf = str(f.get("confidence") or "medium").lower()
        idx_rows.append(
            [
                Paragraph(str(i), styles["table_cell_muted"]),
                Paragraph(pdf_escape(f.get("rule_id", ""), mono=True), styles["mono_compact"]),
                make_pill("INFO" if sev == "informational" else sev.upper(), SEVERITY_PALETTE.get(sev, SEVERITY_PALETTE["informational"]), styles, width_pt=50),
                Paragraph(pdf_escape(ver.replace("_", " ")), styles["table_cell"]),
                Paragraph(pdf_escape(conf), styles["table_cell"]),
                Paragraph(pdf_escape(f.get("title", "")), styles["table_cell"]),
            ]
        )

    idx_tbl = Table(
        idx_rows,
        colWidths=[
            9 * mm,
            34 * mm,
            21 * mm,
            24.5 * mm,
            23.5 * mm,
            CONTENT_WIDTH - (9 + 34 + 21 + 24.5 + 23.5) * mm,
        ],
        repeatRows=1,
    )
    idx_tbl.setStyle(dark_table_style())
    story.append(idx_tbl)
    if len(sorted_findings) > 5:
        story.append(PageBreak())
    else:
        story.append(Spacer(1, 12))

    story.append(Paragraph("Detailed Remediation Cards", styles["h2"]))
    for i, f in enumerate(sorted_findings, start=1):
        story.append(build_finding_card(i, f, styles))

    return story


def _build_appendices(
    snapshot: Dict[str, Any],
    styles: Dict[str, Any],
    accent_color: colors.Color,
    readable_utc: str,
    iso_utc: str,
) -> List[Any]:
    story: List[Any] = [PageBreak()]
    story.extend(section_heading("Section 04", "Appendices — Methodology, Limitations & Integrity", styles, accent_color))

    # Appendix A
    story.append(Paragraph("Appendix A — Scoring Formula & Coverage Definitions", styles["h2"]))
    formula_v = pdf_escape(snapshot.get("formula_version") or "1.0.0")
    story.append(
        Paragraph(
            f"<b>Scoring Formula v{formula_v}:</b> Each applicable category score is computed as "
            "<i>S<sub>k</sub> = 100 * (1 - min(1, B<sub>k</sub> / B<sub>max,k</sub>))</i>, where active burden "
            "<i>B<sub>k</sub></i> sums severity weight * confidence factor * verification factor across open findings "
            "(closed dispositions—resolved, false positive, accepted risk—are excluded). "
            "<b>Independent Coverage</b> is computed separately as <i>C = 100 * completed_applicable / planned_applicable</i> "
            "(excluding only <i>not_applicable</i>). When overall coverage falls below 50% or a confirmed critical TLS failure "
            "blocks transport inspection, the composite score is withheld as <b>Not scored</b>.",
            styles["body"],
        )
    )
    story.append(Spacer(1, 4))
    story.append(
        Paragraph(
            "<b>Verification & Confidence Badges:</b> <i>Confirmed</i> (1.0x) indicates direct deterministic observation; "
            "<i>Likely</i> (0.7x) indicates strong heuristic evidence; <i>Potential</i> (0.4x) requires human validation; "
            "<i>Not tested</i> (0.0x) marks checks blocked by transport/runtime limits. Confidence (High / Medium / Low) "
            "reflects signal specificity.",
            styles["small"],
        )
    )
    story.append(Spacer(1, 8))

    # Appendix B
    story.append(Paragraph("Appendix B — Scope Limitations & Honest Claims", styles["h2"]))
    limitations = [
        "External passive observation only: public URL scans cannot inspect private source code, server configs, or database RLS policies.",
        "Point-in-time snapshot: findings reflect target responses during the bounded scan window and cannot guarantee future security or uptime.",
        "False positives & negatives: automated rules may misclassify edge cases or miss business-logic flaws requiring human review.",
        "Accessibility caveat: automated offline axe-core observations do not establish full WCAG 2.2 AA conformance; manual keyboard and screen-reader audits are required.",
        "Performance caveat: Chromium Lab Core Web Vitals (PerformanceObserver) vary with network/origin load and differ from real-user CrUX field p75 telemetry.",
    ]
    lim_rows = [[Paragraph(f"&#8226; &nbsp;{pdf_escape(item)}", styles["small"])] for item in limitations]
    lim_tbl = Table(lim_rows, colWidths=[CONTENT_WIDTH])
    lim_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PANEL_SUBTLE),
                ("BOX", (0, 0), (-1, -1), 0.5, BORDER_HAIRLINE),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(lim_tbl)
    story.append(Spacer(1, 8))

    # Appendix C
    story.append(Paragraph("Appendix C — Report Integrity & Verification", styles["h2"]))
    report_id = str(snapshot.get("report_id") or "Legacy Snapshot")
    scan_run_id = str(snapshot.get("scan_run_id") or "N/A")
    scope_hash = str(snapshot.get("scope_hash") or "N/A")
    verify_text = (
        f"<b>Report ID:</b> <font name='Courier'>{pdf_escape(report_id, mono=True)}</font><br/>"
        f"<b>Scan Run ID:</b> <font name='Courier'>{pdf_escape(scan_run_id, mono=True)}</font><br/>"
        f"<b>Scope Hash:</b> <font name='Courier'>{pdf_escape(scope_hash, mono=True)}</font><br/>"
        f"<b>Generated At (UTC):</b> <font name='Courier'>{pdf_escape(f'{readable_utc} ({iso_utc})', mono=True)}</font><br/><br/>"
        "<b>Integrity Verification:</b> A PDF file cannot cryptographically embed its own SHA-256 digest. "
        "Verify byte-level authenticity by computing the SHA-256 checksum of this downloaded file and matching it "
        "against the HTTP <font name='Courier'>X-Report-SHA256</font> response header or the immutable Report Ledger in the Website Audit UI."
    )
    verify_box = Table([[Paragraph(verify_text, styles["small"])]], colWidths=[CONTENT_WIDTH])
    verify_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PAPER_WHITE),
                ("BOX", (0, 0), (-1, -1), 0.75, BORDER_STRONG),
                ("LINEBEFORE", (0, 0), (0, -1), 2.5, accent_color),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story.append(verify_box)
    return story


def generate_frozen_pdf_report(snapshot: Dict[str, Any]) -> tuple[bytes, str]:
    """Render a deterministic, multi-page Light Paper Archival Dossier PDF from a frozen snapshot."""
    buf = io.BytesIO()
    brand = snapshot.get("brand_profile") or {}
    brand_name = str(brand.get("agency_name") or "Website Audit").strip() or "Website Audit"
    accent_color = resolve_brand_accent(brand.get("accent_hex"))
    styles = build_styles(accent_color)

    target_host = _extract_host(snapshot)
    run_short = _short_id(snapshot.get("scan_run_id"))
    report_short = _short_id(snapshot.get("report_id") or snapshot.get("scan_run_id"))
    readable_utc, iso_utc = format_utc_pair(snapshot.get("generated_at"))
    findings = list(snapshot.get("findings") or [])

    doc = BaseDocTemplate(
        buf,
        pagesize=PAGE_SIZE,
        leftMargin=MARGIN_X,
        rightMargin=MARGIN_X,
        topMargin=MARGIN_TOP,
        bottomMargin=MARGIN_BOTTOM,
        title=sanitize_pdf_text(f"{brand_name} — Technical Audit Report ({target_host})"),
        author=sanitize_pdf_text(brand_name),
        subject=sanitize_pdf_text(f"Website Audit Report for {target_host}"),
    )

    cover_frame = Frame(
        MARGIN_X,
        MARGIN_BOTTOM,
        CONTENT_WIDTH,
        PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM,
        id="cover_frame",
        leftPadding=0,
        rightPadding=0,
        topPadding=0,
        bottomPadding=0,
    )
    body_frame = Frame(
        MARGIN_X,
        MARGIN_BOTTOM,
        CONTENT_WIDTH,
        PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM,
        id="body_frame",
        leftPadding=0,
        rightPadding=0,
        topPadding=0,
        bottomPadding=0,
    )

    doc.addPageTemplates(
        [
            PageTemplate(
                id="cover",
                frames=[cover_frame],
                onPage=lambda c, d: _draw_cover_chrome(c, d, accent_color),
            ),
            PageTemplate(
                id="body",
                frames=[body_frame],
                onPage=lambda c, d: _draw_body_chrome(
                    c, d, brand_name, target_host, run_short, report_short, accent_color
                ),
            ),
        ]
    )

    story: List[Any] = []
    story.extend(_build_cover_page(snapshot, styles, accent_color, brand_name, readable_utc, iso_utc))
    story.extend(_build_executive_summary(snapshot, styles, accent_color, findings))
    story.append(PageBreak())
    story.extend(_build_scope_and_engines(snapshot, styles, accent_color))
    story.extend(_build_findings_section(findings, styles, accent_color))
    story.extend(_build_appendices(snapshot, styles, accent_color, readable_utc, iso_utc))

    doc.build(story, canvasmaker=NumberedCanvas)
    pdf_bytes = buf.getvalue()
    sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    return pdf_bytes, sha256
