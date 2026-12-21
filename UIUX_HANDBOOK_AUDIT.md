# Website Audit (`apps/web`) — Complete UI/UX Handbook Audit Report

**Audit Date:** 2026-12-19  
**Phase:** Phase 2 Complete — Verification & Status Updated (**2026-12-20**; strictly inside `apps/web/**`, zero backend/DB/worker edits)  
**Selected Direction:** Direction 2 — **Warm Graphite Instrument** (`Source Sans 3`, `Source Code Pro`, `Noto Sans Tamil`, warm charcoal `#171614`–`#21201C`, Copper-Amber `#E2944B` accent)  
**After-Verification Evidence:** [audit_artifacts/handbook_audit/after/](file:///d:/PROJECTS/WEB%20AUDIT/audit_artifacts/handbook_audit/after/) · [audit_metrics_after.json](file:///d:/PROJECTS/WEB%20AUDIT/audit_artifacts/handbook_audit/after/audit_metrics_after.json)  
**Scope:** Strictly `apps/web/**` (`104` source files, `54` App Router routes). Zero backend/DB/worker inspection or edits.  
**Methodology Reference:** *Professional UI/UX Design Engineering Handbook* (Dec 2026, Edition 1.0, 72 pages). *Publication status (p. 6 & p. 70): independently prepared, IEEE-inspired practice reference — NOT published by IEEE, NOT a formal standard, and does NOT certify any design or product.*  
**Evidence Directory:** [audit_artifacts/handbook_audit/](file:///d:/PROJECTS/WEB%20AUDIT/audit_artifacts/handbook_audit/) · Live DOM telemetry: [audit_metrics.json](file:///d:/PROJECTS/WEB%20AUDIT/audit_artifacts/handbook_audit/audit_metrics.json)  
**Companion Deliverables:** [DESIGN_THESIS_AND_DIRECTIONS.md](file:///d:/PROJECTS/WEB%20AUDIT/DESIGN_THESIS_AND_DIRECTIONS.md) · [FRONTEND_REDESIGN_PLAN.md](file:///d:/PROJECTS/WEB%20AUDIT/FRONTEND_REDESIGN_PLAN.md) · [direction_specimens.html](file:///d:/PROJECTS/WEB%20AUDIT/audit_artifacts/direction_specimens.html)

---

## Phase 2 Remediation Status Summary (2026-12-20)

| Defect | Original Severity | Phase 2 Status | Proof & Verification |
|---|---|---|---|
| **DEF-01** | Critical | **`FIXED & VERIFIED`** | `command-palette.tsx` no longer POSTs `authorized: true`; routes to `/dashboard/scan-setup?quick_url=...` (tested in `command-palette.test.tsx`). |
| **DEF-02** | Critical | **`FIXED & VERIFIED`** | `dashboard/page.tsx` & `scan-setup/page.tsx` default authorization checkboxes to `false` with dark Warm Graphite styling (tested in `consent-defaults.test.tsx` + `dashboard_1440.png` / `scan_setup_1440.png`). |
| **DEF-03** | Critical | **`FIXED & VERIFIED`** | `lib/api-utils.ts` `normalizeList<T>()` + null-guarded `.mode`/`.state`/`.event_type` + `parseIntegrationsPayload()` fixed all `{ items: [...] }` crashes and silent empties (`0 / 32` 500 boundaries; `scan_detail_1440`, `scans_1440`, `scan_compare_1440`, `finding_detail_1440`, `reports_1440`, `integrations_1440` all render real data). |
| **DEF-04** | High | **`FIXED & VERIFIED`** | WCAG 2.2 AA 1.4.3 contrast failures dropped from **141 → 0 across all 32 routes** (`audit_metrics_after.json`). |
| **DEF-05** | High | **`FIXED & VERIFIED`** | Hardcoded sparkline on `/dashboard` replaced with real computed points (empty note when `< 2` compatible runs); fake `"100%"` on `/workers` replaced with honest `"Ephemeral"` policy copy. |
| **DEF-06** | High | **`FIXED & VERIFIED`** | `"Risk Score"` renamed to **`"Security Posture Index"`** (`0–100 · higher is healthier`) across `ScoreGauge`, `/`, `/dashboard`, `/analytics`, `/demo`, `/shared/[token]`, `/scan/[id]`, `/on-call`; `0` grep hits remain (`RiskScore: 0`). |
| **DEF-07** | High | **`FIXED & VERIFIED`** | `/pricing` removes unsubstantiated `"Most Popular"` badge and shows `+ 18% GST` + GST-inclusive monthly INR totals upfront. |
| **DEF-08** | High | **`FIXED & VERIFIED`** | All 13 single-line `.catch(() => {})` calls replaced with explicit error banners + retry controls (only 1 intentional commented logout catch in `app-shell.tsx:273`). Mutation `catch` blocks added on `findings`, `scan/[id]`, `on-call`. |
| **DEF-09** | High | **`FIXED (LINKS) / PARTIAL (CHECKBOX VISUAL BOX)`** | All 14 `min-h-6` (`21px`) standalone links upgraded to explicit `min-h-[24px]` (`24px` AA min); 5 remaining Playwright hits are `16×16px` `<input type="checkbox">` visual boxes inside full `<label>` click areas. Desktop comfort target (`44px`) remains `[TARGET]` partial on dense controls. |
| **DEF-10** | High | **`FIXED & VERIFIED`** | `0` `"veridian"` / `"veridian.dev"` hits across `apps/web` (including `demo-fixtures.ts` & real `billing`/`onboarding`/`schedules`/`shared/[token]` routes). |
| **DEF-11** | High | **`FIXED & VERIFIED`** | `Input` binds `useId()` + `aria-describedby` (`hint` & `error`, tested in `primitives.test.tsx`); `scope/page.tsx` links all `<label htmlFor>` + `id`. |
| **DEF-12** | Medium | **`FIXED & VERIFIED`** | `CommandPalette` integrates `useDialogFocus` + APG `combobox`/`listbox` + `ArrowDown`/`ArrowUp`/`Enter` + `aria-activedescendant` (tested in `command-palette.test.tsx`). |
| **DEF-13** | Medium | **`FIXED & VERIFIED`** | Confirmation `<Modal>` added before canceling active scans on `scan/[id]/page.tsx` & `on-call/page.tsx`. |
| **DEF-14** | Medium | **`FIXED & VERIFIED`** | `0` `<tr onClick>` handlers remain across entire `apps/web` codebase (single-line & multiline). |
| **DEF-15** | Medium | **`FIXED & VERIFIED`** | `Geist` / `Geist Mono` completely replaced by `Source Sans 3` + `Source Code Pro` + `Noto Sans Tamil` (`0` `Geist` loaded); `font-mono` reduced `367 → 138`; hardcoded hexes `2,156 → 36` (`0` outside tokens/`BrandMark`/Google SVG). |
| **DEF-16** | Medium | **`FIXED & VERIFIED`** | Single primary Copper-Amber CTA on `/`; clickable `<Link>` breadcrumbs mapped to valid routes in `app-shell.tsx`. |
| **DEF-17** | Medium | **`FIXED & VERIFIED`** | `Team & RBAC` surfaced in `Workspace` nav; ops utilities tucked under collapsible `Advanced` group. |
| **DEF-18** | Medium | **`FIXED & VERIFIED`** | `Search… ⌘K` no longer truncates; `findings_390` shows clear mobile horizontal scroll hint; `0` document overflows across `320–1920px` + `200%` zoom. |
| **DEF-19** | Low | **`FIXED & VERIFIED`** | Raw `/api/v1/` leaks removed from customer modals/banners; `formatEngineName` preserves `TLS`/`OWASP`/`GraphQL`; `1 check` pluralization fixed; `on-call` expanded to 2-column desktop with `N/A` & `Completed with warnings`; `pricing` H1 `text-balance`; `scans` bare `v` fixed; `ScoreGauge` `vv2.1` fixed. |
| **DEF-20** | Low | **`FIXED & VERIFIED`** | `AppShell` renders auth-loading skeleton instead of flashing `Sign in` button. |

### Honest Remaining `NOT VERIFIED` / `REQUIRES HUMAN TEST` Items
- Live FastAPI backend, real PostgreSQL RLS, live PDF downloads, and real auth cookie flows (`NOT VERIFIED` — Playwright used mocked `/api/v1/*` fixtures).
- Production field CrUX Core Web Vitals (`LCP ≤ 2.5s`, `INP < 200ms`, `CLS < 0.1` p75) (`NOT VERIFIED`).
- Manual NVDA / VoiceOver / TalkBack screen-reader passes & Windows High Contrast / Forced Colors verification (`REQUIRES HUMAN TEST`).
- Real human usability testing using the 4 neutral scenarios in Module K.3 (`REQUIRES HUMAN TEST`).
- Commercial font-licensing counsel & formal WCAG 2.2 / ISO 9241 conformance (`REQUIRES HUMAN TEST`).

---

## 0. Test Environment & Evidence Integrity Disclosure

- **Mocked vs. Live API:** All `/api/v1/*` calls during Playwright inspection were fulfilled with deterministic mocked JSON fixtures (`mockedApi: true` in `audit_metrics.json`) because only the Next.js frontend dev server (`http://localhost:3000`) was running. **Live backend integration, real auth cookies, real PDF generation, and real scan polling remain `NOT VERIFIED` in this session.**
- **Dev-Mode Artifact Notice:** Next.js 15's floating `N` dev indicator (`bottom-left`) appears in screenshots (e.g. `dashboard_1440.png` overlapping the avatar circle). This is a **dev-only overlay**, NOT logged as a production UI defect.
- **Evidence Level Tags (Handbook p. 6):**
  - `[NORMATIVE]` = Published standard or WCAG 2.2 success criterion (e.g., 1.4.3 Contrast, 2.5.8 Target Size Minimum 24×24px; note **2.4.13 Focus Appearance is AAA, NOT AA**).
  - `[PRACTICE]` = Evidence-based usability heuristic, cognitive walkthrough, or Handbook craft guidance.
  - `[TARGET]` = Project-chosen threshold, token, breakpoint, or 44px touch-comfort target.
- **Honest Verification Boundaries:** Real human usability testing, manual NVDA/VoiceOver/TalkBack screen-reader perception, Windows High Contrast mode, field CrUX Core Web Vitals (`LCP ≤ 2.5s`, `INP < 200ms`, `CLS < 0.1` at p75), formal WCAG 2.2 / ISO 9241 conformance, and commercial font-licensing counsel are **explicitly marked `REQUIRES HUMAN TEST` or `NOT VERIFIED`**.

---

> **Reading Guide (Zero Contradictions):** The **Phase 2 Remediation Status Summary** immediately above reflects the **current post-redesign state (2026-12-20)**. Section 1 and Modules A–N below are preserved verbatim as the **Phase 1 Historical Baseline (2026-12-19, Pre-Redesign)** for traceability and before/after audit proof.

---

## 1. Quantitative Snapshot — Phase 1 Historical Baseline (Pre-Redesign) vs. Phase 2 Final

| Metric | Phase 1 Historical Baseline | Phase 2 Final (Current) | Source |
|---|---|---|---|
| Total files / App Router routes | **104** `.ts/.tsx/.css` files · **54** routes | **106** source files (`+api-utils`, tests) · **54** routes | Static scan |
| Hardcoded hex color literals | **2,156** across **87** files (`shared/[token]`: 67, `findings/[id]`: 65, `dashboard`: 60) | **36** (`0` outside `globals.css`, `brand-mark`, `google-signin-button`) | Static scan |
| Arbitrary pixel values (`[Xpx]`) | **1,668** occurrences | **865** across **65** files (−48.1%) | Static scan |
| `font-mono` / `.micro` occurrences | **367** `font-mono` · **60** `.micro` | **138** `font-mono` · **0** `.micro` | Static scan |
| `bg-[#141519]` / `bg-[#0F1013]` card surfaces | **195** occurrences | **0** (semantic tokens only) | Static scan |
| `backdrop-blur` / `shimmer` | **6** blur · **8** shimmer/pulse | **0** blur · **0** `animate-spin`/`animate-pulse` | Static scan |
| `aria-describedby` / `aria-labelledby` / `useId()` | **0** / **0** / **1** across 104 files | **4** / **6** / **17** | Static scan |
| Clickable `<tr onClick>` / `role="grid"` | **11** clickable rows / **12** `role="grid"` tables | **0** `<tr onClick>` | Static scan |
| Silent swallowed errors (`.catch(() => {})`) | **13** occurrences | **0** single-line (`1` intentional commented logout catch in `app-shell.tsx:273`) | Static scan |
| Hardcoded `"Veridian"` / `"veridian.dev"` leaks | **33** occurrences | **0** | Static scan |
| Raw `/api/v1/` path leaks in UI copy | **3** (`schedules/page.tsx:64`, `domain-revocation-modal.tsx:28,44`) | **0** UI leaks (`api-playground` examples only) | Static scan |
| **Routes failing WCAG 2.2 AA 1.4.3 Contrast** | **32 / 32** audited routes (`#6E727D` = **3.96:1** on `#0F1013`, **4.09:1** on `#0B0B0D`) | **0 / 32** audited routes | Live Playwright DOM |
| **Routes with interactive targets < 24×24px (WCAG 2.5.8)** | **32 / 32** routes (`Sign out` `23×23`, `<select>` `174×20`, `scope` delete `22×22`) | **Links fixed (`min-h-[24px]`); `5` `16×16` checkbox boxes inside full `<label>` click areas** | Live Playwright DOM |
| Horizontal overflow (`320, 390, 768, 1024, 1280, 1440, 1920`) | **0 overflows** on `landing`, `dashboard`, `findings`, `pricing` | **0 overflows** | Live Playwright DOM |
| `200%` zoom reflow (`720×450` simulated) | `overflowX: false` (internal tab clip on `findings_390.png`) | `overflowX: false` (scroll hint added on `findings_390.png`) | Live Playwright DOM |
| `prefers-reduced-motion: reduce` | `matches: true`, `transitionDuration: 0.00001s` (`PASS`) | `matches: true`, `transitionDuration: 0.00001s` (`PASS`) | Live Playwright DOM |
| Console / uncaught page errors (mocked session) | **0** console errors (4 routes hit 500 boundary!) | **1** expected 404 route console msg · **0** page errors · **0** 500 boundaries | Live Playwright |
| Lab Perf Snapshot on `localhost` dev `/` | `CLS: 0`, `DCL: 88ms`, `load: 481ms`, `LCP: 0ms` *(NOT valid LCP; LAB ≠ field CrUX!)* | `NOT VERIFIED` on prod field CrUX | Live Playwright (`LAB ONLY`) |

---

> ### ⚠️ Historical Baseline Section (Modules A–N — Phase 1 Pre-Redesign Findings)
> Everything from Module A through Module N below documents the **original Phase 1 baseline (2026-12-19)** prior to the Warm Graphite Phase 2 redesign. Refer to the **Phase 2 Remediation Status Summary** table at the top of this file for current post-redesign status of every defect.

## Module A — Product Quality, Strategy & Framing (Ch. 1–2, Ch. 23, Ch. 28.1) *(Phase 1 Historical Baseline)*

*See full One-Page Design Brief (§28.1) in [DESIGN_THESIS_AND_DIRECTIONS.md](file:///d:/PROJECTS/WEB%20AUDIT/DESIGN_THESIS_AND_DIRECTIONS.md#1-one-page-design-brief-281).*

### Product Quality Model (§1.2)
| Dimension | Status | Key Evidence |
|---|---|---|
| **Useful** | `PARTIAL` | Core domain workflow (bounded scans, domain proof, orthogonal badges, evidence redaction, frozen PDF) solves a genuine AppSec/agency problem. **Weakened by** internal ops routes (`/workers`, `/api-playground`) leaking into tenant core nav. |
| **Usable** | `FAIL` | Inverted `"Risk Score"` label (`68/100` green = good!), hidden scan launch button below fold in `scan-setup`, unconfirmable `Cancel Run`, and `500` crash on `{ items: [...] }` API envelope mismatch (`scan_detail_1440.png`, `finding_detail_1440.png`). |
| **Accessible** | `FAIL` | 32/32 routes fail WCAG 2.2 AA 1.4.3 contrast (`#6E727D` = `3.96–4.09:1`); 0 `aria-describedby`; 0 `aria-labelledby`; sidebar `Sign out` is `23×23px`; `scope` labels unlinked; `CommandPalette` lacks focus trap. |
| **Trustworthy** | `FAIL` | Preselected scan authorization checkboxes (`dashboard/page.tsx:52`, `scan-setup/page.tsx:52`), hardcoded `authorization: true` in `command-palette.tsx:103`, **fake hardcoded sparkline** (`dashboard/page.tsx:268`), **hidden 18% GST** on `/pricing`, `"Veridian"` fake company data prefilled in `/billing` and `/onboarding`, green `"Clean"` badge on 1-check `Accessibility` (`analytics_1440.png`). |
| **Coherent** | `FAIL` | 2,156 hardcoded hexes across 87 files; inconsistent formatting (`—` on `on-call` vs `N/A` on `dashboard`); identical obsidian card templates cloned across marketing, admin, reports, and error pages. |
| **Feasible** | `PARTIAL` | Clean Next.js 15 + React 19 + Tailwind stack. Backend-pending features (`schedules`, `domain revocation`, `billing`) are honestly gated, **but** UI leaks raw `/api/v1/...` paths instead of plain user messaging. |

### Domain-Specific Patterns (Ch. 23)
- **§23.1 Public/Marketing (`/`, `/pricing`, `/demo`, `/trust`):** `[PRACTICE]`
  - `/` passes 5-second comprehension on *what* the tool does, **but** hero has **two competing solid white CTAs** (`Start free audit →` + `Open console` in `landing_1440.png` & `landing_390.png`) and shows `app.veridiansec.io` with **no "Sample preview" label**.
  - `/pricing` displays unsubstantiated `"Most Popular"` badge and omits 18% GST disclosure.
  - `/demo` properly displays `"Synthetic Demo Data"` amber badge (`demo_1440.png`).
- **§23.2 SaaS/Admin (`/dashboard/**`):** `[PRACTICE]`
  - Visible scope/filters exist on `findings` and `scans`, **but** `dashboard` shows a **decorative fake sparkline** answering no real decision question (`dashboard/page.tsx:268`), `workers` hardcodes `"100%"` container cleanup (`workers/page.tsx:64`), and `reports` silently displays an empty state if API returns `{ items: [...] }` instead of `[]`.
- **§23.4 Billing/Scores (`/pricing`, `/dashboard/billing`, `ScoreGauge`):** `[PRACTICE]`
  - Currency uses `₹` / `en-IN` grouping correctly on `/pricing` and `/billing`, **but** **fails basis transparency**: `/pricing` quotes ex-GST price with zero mention of GST, while `/billing` adds +18% GST.
  - `ScoreGauge` (`components/ui/score-gauge.tsx:15`) labels an **80–100 = Green** metric `"Risk Score"` — backwards from standard risk terminology where 100 = extreme risk.

---

## Module B — Information Architecture, Navigation & Microcopy (Ch. 5)

### B.1 Route & Navigation Inventory Findings (§5.1–5.2)
- **Total routes:** `54` (`8` public/legal, `7` auth/onboarding, `1` OAuth callback, `1` guest share `/shared/[token]`, `37` dashboard routes).
- **Orphaned / Hidden Route:** `/dashboard/team` is NOT present in `AppShell` `NAV_GROUPS` (`components/app-shell.tsx:61-99`) — reachable only via a button inside `/dashboard/settings`.
- **Overlapping / Confusing Destinations:**
  - Global vs. Project vs. Scan routes duplicate `findings`, `scans`, `targets`, `integrations`, and `evidence` (`dashboard/findings`, `projects/[id]/findings`, `scan/[id]/evidence`, `dashboard/evidence`) with **no visual scoping banner** showing whether the user is viewing workspace-wide vs. single-scan records.
  - Internal platform routes (`Workers`, `API Playground`, `On-Call Monitor`) sit equal-weight alongside core tenant tasks (`Overview`, `Scans`, `Findings`) in a **19-item scrolling sidebar** (`app-shell.tsx:61-99`).
- **Broken Breadcrumb Model (`app-shell.tsx:101-109`):** `buildBreadcrumbs()` splits `pathname` mechanically into **non-clickable `<span>` text** — so `/dashboard/scan/scan_1/engines` shows `Acme Engineering / Scan / scan_1 / Engines` where `"Scan"` is dead text pointing to a nonexistent route (`/dashboard/scan` 404s; the list route is `/dashboard/scans`!).
- **Tabs vs. URL Navigation (`context-subnav.tsx`):** Correctly uses `<nav>` + `<Link>` for route switches, **but** `findings_390.png` proves the client-side `role="tablist"` **clips `"Resolved (0"` horizontally** at 390px with no scroll gradient/chevron cue!
- **Command Palette (`command-palette.tsx`):** Leaks raw internal paths (`/dashboard/ci-gates`), leaks internal dev copy (`"Resets Filters & Highlights Row"`), and has no Arrow-key selection or ranking explanation.
- **Top Search Input Truncation:** Live screenshot `dashboard_1440.png` shows placeholder clipped directly under the `⌘K` badge: `"Search targets, finding... ⌘K"`.

### B.2 Microcopy & Content Quality Audit (§5.3–5.4)
| Location | Issue Type | Actual Copy | Problem & Evidence Tag |
|---|---|---|---|
| `dashboard/page.tsx:241` | Grammar | `1 checks marked Not tested` | Missing singular/plural inflection (`dashboard_1440.png`). `[PRACTICE]` |
| `score-gauge.tsx:15` | Terminology | `Risk Score` (80–100 green) | Contradicts security mental model (high risk = bad). `[PRACTICE]` |
| `schedules/page.tsx:64` | Raw API Leak | `(/api/v1/schedules) is not yet enabled on the FastAPI backend` | Exposes backend endpoint & framework name to customers. `[PRACTICE]` |
| `domain-revocation-modal.tsx:28,44` | Raw API Leak | `DELETE /api/v1/targets/{id}/verification` | Leaks internal REST method/path in customer modal. `[PRACTICE]` |
| `error-boundary-panel.tsx:59` | Internal Jargon | `500 · SYSTEM_BOUNDARY_FAULT`, `RLS enforced`, `req_boundary_err` | Scary dev jargon with no plain-language next step (`scan_detail_1440.png`). `[PRACTICE]` |
| `dashboard/page.tsx:196` | Internal Jargon | `max_pages=100 · depth=4 · ssrf_pinned` | Raw snake_case config flags visible on overview form. `[PRACTICE]` |
| `scan/[id]/page.tsx:299` | Internal Jargon | `http_headers`, `session_audit`, `tls_probe` | Raw engine keys instead of readable titles. `[PRACTICE]` |
| `command-palette.tsx:207` | Internal Jargon | `Findings (Resets Filters & Highlights Row)` | Describes React state internals instead of user value. `[PRACTICE]` |
| `on-call/page.tsx:128` | Consistency | `—` for null Risk Score | Inconsistent with `N/A` standard used elsewhere (`on_call_1440.png`). `[PRACTICE]` |
| `billing/page.tsx:16,19` | Fake Data Leak | `Veridian Security Technologies Pvt. Ltd.`, `billing@veridian.dev` | Hardcoded fictional company prefilled inside real `Acme Engineering` workspace (`billing_1440.png`). `[PRACTICE]` |
| `shared/[token]/page.tsx:171` | Security/Demo Leak | `veridian2026` placeholder | Demo credential mixed into real guest share component. `[PRACTICE]` |
| **Localization (§5.4)** | i18n/TZ | `new Date(...).toLocaleDateString()` (`dashboard/page.tsx:383`) | Locale/TZ ambiguous (no explicit `UTC` vs local indicator, unlike `schedules` which says `UTC`). `[PRACTICE]` |

---

## Module C — Task Flows, Interaction Design & Error Recovery (Ch. 6, Ch. 16)

### C.1 Hierarchical Task Analysis & Flow Risks (§6.1, §6.4)
1. **First-time launch (`Landing → Auth → Onboarding → Project → Target → Scan Setup → Launch`):**
   - `onboarding/page.tsx:61` uses `.catch(() => {})` on project creation — silently skips failure and redirects to `/dashboard` with zero projects!
   - `dashboard/page.tsx:52` & `scan-setup/page.tsx:52` **preselect authorization consent** (`useState(true)`).
   - `scan-setup/page.tsx` advertises *"5-Step Scan Wizard"* in CommandPalette yet renders a long vertical scroll form with Step 5 & Launch button pushed below the 1440×900 fold (`scan_setup_1440.png`).
2. **Scan monitoring (`Scans → Scan Detail → Engines → Assets → Compare`):**
   - `scan/[id]/page.tsx:140` cancels active runs immediately with **zero confirmation modal** and **no `catch` error handler**.
   - Raw `<a href="/api/v1/reports/.../download">` bypasses `apiRequest` auth headers and error recovery.
   - `setInterval` polls unconditionally every 3.5s even on repeated network failures.
3. **Remediation loop (`Findings → Detail → Evidence → Governance → Retest → Resolved`):**
   - `findings/page.tsx:157,188` (`handleWorkflowPatch`, `handleAddComment`) have **no `catch` block** — unhandled promise rejections silently fail.
   - `findings/page.tsx:222` CSV export lacks formula-injection escaping (`=`, `+`, `-`, `@`).
   - Good: `finding-governance.ts` blocks direct `Resolved` transition without verified retest or explicit manual resolution modal.
4. **Reporting & sharing (`Reports → PDF → Share Link → /shared/[token]`):**
   - `reports/page.tsx` expects raw array `[]` — silently shows `"No PDF reports generated yet"` if API returns `{ items: [...] }` (`reports_1440.png`).
   - `shared/[token]/page.tsx` mixes demo snapshot logic & passphrase `"veridian2026"` into the production route file.
5. **Admin (`Integrations → API Keys/Webhooks → Team → Settings → Billing`):**
   - `team/page.tsx` is orphaned from sidebar; raw invite token lacks copy button & "shown once" warning.
   - `billing/page.tsx` prefills fake company info; backend pending banner uses plain text with no CTA to contact sales/docs.

### C.2 Data Tables (§16.2), Charts (§16.3) & Edge-State Catalogue (§16.4)
- **Clickable Whole Rows:** `11` `<tr onClick>` sites (`findings`, `schedules`, etc.). On `schedules/page.tsx:78`, `<tr>` has **no `tabIndex`, no keyboard handler, and no focus style** — completely mouse-only!
- **Missing Table Features:** No column sorting headers on `findings`, `scans`, or `schedules`; no pagination controls; applied filters cannot be cleared via individual removable chips.
- **Charts (§16.3):**
  - `dashboard/page.tsx:268`: **Fabricated hardcoded SVG sparkline** (critical trust failure!).
  - `analytics/page.tsx:78` (`analytics_1440.png`): Real data points plotted **without X-axis dates, Y-axis values (0–100), point hover labels, or accessible data table alternative**.
  - `analytics/page.tsx`: Labels `Accessibility` as green `"Clean"` with only `1` total observation.
- **Edge-State Coverage (§16.4):**
  - `Empty`: Good on `findings` (`"do not infer absence of risk"`), weak on `reports` (triggered wrongly by envelope bug).
  - `Partial failure / Offline / Timeout / Conflict / Session expired`: **Missing across most pages**; 13 `.catch(() => {})` calls hide errors completely, and `401` redirects immediately without preserving unsaved form drafts!

---

## Module D — Visual Design, Hierarchy, Grids & Composition (Ch. 8)

### 7-Step Composition Review (§8.5) + Squint Test
1. **`landing_1440.png`:** Squint test reveals **3 equal-weight bright white blobs** in the header/hero (`Start free audit`, `Open console`, plus header `Console` or `Start audit`) competing violently against a faint dark preview frame.
2. **`dashboard_1440.png`:** `Launch Quick Audit` solid white button dominates the entire screen far louder than **`Priority issues` (Critical CSP missing!)** — inverting task priority! The 19-item dark left rail creates heavy visual weight with tiny uniform labels.
3. **`dashboard_1920.png`:** `max-w-[1200px]` centered inside `1692px` main column leaves **~246px empty black gutters on each side** while content looks cramped inside a narrow strip.
4. **`login_1440.png` & `onboarding_1440.png`:** **52% of the desktop viewport is an empty pitch-black void** with one small isolated box (`Veridian Security`).
5. **`on_call_1440.png`:** Strands a `560px` mobile column inside a `1440px` desktop shell — extreme alignment & density mismatch!
6. **`scan_setup_1440.png`:** 4 stacked identical dark bordered boxes push the primary CTA (`Launch`) entirely below the fold.
7. **Surfaces & Spacing (§8.3–8.4):** Arbitrary spacing + **195 hardcoded `bg-[#141519]` / `bg-[#0F1013]` boxes** wrap nearly every section in identical rounded rectangles instead of varying whitespace, rules, tables, and prose semantically.

---

## Module E — Authentic Craft & Anti-Generic Template Audit (Ch. 30.1–30.3)

| # | Warning Sign (Ch. 30.1, pp. 71–72) | Verdict | Concrete Evidence in `apps/web` |
|---|---|---|---|
| 1 | Identical hero / 3-card grid / KPI-strip boilerplate | **FAIL** | `pricing_1440.png` (3 equal dark cards + matrix), `landing_1440.png` (dark SaaS hero + code mockup + 3 rows), `trust` (4 dark mini cards). |
| 2 | Unnecessary glass, blur, glow, specular borders | **FAIL** | `6` `backdrop-blur` headers/overlays, `specular-top` white inset borders, glowing cobalt `.obsidian-shimmer-track` skeletons (`dashboard_320.png`). |
| 3 | Every section wrapped in same card container | **FAIL** | `195` hardcoded `#141519`/`#0F1013` dark card wrappers across `scan_setup`, `billing`, `schedules`, `reports`, `design_system`. |
| 4 | Mixed/inconsistent icon weights or mystery icons | **PARTIAL** | Consistent `lucide-react` stroke `1.5` in most places, **but** `severity-badge.tsx` uses custom `7px` filled geometric SVGs (`diamond`/`triangle`/`square`) while `brand-mark.tsx` is a generic check-in-square icon. |
| 5 | Placeholder charts, fake counters, unverified claims | **FAIL** | Fake hardcoded sparkline (`dashboard/page.tsx:268`), hardcoded `"100%"` container cleanup (`workers/page.tsx:64`), unverified `"Most Popular"` badge (`pricing/page.tsx:31`). |
| 6 | Gratuitous motion applied everywhere | **PARTIAL** | Restrained durations (`140–150ms`), **but** blue sweeping gradient shimmer on skeletons draws distracting attention. |
| 7 | Generic interchangeable typography, colors & layout | **FAIL** | Pure `#0B0B0D` + `#4B83F2` + `Geist` + `Geist Mono` + white CTA is indistinguishable from generic Vercel/Linear AI templates. Zero brand rationale unique to *Website Audit*. |

### 5 Final Design Review Questions (§30.3)
1. *Is the user problem evidenced and worth solving?* **Partially** — strong product domain, zero real user research artifacts (`REQUIRES HUMAN TEST`).
2. *Can people understand task, consequences, states & recovery?* **No** — inverted Risk Score, preselected consents, silent `.catch(() => {})` failures, raw API errors.
3. *Works across devices, languages, input methods & AT?* **No** — 32/32 contrast fails, `<24px` targets, unlinked labels, clipped 390px tabs, untested NVDA/VoiceOver (`REQUIRES HUMAN TEST`).
4. *Unambiguous implementation + realistic user testing?* **No** — API envelope mismatches crash pages; no human usability sessions conducted yet.
5. *Evidence limits, remaining risks & owners explicit?* **Yes in this report** — owners to be assigned during Phase 2 approval.

---

## Module F — Typography, Color Architecture & 3 Distinct Directions (Ch. 9)

*Complete typography diagnosis, §9.5 evaluation matrix, semantic token tables, and 3 distinct redesign directions live in [DESIGN_THESIS_AND_DIRECTIONS.md](file:///d:/PROJECTS/WEB%20AUDIT/DESIGN_THESIS_AND_DIRECTIONS.md) + interactive browser preview [direction_specimens.html](file:///d:/PROJECTS/WEB%20AUDIT/audit_artifacts/direction_specimens.html).*

**Summary of Live Typography Proof (`audit_metrics.json`):**
- Loaded faces on `/`: `Geist` (`400`, `500`), `Geist Fallback`, `Geist Mono` (`400`, `500`). (`600` weight declared in `layout.tsx` not even active above fold on `/`, showing unused weight declaration.)
- Hero `h1`: `42px / 46.2px` (`1.1`), tracking `-1.26px` (`-0.03em`), weight `500`.
- Dashboard `h1`: `24px / 28.8px` (`1.2`), weight `500`.
- Body `p` on `/dashboard`: `13.5px / 20.9px` (`1.55`) — below Ch. 9.3's `15–18px` reading range for prose.
- **Color Architecture (§9.1–9.2):** Zero semantic token layer (`surface.*`, `text.*`, `border.*`, `action.*`, `status.*`, `viz.*`). `#6E727D` fails 4.5:1 AA on every audited page (`3.96:1` on `#0F1013`, `4.09:1` on `#0B0B0D`).

---

## Module G — Iconography, Imagery & Assets (Ch. 10)

- **Strength:** Predominantly single-family `lucide-react` vector icons (`strokeWidth={1.5}`), 0 broken `<img>` elements (`imgCount: 0` on all 32 routes!).
- **Gaps:**
  - **Zero authentic product visual assets/diagrams** (e.g., SSRF pinning flow diagram, scan pipeline visual, real annotated report thumbnail).
  - **Generic `BrandMark`** (`components/ui/brand-mark.tsx`): blue rounded square with a white check — indistinguishable from any SaaS checklist app.
  - **Misleading icon mapping** (`scan_setup_1440.png`): yellow Lock icon on `Deep Authorized Audit` even when the currently selected target IS verified!
  - **Unused import** (`History` in `app-shell.tsx:16`).
  - **No asset governance folder** (`public/` has zero curated SVGs/illustrations/OG images for share previews per §23.1).

---

## Module H — Component Anatomy, States, Tokens & System Hygiene (Ch. 11–13, Ch. 22.2)

- **8-State Matrix Audit (§11.2) on Core Primitives:**
  - `Button`: Handles default, hover, focus-visible, active, loading, disabled. **Missing** explicit visual `error` / `success` confirmation states; focus ring relies on `box-shadow` which vanishes in Windows Forced Colors / High Contrast (`REQUIRES HUMAN TEST`).
  - `Input`: Handles default, hover, focus-within, error, disabled. **Missing** `aria-describedby` linking `hint`/`error`!
  - `Modal` / `SlideOverDrawer`: Strong `useDialogFocus` hook (`Tab` trap, `Escape`, focus restore). **Fix:** switch `aria-label` to `aria-labelledby`, raise close button to `≥ 36/44px`.
  - `CommandPalette`: **Missing** `useDialogFocus`, Arrow-key combobox navigation, `aria-activedescendant`.
  - `ScoreGauge` / `CoverageMeter`: Inverted `"Risk Score"` label; static colors hardcoded.
  - `EmptyState`: Clean anatomy, **but** no distinction between *"no data yet"* vs *"no matching filters"* vs *"API fetch failed"*!
- **Figma-Equivalent System Quality (§13.9):** React source of truth exists in `components/ui/`, **but** `195` pages/sections copy-paste raw card classes (`bg-[#0F1013] border border-white/[0.065] rounded-[8px]`) and `2,156` hex literals bypass the primitive layer completely — textbook variant drift & design debt!

---

## Module I — Responsive, Motion, Scroll & Loading (Ch. 14–15)

- **Responsive (`320px–1920px`):** `0` document-level horizontal overflows across 4 archetypes × 7 widths + `200%` zoom (`720×450`). **However:**
  - Internal horizontal clipping on `findings_390.png` (`Resolved (0` cut off without scroll fade cue).
  - Placeholder truncation on `dashboard_320.png` (`Paste a public URL (https://.`) and `dashboard_1440.png` (`Search targets, finding... ⌘K`).
  - Awkward `1920px` dead space (`dashboard_1920.png`) and stranded `560px` column on `on_call_1440.png`.
  - Hover-only affordances: subtle table row highlight (`hover:bg-white/[0.025]`) lacks persistent chevron/action button indicating rows are interactive.
- **Motion & Loading (§15.1–15.6):**
  - `prefers-reduced-motion: reduce` works cleanly (`transitionDuration: 0.00001s` in Playwright).
  - `.obsidian-shimmer-track` creates distracting blue gradient sweeps across skeletons (`dashboard_320.png`).
  - `AppShell` sidebar flashes a giant white **`Sign in` button** before `/api/v1/auth/me` finishes loading (`dashboard_1920.png`).

---

## Module J — Accessibility & Inclusive Design (Ch. 17)

| Check | Level / Tag | Status | Evidence |
|---|---|---|---|
| **1.4.3 Contrast (Min 4.5:1 / 3:1)** | `[NORMATIVE]` AA | **FAIL** | **32/32 routes** fail because `#6E727D` = **3.96:1** on `#0F1013` and **4.09:1** on `#0B0B0D`. |
| **1.4.1 Use of Color** | `[NORMATIVE]` AA | `PARTIAL` | `SeverityBadge` uses shape + text (good!). `Target domains` and `Analytics` rely heavily on subtle green/amber text + color; `WorkflowBadge` lacks distinct icon/shape. |
| **2.5.8 Target Size (Min 24×24px)** | `[NORMATIVE]` AA | **FAIL** | Sidebar `Sign out` `23×23px`, workspace `<select>` `174×20px`, `scope` trash button `22×22px`, inline links `16–19px` tall. |
| **Touch Comfort Target (44×44px)** | `[TARGET]` | **FAIL** | Up to `15+` interactive controls/route below `44px` height on desktop/tablet. |
| **1.3.1 / 3.3.1 Form Labels & Errors** | `[NORMATIVE]` A | **FAIL** | `0` `aria-describedby` across entire app; `scope/page.tsx:149,160` `<label>` unlinked to `<select>`. |
| **2.1.1 Keyboard Operation** | `[NORMATIVE]` A | **FAIL** | `schedules/page.tsx:78` `<tr onClick>` not focusable/operable by keyboard; `CommandPalette` missing Arrow keys & focus trap. |
| **2.4.7 Focus Visible** | `[NORMATIVE]` AA | `PASS` (partial) | Blue `box-shadow` focus ring visible in Playwright `dashboardTabStops` — **NOTE:** `box-shadow` disappears in Windows Forced Colors mode; switch to CSS `outline`. |
| **2.4.11 Focus Not Obscured (Min)** | `[NORMATIVE]` AA | `PARTIAL` | Playwright flagged `select` (`Acme Engineering`) geometry overlapping `<header>` y-band (`occludedByStickyHeader: true` check triggered by sidebar top position — verify visually on scroll!). |
| **2.4.13 Focus Appearance** | `[NORMATIVE]` **AAA** (NOT AA!) | `NOT VERIFIED` | Tracked honestly as AAA, separate from AA. |
| **1.4.10 Reflow (200% zoom / 320px)** | `[NORMATIVE]` AA | `PARTIAL` | Zero document overflow; internal tablist clipping on `findings_390.png`. |
| **Screen Reader (NVDA / VoiceOver / TalkBack)** | `[NORMATIVE]` | **`REQUIRES HUMAN TEST`** | Cannot be validated by automated DOM checks alone. |
| **Windows High Contrast / Forced Colors** | `[NORMATIVE]` | **`REQUIRES HUMAN TEST`** | Must test manually in Windows Settings → Contrast Themes. |

---

## Module K — Heuristic Evaluation & Cognitive Walkthrough (Ch. 18)

### K.1 Nielsen's 10 Usability Heuristics Summary (§18.2)
1. **Visibility of system status:** *High* — `dashboard` sidebar flashes `Sign in` while auth loads; `13` silent `.catch(() => {})` calls hide load failures; `reports` silently displays empty state on envelope mismatch.
2. **Match between system & real world:** *High* — `"Risk Score"` inverted; raw `http_headers`, `ssrf_pinned`, `/api/v1/schedules`, `SYSTEM_BOUNDARY_FAULT` leaked to users.
3. **User control & freedom:** *Critical* — `CommandPalette` silently launches scan with `authorized: true`; `Cancel Run` has no confirm/undo; mobile sidebar drawer lacks Escape close.
4. **Consistency & standards:** *High* — `—` vs `N/A`; `Veridian` in `Acme` workspace; `195` copy-pasted card variations; `team` missing from sidebar.
5. **Error prevention:** *Critical* — preselected authorization checkboxes on `dashboard` & `scan-setup`; naive client-side `scope` path matcher treats `exact_path` as prefix.
6. **Recognition rather than recall:** *Medium* — dead non-clickable breadcrumbs; unlabeled `analytics` chart axes; clipped placeholder text.
7. **Flexibility & efficiency:** *Medium* — `CommandPalette` lacks Arrow-key navigation; no table column sorting or saved filters.
8. **Aesthetic & minimalist design:** *High* — generic pure-black SaaS boilerplate, monospace soup (`367` uses), competing white CTAs, 52% empty black auth split.
9. **Help recognize, diagnose & recover from errors:** *High* — `handleWorkflowPatch`/`handleAddComment`/`handleCancel` lack `catch` blocks; `500` page shows dev jargon instead of plain recovery.
10. **Help & documentation:** *Medium* — no tooltips/glossary defining `Coverage` vs `Posture Index` vs `Not tested` vs `Verified` right at decision points.

### K.2 Cognitive Walkthrough (§18.3) — First-Time Developer / Site Owner
*4 Handbook questions: Q1 Will user try right effect? · Q2 Notice control? · Q3 Associate control with goal? · Q4 Understand feedback?*

| Task | Step | Q1 | Q2 | Q3 | Q4 | Breakdown Found |
|---|---|---|---|---|---|---|
| **1. Launch first Public Scan** | Enter URL on `/` → Auth → `/dashboard` → Quick Audit | Yes | Yes | **No** (2 white CTAs compete on `/`) | **No** (checkbox pre-checked, `ssrf_pinned` jargon) | Competing CTAs & preselected consent weaken informed launch. |
| **2. Triage & request retest** | Open `Findings` → click row → Drawer → `Request Retest` | Yes | **Partial** (no chevron on row) | Yes | **No** (silent fail if PATCH errors; drawer `Not tested` vs `Confirmed` jargon) | Error recovery missing on mutations; `Risk Score` conflicts with goal. |
| **3. Export & share frozen PDF** | `Reports` → `Generate PDF` → `Share` → `/shared/[token]` | Yes | Yes | Yes | **No** (`reports` shows empty on API shape drift; `/shared/demo` shows `"veridian2026"` placeholder) | Envelope fragility & mixed demo/prod share logic undermine trust. |

### K.3 Neutral Human Usability Test Scenarios (§18.6 — `REQUIRES HUMAN TEST`)
1. *"You just launched a new checkout website and want to run a safe, non-destructive security check without changing anything on your server. Show how you would start that check and explain what you expect it will and will not test."*
2. *"A colleague says your site passed its audit last week, but you see a missing header warning and some items marked 'Not tested.' Tell me how healthy your site is and what you would investigate first."*
3. *"Your engineering manager needs a read-only copy of last month's audit report to forward to a client who doesn't have an account here. Show how you would prepare and share it, and verify who can access it."*
4. *"You want to budget for running automated checks across 8 client websites next quarter. Figure out the exact monthly amount your company will actually be billed."*

---

## Module L — UX Instrumentation Privacy & Lab CWV (Ch. 19, Ch. 21.3)

- **Privacy Review (§19.5):** No third-party analytics SDKs (`gtag`, `PostHog`, `Segment`, session replay) were detected in `apps/web/package.json` or source — good baseline! **However:** `app/api/[...path]/route.ts` and `lib/api-client.ts` should be audited to ensure query strings with tokens (e.g. `invitations/accept?token=...`, noted in prior report) are never logged to browser console or proxy access logs.
- **Lab Performance Snapshot (§21.3):** On local dev server (`http://localhost:3000/`, **NOT production, NOT field CrUX p75**): `CLS: 0`, `DCL: 88ms`, `load: 481ms`. `LCP` returned `0ms` via post-load `getEntriesByType` and is therefore **`NOT VERIFIED`**. Production field Core Web Vitals (`LCP ≤ 2.5s`, `INP < 200ms`, `CLS < 0.1` p75) remain **`NOT VERIFIED`**.

---

## Module M — Ethical Design, Dark Patterns, Trust & AI UX (Ch. 24)

| Dark-Pattern Check (§24.1) | Status | Exact Finding |
|---|---|---|
| 1. Hidden costs / mandatory terms at final step | **FAIL** | `/pricing` quotes `₹14,900 / month` with zero GST mention; `/billing` adds **+18% GST (`₹17,582`)**. |
| 2. Confirm-shaming | `PASS` | No guilt-trip decline copy found. |
| 3. Obstructive cancellation / deletion | `NOT VERIFIED` | Live account/plan cancellation flow backend pending. |
| 4. Preselected consent / bundled choices | **FAIL** | `dashboard/page.tsx:52` & `scan-setup/page.tsx:52` default authorization checkbox to `true`; `command-palette.tsx:103` sends `authorized: true` with zero prompt! |
| 5. Fake scarcity / urgency / fabricated social proof | **FAIL** | `"Most Popular"` badge on `/pricing` (`pricing/page.tsx:31`) has no backing evidence; fake sparkline (`dashboard/page.tsx:268`). |
| 6. Asymmetric accept/decline hierarchy | `PARTIAL` | Landing & Billing heavily favor primary white action; safe neutral secondary buttons exist on destructive modals. |
| 7. Tracking refusal friction | `N/A` | No third-party tracking/cookie banners present yet. |
| **§24.4 AI-Enabled Experiences (`ai_advisory`)** | `PARTIAL` | Good: clearly labeled `"Advisory Only"` with amber disclaimer (`findings/page.tsx:504`, `findings/[id]/page.tsx`). **Missing:** edit/copy/dismiss/hallucination-report/feedback controls, model provenance metadata, timeout/unavailable retry UX, and prompt-injection notice for untrusted target HTML! |

---

## Module N — Critique Rubric, Scorecard, Defect Log, Checklist & DDRs (Ch. 20, 26–28)

### N.1 9-Dimension Critique Rubric (§20.2) by Route Group
| Route Group | Problem Fit | Task Clarity | Hierarchy | Visual Craft | States | A11y | Responsive | System Fit | Feasibility |
|---|---|---|---|---|---|---|---|---|---|
| Marketing (`/`, `/pricing`, `/demo`, `/trust`) | Partial | Ambiguous (2 CTAs) | Inconsistent | Systemic drift | Partial | Gaps open | Validated (0 ovX) | Accidental fork | Confirmed |
| Auth & Onboarding | Partial | Ambiguous | Confusing (52% void) | Systemic drift | Partial | Gaps open | Validated | Aligned | Needs fix (silent catch) |
| Overview & Analytics | Partial | Ambiguous (Risk label) | Confusing (CTA > Issues) | Systemic drift | Partial | Gaps open | Validated (1920 void) | Drift | Needs fix (fake chart) |
| Projects / Targets / Scope | Evidence-backed | Clear | Coherent | Systemic drift | Partial | Gaps open | Validated | Drift | Confirmed |
| Scans / Engines / Compare | Evidence-backed | Ambiguous (5-step?) | Inconsistent | Systemic drift | **Crash on envelope** | Gaps open | Validated | Drift | Needs fix |
| Findings / Detail / Governance | Evidence-backed | Clear | Coherent | Systemic drift | Partial (missing catch) | Gaps open | Internal clip @ 390 | Drift | Needs fix |
| Reports / Guest Share | Evidence-backed | Ambiguous (demo mix) | Coherent (print weak) | Systemic drift | **Silent empty on envelope** | Gaps open | Validated | Drift | Needs fix |
| Admin / Settings / Billing / On-Call | Partial | Ambiguous (orphaned team) | Confusing (`on-call` 560px) | Systemic drift | Partial | Gaps open | Stranded desktop width | Drift | Confirmed |

### N.2 10-Dimension Balanced Scorecard (§27.1)
*(Aggregate score intentionally omitted — Handbook p. 64: never let an average hide critical trust, accessibility, or task-completion failures.)*
- **Usefulness:** Fair — strong security domain model, cluttered by ops routes (`Workers`).
- **Usability:** Weak — inverted score label, unconfirmed cancel, hidden launch button.
- **Accessibility:** **Failing** — 32/32 contrast fails, `<24px` targets, 0 `aria-describedby`.
- **Clarity:** Weak — raw API paths, snake_case engines, `1 checks`, ambiguous `—` vs `N/A`.
- **Consistency:** Weak — 2,156 hardcoded hexes, 1,668 arbitrary px values, 33 `Veridian` leaks.
- **Responsiveness:** Fair — 0 document overflow across 7 widths, internal tab clipping @ 390px, dead gutters @ 1920px.
- **Performance perception:** Fair *(LAB only; field CWV `NOT VERIFIED`)* — distracting shimmer, `Sign in` flicker.
- **Trust & Privacy:** **Failing** — preselected consents, Command Palette auto-auth, fake sparkline, hidden GST.
- **Delivery quality:** Weak — envelope shape crashes (`scan_detail`, `finding_detail`), 13 `.catch(() => {})`.
- **Business outcome:** `NOT VERIFIED` (no live analytics / conversion study).

### N.3 Prioritized Design QA Defect Log (§28.7)
**Risk Priority Scale (§27.2):** `Priority = Impact (1–5) × Likelihood (1–5) × Exposure (1–5) × Recovery Difficulty (1–5)` *(max 625)*.

| ID | Title | Env / Route / Ref | Expected vs Actual | Evidence | Sev | Root Cause (§27.3) | Priority (`I×L×E×R`) | Proposed Fix |
|---|---|---|---|---|---|---|---|---|
| **DEF-01** | Command Palette launches scan silently with `authorized: true` | `components/ui/command-palette.tsx:103` | User confirms scope & authorization → auto-POSTs `authorized: true` | Source code | **Critical** | Trust / missing state | `5×3×4×5 =` **300** | Navigate to `/dashboard/scan-setup?quick_url=...` instead of silent POST. |
| **DEF-02** | Preselected scan authorization checkboxes | `dashboard/page.tsx:52`, `scan-setup/page.tsx:52` | Affirmative unchecked consent → defaults to `useState(true)` | `dashboard_1440.png` | **Critical** | Trust / accessibility oversight | `5×5×5×2 =` **250** | Default `false`; explain scope plainly next to checkbox. |
| **DEF-03** | API envelope mismatch crashes `scan/[id]` & `findings/[id]` to 500; silently empties `reports` | `scan/[id]/page.tsx`, `findings/[id]/page.tsx`, `reports/page.tsx` | Accept array or `{items}` cleanly → throws/renders 500 fault | `scan_detail_1440.png`, `finding_detail_1440.png`, `reports_1440.png` | **Critical** | Implementation mismatch | `5×3×4×4 =` **240** | Add typed `normalizeList<T>()` helper + explicit error banner. |
| **DEF-04** | Universal WCAG 2.2 AA 1.4.3 contrast failure (`#6E727D` = `3.96:1`) | All 32 routes (`globals.css`, `tailwind.config.ts`) | Normal text ≥ 4.5:1 → `3.96:1` on `#0F1013`, `4.09:1` on `#0B0B0D` | `audit_metrics.json` | **High** | Token inconsistency / a11y | `4×5×5×2 =` **200** | Replace palette with semantic tokens (all text ≥ 5.5:1). |
| **DEF-05** | Fake hardcoded sparkline on Overview + `"100%"` fake metric on Workers | `dashboard/page.tsx:268`, `workers/page.tsx:64` | Real data or honest empty state → static SVG line & hardcoded `100%` | `dashboard_1440.png` | **High** | Data issue / trust | `4×4×5×2 =` **160** | Compute from real `scans` array or show empty state. |
| **DEF-06** | Inverted `"Risk Score"` label (high = green = good) | `score-gauge.tsx:15`, `dashboard`, `analytics`, `demo`, `shared` | Clear metric polarity → 68–100 shown green as "Risk Score" | `dashboard_1440.png`, `analytics_1440.png` | **High** | Content ambiguity | `4×4×5×2 =` **160** | Rename to "Security Posture Index (higher is healthier)". |
| **DEF-07** | Hidden 18% GST on `/pricing` revealed only on `/billing` | `pricing/page.tsx`, `billing/page.tsx:24` | Transparent total price upfront → GST omitted on `/pricing` | `pricing_1440.png`, `billing_1440.png` | **High** | Content ambiguity / dark pattern | `4×4×4×2 =` **128** | Display `+ 18% GST (₹17,582 total)` inline on `/pricing`. |
| **DEF-08** | 13 silent `.catch(() => {})` calls + missing `catch` on mutations | `onboarding:61`, `findings:157,188`, `analytics:40`, `scan-setup:65`, etc. | Show error & preserve input → swallows errors silently | `static_audit.js` | **High** | Missing state | `4×3×4×2 =` **96** | Surface recoverable error banner + retry; never swallow. |
| **DEF-09** | WCAG 2.5.8 target size `<24×24px` (`Sign out`, `<select>`, `scope` delete) | `app-shell.tsx`, `scope/page.tsx:216` | Interactive targets ≥ 24×24px AA (44px touch comfort) | `audit_metrics.json` | **High** | Accessibility oversight | `3×4×5×1 =` **60** | Enforce `min-w-[24px] min-h-[24px]` (`44px` on touch). |
| **DEF-10** | Hardcoded `"Veridian"` fake company data in live forms & guest share | `33` hits (`billing:16`, `onboarding:34`, `shared/[token]:171`) | Neutral placeholders → prefills real billing/onboarding inputs | `billing_1440.png`, `onboarding_1440.png` | **High** | Data issue | `3×4×4×1 =` **48** | Strip fictional company prefills outside `/demo` & `/shared/demo`. |
| **DEF-11** | `0` `aria-describedby` + unlinked `<label>`s in `scope/page.tsx` | `input.tsx`, `scope/page.tsx:149,160` | Programmatic label/hint/error association | `static_audit.js` | **High** | Accessibility oversight | `3×4×4×1 =` **48** | Wire `useId()` + `aria-describedby` + `htmlFor`. |
| **DEF-12** | `CommandPalette` missing focus trap/restore & Arrow-key combobox | `command-palette.tsx` | Dialog focus management + APG Combobox | Source code | **Medium** | Accessibility oversight | `3×3×4×1 =` **36** | Reuse `useDialogFocus` + Arrow key navigation. |
| **DEF-13** | Unconfirmed `Cancel Run` action on active scans | `scan/[id]/page.tsx:140`, `on-call/page.tsx:76` | Confirm destructive cancellation → fires POST immediately | `on_call_1440.png` | **Medium** | Missing state | `3×2×3×2 =` **36** | Require confirmation modal with run impact note. |
| **DEF-14** | Keyboard-inaccessible `<tr onClick>` on `schedules/page.tsx:78` | `schedules/page.tsx:78` | Keyboard operable row button/link | Source code | **Medium** | Accessibility oversight | `3×3×3×1 =` **27** | Replace clickable `<tr>` with button/link cell. |
| **DEF-15** | `Geist` / `Geist Mono` poor Windows legibility + `367` mono soup | `layout.tsx`, `globals.css` | Harmonious UI sans + restrained mono | `dashboard_1440.png`, `findings_1440.png` | **Medium** | Token inconsistency | `3×5×5×1 =` **75** | Replace with chosen direction font pairing (Dir 1/2/3). |
| **DEF-16** | Double competing white CTAs on `/` + dead non-clickable breadcrumbs | `app/page.tsx`, `app-shell.tsx:101` | One primary CTA; clickable valid parent crumbs | `landing_1440.png` | **Medium** | Hierarchy / IA | `2×5×5×1 =` **50** | Demote secondary CTA; map real route links in crumbs. |
| **DEF-17** | Orphaned `/dashboard/team` + internal `/workers` in main rail | `app-shell.tsx:61-99` | Clear tenant IA | `dashboard_1440.png` | **Medium** | IA / Navigation | `2×3×4×1 =` **24** | Surface Team in Governance; tuck ops routes under Advanced. |
| **DEF-18** | Clipped tablist @ 390px + truncated search placeholder @ 1440px | `findings_390.png`, `dashboard_1440.png`, `dashboard_320.png` | Scroll affordance & non-overlapping placeholders | Screenshots | **Medium** | Responsive assumption | `2×4×4×1 =` **32** | Shorten placeholders; add horizontal fade mask/arrows. |
| **DEF-19** | Raw `/api/v1/` leaks, `1 checks`, `—` vs `N/A`, stranded `on-call` layout | Multiple | Plain-language copy & responsive width | `schedules_1440.png`, `on_call_1440.png` | **Low** | Content ambiguity | `2×3×3×1 =` **18** | Copy sweep + widen `on-call` desktop grid. |
| **DEF-20** | Sidebar flashes `Sign in` button while `/auth/me` is loading | `app-shell.tsx:287` (`dashboard_1920.png`) | Show compact skeleton until auth state resolves | `dashboard_1920.png` | **Low** | Missing state | `2×3×3×1 =` **18** | Add `authLoading` skeleton state in sidebar footer. |

### N.4 Release Readiness Checklist (§28.8)
- [ ] Critical user journeys tested with realistic **live** data — **`NOT VERIFIED`** *(mocked API only)*
- [ ] Empty, loading, partial, success, validation, failure & recovery states exist — **`FAIL`** *(13 silent catches, missing mutation catches)*
- [x] Responsive layout checked across `320–1920px` + `200%` zoom — **`PARTIAL`** *(0 document overflow; internal clip @ 390px, dead gutter @ 1920px)*
- [ ] Keyboard interaction & focus visibility verified — **`FAIL`** *(`schedules` tr, `CommandPalette`, `outline` vs `box-shadow`)*
- [ ] Representative screen-reader tasks evaluated — **`REQUIRES HUMAN TEST`** *(NVDA/VoiceOver/TalkBack)*
- [ ] Applicable WCAG 2.2 AA criteria reviewed & failures recorded — **`FAIL`** *(open AA defects DEF-04, 09, 11, 14)*
- [ ] Contrast, text resizing, target size & non-color cues checked — **`FAIL`** *(32/32 contrast & target fails)*
- [x] Motion has reduced-motion behavior — **`PASS`** *(CSS `@media (prefers-reduced-motion: reduce)` verified in Playwright)*
- [ ] Content reviewed for accuracy, clarity, localization & domain constraints — **`FAIL`** *(GST, Risk Score label, raw `/api/v1/`, `Veridian`)*
- [ ] Assets optimized, licensed & attributed — **`PARTIAL`** *(zero broken imgs; font licensing review `REQUIRES HUMAN TEST`)*
- [ ] Performance & layout stability measured on **implemented prod build** — **`NOT VERIFIED`** *(dev LAB only ≠ field CrUX)*
- [x] Analytics events accurate & privacy-safe — **`N/A`** *(no third-party analytics detected; check query-token logging in proxy)*
- [ ] Consent, retention, privacy notices & deletion paths reviewed — **`FAIL`** *(preselected scan consents DEF-01, DEF-02)*
- [x] Design deviations & accepted risks documented — **`PASS`** *(this report)*
- [ ] Support/ops know user-facing status & recovery paths — **`REQUIRES HUMAN TEST`**
- [ ] Post-release monitoring & user-feedback ownership assigned — **`NOT VERIFIED`**

### N.5 Design Decision Records (DDRs, §26.3)
- **DDR-001 (Open — Awaiting Approval):** Retire `Geist`/`Geist Mono` + Obsidian `#0B0B0D` + `#4B83F2` lock in favor of Direction 1 (*Forensic Editorial Dossier*: `Newsreader` + `IBM Plex Sans` + `IBM Plex Mono`, warm paper `#F6F4EF`), Direction 2 (*Warm Graphite*), or Direction 3 (*Swiss Slate*). **Revisit trigger:** User feedback / optional dark-mode request after Phase 2.
- **DDR-002 (Proposed):** Separate semantic tokens (`surface.*`, `text.*`, `border.*`, `action.*`, `status.*`) from private palette primitives in `globals.css`. Zero direct hex values in feature TSX.
- **DDR-003 (Proposed):** Rename `"Risk Score"` → `"Security Posture Index (higher is healthier)"` everywhere so 80–100 green matches user mental models without breaking backend `risk_score` JSON contract.
- **DDR-004 (Proposed):** Ban preselected authorization checkboxes and silent scan launches across the entire frontend.
