# Website Audit — Design Brief, Typographic Diagnosis & 3 Redesign Directions

**Date:** 2026-12-19  
**Scope:** Frontend ONLY (`apps/web/**`) — Phase 1 (Zero code edits applied)  
**Companion Preview:** [direction_specimens.html](file:///d:/PROJECTS/WEB%20AUDIT/audit_artifacts/direction_specimens.html) · [direction_specimens_preview.png](file:///d:/PROJECTS/WEB%20AUDIT/audit_artifacts/handbook_audit/direction_specimens_preview.png)  
**Companion Audit:** [UIUX_HANDBOOK_AUDIT.md](file:///d:/PROJECTS/WEB%20AUDIT/UIUX_HANDBOOK_AUDIT.md)  
**Reference:** *Professional UI/UX Design Engineering Handbook* (Dec 2026 Ed. 1.0, Ch. 2, Ch. 8–10, Ch. 12, Ch. 28.1, Ch. 30.1) — *practice reference, not a formal IEEE standard or certification.*

---

## 1. One-Page Design Brief (§28.1)

| Field | Specification |
|---|---|
| **Product / feature** | *Website Audit* web console (`apps/web`, Next.js 15 App Router, 54 routes): multi-tenant security & quality auditing SaaS with bounded public scans, domain-verified deep audits, redacted evidence, governance workflows, and frozen SHA-256 PDF reports. |
| **Problem** | Current UI feels anonymous/AI-template-shaped (generic pure-black `#0B0B0D` + cobalt `#4B83F2` clone), suffers poor Windows typography rendering (`Geist` / `Geist Mono` overuse at 11–14px), fails WCAG 2.2 AA contrast on every route (`#6E727D` at `3.96:1–4.09:1`), contains trust/consent defects (preselected scan authorization, inverted "Risk Score" label, fake sparkline, hidden GST on `/pricing`), and hides 13 silent API failures behind `.catch(() => {})`. |
| **Primary user / context** | 1. **AppSec / Full-Stack Engineers** triaging findings, inspecting HTTP headers/diffs, and requesting retests (desktop 1280–1920px, occasionally mobile on-call).<br>2. **Agencies & Security Leads** managing multi-tenant client projects, billing (`₹` / GSTIN), and sharing frozen PDF / `/shared/[token]` reports with non-technical executives.<br>3. **First-time Website Owners** landing from search/links to run a safe public audit without security jargon. |
| **Job / task** | Verify ownership of a domain → run bounded non-destructive checks → understand *honestly* what was tested vs. `Not tested` → fix root causes using reproducible redacted evidence → prove remediation via retest → deliver a trustworthy signed report. |
| **Current workaround** | Users must ignore broken/inverted labels ("Risk score 68/100" when higher = better), manually mentally add 18% GST from `/pricing` to `/billing`, hunt through `Settings` to reach orphaned `/dashboard/team`, and rely on console DevTools when silent `.catch(() => {})` calls hide network faults. |
| **Business outcome** | Increase trust and comprehension on first-time scan launch, reduce confusion in report sharing & billing, accelerate finding triage, and establish an unmistakable, defensible brand identity for *Website Audit*. |
| **Success signals** | Zero WCAG 2.2 AA contrast/target-size defects; zero preselected consent boxes; zero fabricated charts; clear separation between Posture Index & Coverage; 100% semantic token adoption replacing 2,156 hardcoded hex literals; real human usability tests post-redesign (`REQUIRES HUMAN TEST`). |
| **Constraints** | Frontend ONLY (`apps/web/**`); preserve existing `/api/v1/*` API contracts; zero backend/DB/worker edits; Next.js 15 + React 19 + Tailwind CSS + `next/font/google` (OFL fonts only unless commercial license supplied); must render crisply on Windows DirectWrite/ClearType and macOS; support `₹` INR formatting and optional Tamil (`ta`) script fallback. |
| **Assumptions** | Users prefer legible, high-trust evidence inspection over dark "hacker terminal" aesthetics. Primary desktop users operate on Windows/macOS Chromium at 100–125% DPI. *(Validate via real human preference + task tests post-Phase 1.)* |
| **Risks (§2.4)** | **Usability** (inverted score label, hidden launch button), **Accessibility** (universal `#6E727D` contrast fail, missing `aria-describedby`), **Trust/Safety** (preselected auth checkbox, fake sparkline, hidden GST, hardcoded `"Veridian"` leaks), **Technical** (API envelope mismatch crashing `scan/[id]` & `findings/[id]` to 500), **Operational** (orphaned `/dashboard/team`, internal `/workers` exposed to tenants), **Adoption** (switching from dark to light theme requires deliberate rationale & user sign-off). |
| **Decisions needed** | Product owner (you) selects **Direction 1, 2, or 3** (or deliberate hybrid) and approves Phase 2 execution order before any `apps/web` edits begin. |

---

## 2. Diagnosis: Why the Current Typography & Visual System Fail

*Evidence basis: `Evidence-based practice` (Ch. 9.3–9.5, Ch. 30.1) + `Normative requirement` (WCAG 2.2 AA 1.4.3).*

1. **Windows DirectWrite / ClearType Rendering Fatigue:** Captured live in `dashboard_1440.png`, `findings_1440.png`, and `pricing_1440.png`. At 11px–14px on Windows Chromium, `Geist` (weight 400) renders thin, slightly chalky stems, while `Geist Mono` renders boxy, harsh, wide-set numerals (`₹14,900`, `68 / 100`) reminiscent of a thermal receipt printer.
2. **Severe Monospace Overuse (`367` `font-mono` occurrences, `60` `.micro` tags):** Dates (`12/18/2026`), table headers, sidebar group labels (`CORE`, `TRIAGE & PROOF`), plan specs (`150 scans/mo · 2 workers`), and button meta are all forced into tiny monospace. When *everything* is monospace, genuine technical artifacts (URLs, CSP headers, SHA-256 digests, diffs) lose visual signal.
3. **Sub-AA Secondary Ink Across Every Route:** `--ink-slate: #6E727D` measures **3.96:1** on `#0F1013` and **4.09:1** on `#0B0B0D` — failing WCAG 2.2 AA `4.5:1` for normal text on **32/32 audited routes** (`dashboard`, `findings`, `landing`, `pricing`, `analytics`, `billing`, etc.).
4. **Arbitrary, Fragmented Scale (`1,668` arbitrary `[Xpx]` values):** `10.5px`, `11px`, `11.5px`, `12px`, `12.5px`, `13px`, `13.5px`, `14px`, `14.5px`, `15px` coexist with no clear typographic step ratio, collapsing visual hierarchy.
5. **Template-Shaped Anonymous Visual Identity:** Pure `#0B0B0D` black + `#4B83F2` cobalt + `#F4F4F6` white button + `inset 0 1px 0 rgba(255,255,255,0.06)` specular borders + generic rounded-square checkmark logo (`brand-mark.tsx`) is an unmistakable Vercel/Linear clone that communicates zero domain specificity for *Website Audit*.
6. **Hardcoded Token Bypass (`2,156` hex literals across `87` files):** `tailwind.config.ts` uses appearance names (`canvas`, `rail`, `chalk`, `cobalt`) instead of semantic roles (`surface.canvas`, `text.primary`, `action.primary`), and components ignore even those tokens.
7. **Poor Report & Client-Share Legibility:** Pitch-black `#0B0B0D` suits neither executive reading nor printed/frozen PDFs (`/shared/[token]`, `/dashboard/reports`).

---

## 3. Section 9.5 Font Evaluation Matrix

| Candidate Family | Role | Brand Fit (Security Audit) | 12–16px Legibility & Windows Hinting | Tabular Numerals & Symbols (`₹`, `—`, `→`) | Weights Available | License (`next/font/google`) | Tamil Fallback |
|---|---|---|---|---|---|---|---|
| **`Geist` + `Geist Mono`** *(Current)* | UI + Mono | Generic AI/Vercel clone | Weak–Fair (thin stems at 11–13px on Windows) | Boxy `₹` in mono; poor editorial warmth | 400–600 loaded | SIL OFL | None (falls back to system) |
| **`Newsreader`** *(Dir 1 Display)* | Editorial Display / Report Titles | **Excellent** — gravitas, archival authority | Optical-size tuned (`opsz 6..72`); best at 22–44px | Crisp punctuation & figures | 400–600 + Italic | SIL OFL | Pair with `Noto Sans Tamil` |
| **`IBM Plex Sans`** *(Dir 1 UI)* | UI, Body, Tables, Forms | **Excellent** — engineered technical clarity | **Outstanding** Windows DirectWrite hinting | Clean `₹`, native `tnum`, clear `0`/`O`, `1`/`l` | 400, 500, 600, 700 | SIL OFL | Pair with `Noto Sans Tamil` |
| **`IBM Plex Mono`** *(Dir 1 Code)* | Evidence, Diffs, Rule IDs, SHA-256 | **Excellent** — harmonious x-height with Plex Sans | Crisp, readable at 12–13px | Dotted zero, clean `[]`, `-`, `+`, `:` | 400, 500 | SIL OFL | N/A (code/ASCII) |
| **`Source Sans 3`** *(Dir 2 UI)* | Display + UI + Tables | Strong — calm humanist instrument | **Excellent** across DPIs | Clean `₹`, true `tabular-nums`, balanced curves | 400–700 | SIL OFL | Pair with `Noto Sans Tamil` |
| **`Source Code Pro`** *(Dir 2 Code)* | Evidence, Diffs, Rule IDs | Strong — natural companion to Source Sans 3 | Clear horizontal rhythm | Unambiguous `0`/`O`, `1`/`l`/`I` | 400, 500 | SIL OFL | N/A (code/ASCII) |
| **`Plus Jakarta Sans`** *(Dir 3 UI)* | Display + UI + Dense Tables | Good — sharp Swiss-modern SaaS feel *(note: previously removed in legacy commit)* | Crisp modern geometric proportions | Clean `₹`, supports `tabular-nums` | 400–700 | SIL OFL | Pair with `Noto Sans Tamil` |
| **`JetBrains Mono`** *(Dir 3 Code)* | Evidence, Diffs, Rule IDs | Strong — high engineer familiarity | Crisp tall x-height; disable ligatures (`font-variant-ligatures: none`) for literal diff accuracy | Slashed zero, sharp brackets | 400, 500 | SIL OFL | N/A (code/ASCII) |

> **Licensing note (`REQUIRES HUMAN TEST` / legal counsel):** All proposed Google Fonts (`Newsreader`, `IBM Plex Sans`, `IBM Plex Mono`, `Source Sans 3`, `Source Code Pro`, `Plus Jakarta Sans`, `JetBrains Mono`, `Noto Sans Tamil`) are listed under SIL Open Font License 1.1; confirm exact license text in your commercial distribution review before release.

---

## 4. Three Genuinely Distinct Redesign Directions

> Open [direction_specimens.html](file:///d:/PROJECTS/WEB%20AUDIT/audit_artifacts/direction_specimens.html) in your browser to interact with and compare all 3 directions side-by-side against the current baseline.

---

### Direction 1 — **Forensic Editorial Dossier** *(High-Craft Light / Archival Paper)* — **RECOMMENDED**

* **Design Thesis (§30.1):** *"Website Audit should feel like a signed, print-grade forensic engineering dossier—warm archival paper, crisp editorial typography, and hairline ink rules—so security proof, risk trade-offs, and client reports command immediate executive and engineering trust."*
* **Why Recommended:** It completely breaks the generic dark AI/Vercel mold, transforms `/shared/[token]`, `/dashboard/reports`, `/pricing`, and `/` into authoritative documents clients actually trust reading and printing, dramatically improves reading stamina and contrast on Windows displays, and makes **dark recessed code/evidence diff wells** pop unmistakably as *captured proof* against light paper!
* **Font Pairing:** `Newsreader` (Display / Page H1 / Report Covers, 400–600) + `IBM Plex Sans` (UI / Body / Tables / Forms, 400–700) + `IBM Plex Mono` (URLs, Rule IDs, SHA-256, HTTP headers, Diffs ONLY, 400–500) + `Noto Sans Tamil` fallback.
* **Semantic Color Tokens (Project Target — Light Mode Primary; WCAG 2.2 AA checked):**

| Token | Hex | Pair / Surface | Contrast |
|---|---|---|---|
| `surface.canvas` | `#F6F4EF` | Warm alabaster paper backdrop | — |
| `surface.sheet` | `#FFFFFF` | Primary document/table sheet | — |
| `surface.rail` | `#ECEAE3` | Sidebar / chrome / subtle headers | — |
| `surface.code` | `#181B1F` | Recessed dark ink well (diffs/logs ONLY) | — |
| `border.subtle` | `#D9D4C8` | Hairline rules & table dividers | — |
| `border.strong` | `#8F887B` | Interactive control borders (≥ 3:1 non-text) | ~3.3:1 on `#FFF` |
| `text.primary` | `#171614` | Primary ink on `#F6F4EF` / `#FFFFFF` | **16.5:1 / 18.1:1** |
| `text.secondary` | `#4B463F` | Supporting copy on `#F6F4EF` / `#FFFFFF` | **8.4:1 / 9.2:1** |
| `text.muted` | `#5F5A51` | Meta / timestamps on `#F6F4EF` / `#FFFFFF` | **6.1:1 / 6.7:1** |
| `action.primary` | `#0F4C4C` | Deep Oxford Teal primary CTA & links (`#FFF` text) | **9.7:1** |
| `status.critical` | `#9E1C1C` / `#FDF2F2` | Critical severity (with ◆ diamond glyph) | **6.9:1** |
| `status.high` | `#9A4D06` / `#FEF4EA` | High severity (with ▲ triangle glyph) | **5.5:1** |
| `status.medium` | `#7A5B00` / `#FCF6E3` | Medium severity (with ■ square glyph) | **5.7:1** |
| `status.verified` | `#145B3A` / `#ECF7F1` | Confirmed / Verified (with ✓ check glyph) | **7.7:1** |
| `status.untested` | `#4B463F` (dashed `#8F887B`) | Not tested (never styled as passed) | **8.4:1** |

* **Layout Signature (Differentiated Per Archetype):**
  * **Marketing (`/`):** Broadsheet asymmetric hero featuring a crisp white **Audit Dossier Cover specimen** (stamped sample disclosure, single primary CTA + quiet secondary link) and numbered editorial rows.
  * **Overview (`/dashboard`):** Briefing Ledger with top hairline Posture Index + Coverage bar (zero 4-box soup), real trend sparkline (or honest "Need ≥ 2 compatible runs" empty state), and tight triage list.
  * **Findings (`/dashboard/findings`):** High-density archival table on `#FFFFFF` with 3px left severity bars, shape glyphs, and a split-sheet or slide-over dark-ink evidence diff inspector.
  * **Reports & Guest Share (`/shared/[token]`):** Native print-grade signed dossier layout (`@media print` faithful) with watermark header, immutable SHA-256 stamp, and collapsible evidence blocks.
  * **Pricing & Billing:** Open ledger comparison with explicit **"ex-GST / +18% GST total shown inline"** pricing.
* **Motion & Iconography:** Unified `lucide-react` 1.5px stroke icons (no mixed ad-hoc SVGs); custom minimalist geometric BrandMark (folded dossier sheet + hairline inspection rule, not a generic check-in-box). Restrained ink-fade / slide transitions (`120–180ms cubic-bezier(0.2, 0, 0, 1)`), zero glowing shimmers, strict `prefers-reduced-motion` support.
* **Trade-offs:** Biggest visual shift from current Obsidian dark mode — requires checking any embedded screenshots/charts and designing optional dark-mode toggle later (Phase 3+) if night-shift engineers request it.

---

### Direction 2 — **Warm Graphite Instrument** *(Tactile Mid-Dark Engineering Workbench)*

* **Design Thesis (§30.1):** *"Website Audit should feel like a calibrated lab instrument—warm charcoal anodized surfaces, tactile tonal separation, and copper-amber precision accents—supporting long low-light security triage sessions without pitch-black halation."*
* **Font Pairing:** `Source Sans 3` (Display + UI + Tables, 400–700) + `Source Code Pro` (Evidence, Diffs, Rule IDs, 400–500) + `Noto Sans Tamil` fallback.
* **Key Semantic Tokens (Project Target — Dark Mode):**
  * `surface.canvas`: `#171614` · `surface.rail`: `#1D1C19` · `surface.sheet`: `#21201C` · `surface.code`: `#11100E`
  * `border.subtle`: `#36332D` · `border.strong`: `#6E675A` *(≥ 3:1 non-text check required against `#21201C`)*
  * `text.primary`: `#F2EFE9` (**15.7:1**) · `text.secondary`: `#C5BFB3` (**9.8:1**) · `text.muted`: `#A39D91` (**6.6:1**)
  * `action.primary`: `#E2944B` copper-amber (`#171614` ink, **7.3:1**) — zero generic cobalt!
  * `status.critical`: `#FF948E` · `status.verified`: `#6AD2BA` · `status.high`: `#F0A854`
* **Layout Signature:** Persistent horizontal master-detail workbench panes for Findings & Scans, ruler-ticked pipeline progress rail, zero specular white glow borders, subtle warm tonal layering.
* **Trade-offs:** Preserves dark-mode comfort for engineers who prefer dark consoles, **but** guest share links & frozen PDFs (`/shared/[token]`, `/reports`) still read/print worse on dark charcoal unless rendered in a separate light dossier theme.

---

### Direction 3 — **Swiss Slate Technical** *(Cool Daylight Precision Grid)*

* **Design Thesis (§30.1):** *"Website Audit should feel like a Swiss railway timetable for AppSec—cool architectural slate whites, razor-clean hairline grids, sharp 2px radii, and decisive royal-navy action accents—maximizing scanning speed across large multi-tenant data tables."*
* **Font Pairing:** `Plus Jakarta Sans` (Display + UI + Tables, 400–700) + `JetBrains Mono` (`font-variant-ligatures: none`, Evidence/Diffs/IDs, 400–500) + `Noto Sans Tamil` fallback.
* **Key Semantic Tokens (Project Target — Light Mode):**
  * `surface.canvas`: `#F4F6F9` · `surface.rail`: `#E9EEF4` · `surface.sheet`: `#FFFFFF` · `surface.code`: `#0F172A`
  * `border.subtle`: `#CBD5E1` · `border.strong`: `#64748B`
  * `text.primary`: `#0F172A` (**17.8:1**) · `text.secondary`: `#334155` (**10.3:1**) · `text.muted`: `#475569` (**7.5:1**)
  * `action.primary`: `#1E40AF` royal navy (`#FFFFFF` ink, **8.7:1**)
  * `status.critical`: `#B91C1C` · `status.verified`: `#047857`
* **Layout Signature:** Exposed hairline 12-column grids, crisp sticky table headers, sharp `2px` architectural corners, zero drop shadows, high-density keyboard-first triage console.
* **Trade-offs:** Ultra-fast operational feel, **but** cooler/more sterile than Direction 1 and borrows slightly closer to mainstream enterprise light SaaS (plus `Plus Jakarta Sans` was previously used/removed in an older iteration).

---

## 5. Side-by-Side Comparison

| Criterion | Direction 1: Editorial Dossier ⭐ | Direction 2: Warm Graphite | Direction 3: Swiss Slate |
|---|---|---|---|
| **Anti-Template Distinctiveness** | **Highest** (editorial serif + archival paper + dark proof wells) | High (warm charcoal + copper lab aesthetic) | Medium-High (Swiss grid precision) |
| **Windows Readability (12–16px)** | **Best** (`IBM Plex Sans` hinting is benchmark-grade) | Very Good (`Source Sans 3`) | Very Good (`Plus Jakarta Sans`) |
| **Report / PDF / Guest Share Fit** | **Seamless** (native print-ready dossier) | Weak (needs separate light print theme) | Good |
| **Dense Table Scanning** | Strong (`IBM Plex Sans` tabular nums) | Strong | **Fastest** (sharp 2px grid) |
| **Low-Light Session Comfort** | Moderate (bright daylight paper) | **Best** | Moderate |
| **Recommended Use** | **Primary identity** (optional dark mode later) | If you strongly prefer dark-only | If you want crisp modern SaaS light |

> **Recommendation:** Adopt **Direction 1 — Forensic Editorial Dossier** (`Newsreader` + `IBM Plex Sans` + `IBM Plex Mono`) with dark `#181B1F` recessed evidence diff wells. You can also mix cleanly (e.g., Direction 1 layout + Direction 3 `JetBrains Mono`, or Direction 1 light reports + Direction 2 dark console). **Please confirm your preferred direction before Phase 2 edits begin.**
