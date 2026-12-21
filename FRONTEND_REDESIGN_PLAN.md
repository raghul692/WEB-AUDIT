# Frontend Redesign Implementation Plan (Phase 2 — Awaiting Approval)

**Status:** `PLAN ONLY — NO apps/web CODE MODIFIED`  
**Scope:** Strictly `apps/web/**` (Zero edits to `services/api`, database migrations, Redis, workers, or backend files)  
**Prerequisite:** Explicit user selection of **Direction 1 / Direction 2 / Direction 3** (or approved mix) from [DESIGN_THESIS_AND_DIRECTIONS.md](file:///d:/PROJECTS/WEB%20AUDIT/DESIGN_THESIS_AND_DIRECTIONS.md)  
**Companion Audit:** [UIUX_HANDBOOK_AUDIT.md](file:///d:/PROJECTS/WEB%20AUDIT/UIUX_HANDBOOK_AUDIT.md)

---

## Architecture & Dependency Order (Root Causes First — Handbook §26.4)

Never patch individual pages first. Fix the **token layer → typography → shared primitives → shell/navigation → route archetypes → copy/edge states → QA verification** so every one of the 54 routes inherits systemic craft, contrast, and accessibility automatically.

```mermaid
flowchart TD
  P0["Stage 0: P0 Safety, Data-Integrity & Crash Fixes"] --> P1["Stage 1: Fonts, Semantic Tokens & Theme Layer"]
  P1 --> P2["Stage 2: Core Primitives, 8-State Matrix & ARIA Hooks"]
  P2 --> P3["Stage 3: AppShell, PublicShell, AuthSplitShell & IA Cleanup"]
  P3 --> P4["Stage 4: Route Archetypes (Public, Overview, Scans, Findings, Reports, Billing)"]
  P4 --> P5["Stage 5: Microcopy, Edge States, Motion & Chart Honesty"]
  P5 --> P6["Stage 6: Automated Tests, 7-Viewport + 200% Zoom QA & Report Update"]
```

---

## Stage 0 — P0 Trust, Safety, Consent & Defensive Crash Fixes
*Files:* `apps/web/lib/api-utils.ts` *(NEW)*, `dashboard/page.tsx`, `scan-setup/page.tsx`, `command-palette.tsx`, `scan/[id]/page.tsx`, `findings/[id]/page.tsx`, `reports/page.tsx`, `pricing/page.tsx`, `billing/page.tsx`, `onboarding/page.tsx`, `schedules/page.tsx`, `workers/page.tsx`, `domain-revocation-modal.tsx`, `score-gauge.tsx`

- **Remove preselected authorization consents:** Change `quickAuth` (`dashboard/page.tsx:52`) and `authorized` (`scan-setup/page.tsx:52`) initial state to `false`. Require explicit affirmative user check + plain-language statement of scope before launching.
- **Stop Command Palette silent auto-launch:** Replace silent `confirmation: { authorized: true }` POST in `command-palette.tsx:103` with navigation to `/dashboard/scan-setup?quick_url=...` so authorization is explicitly confirmed.
- **Fix API response-shape crash (`normalizeList` helper):** Add a tiny typed `normalizeList<T>(payload)` utility in `apps/web/lib/api-utils.ts` that accepts either `T[]` or `{ items: T[] }` so `scan/[id]/page.tsx`, `findings/[id]/page.tsx`, `reports/page.tsx`, and `integrations/page.tsx` never white-screen to `500_fault` on unexpected envelope shapes.
- **Eliminate all 13 silent `.catch(() => {})` handlers:** Surface inline recoverable error banners with a safe retry button and state honesty ("Couldn't load targets — retry").
- **Replace inverted `"Risk Score"` label:** Rename to **"Security Posture Index (0–100, higher is healthier)"** (or invert math visually if product team prefers risk-high = bad — confirm during approval!). Update `ScoreGauge`, `Landing`, `Dashboard`, `Analytics`, `Demo`, `Shared`.
- **Remove fake hardcoded sparkline on `/dashboard`:** Compute polyline from actual `scans` array; when fewer than 2 compatible scored runs exist, show an honest empty state ("Run ≥ 2 compatible scans to view trend").
- **Pricing / GST transparency:** Show `+ 18% GST` and total-per-month clearly right on `/pricing` so `/billing` never springs a surprise cost.
- **Remove fake `"Veridian"` / `"veridian.dev"` prefills:** Replace prefilled `entityName`/`receiptEmail` in `billing/page.tsx` and `wsName`/`wsSlug` in `onboarding/page.tsx` with empty inputs + neutral placeholders (`e.g. Acme Labs Pvt. Ltd.`). Keep synthetic examples solely inside `/demo` and `/shared/demo` with explicit banner.
- **Remove raw `/api/v1/` and internal infra leaks:** Rewrite `schedules/page.tsx:64`, `domain-revocation-modal.tsx:28,44`, `error.tsx`, and `workers/page.tsx` copy into plain user-facing language.

---

## Stage 1 — Typography Overhaul & Semantic Design Tokens
*Files:* `apps/web/app/layout.tsx`, `apps/web/app/globals.css`, `apps/web/tailwind.config.ts`

- Replace `Geist` + `Geist Mono` in `app/layout.tsx` with the approved Google Font pairing loaded via `next/font/google` (`display: "swap"`, `adjustFontFallback: true`, CSS variables mapped cleanly). Include `Noto_Sans_Tamil` variable for script fallback when needed.
- Refactor `globals.css` into strict **Handbook §12.1–12.2 token layers**:
  1. Private primitive palette tokens (`--p-*`)
  2. Semantic role tokens (`--surface-canvas`, `--surface-sheet`, `--surface-rail`, `--surface-code`, `--text-primary`, `--text-secondary`, `--text-muted`, `--border-subtle`, `--border-strong`, `--action-primary`, `--status-critical-*`, `--status-high-*`, `--status-medium-*`, `--status-low-*`, `--status-verified-*`, `--status-untested-*`)
  3. Motion tokens (`--motion-quick: 120ms`, `--motion-standard: 180ms`, `--ease-standard`)
  4. Typography scale tokens (`display`, `page-title`, `section-title`, `body`, `supporting`, `caption`, `code`) — eliminating arbitrary `10.5px / 11.5px / 12.5px / 13.5px` soup!
- Update `tailwind.config.ts` to expose semantic tokens and remove appearance-named legacy colors (`canvas`, `rail`, `chalk`, `silver`, `slateInk`, `cobalt`, `specular`).
- Restrict `.font-mono` strictly to **URLs, Rule IDs, SHA-256 digests, HTTP headers, API snippets, and code diffs**. Dates, labels, counts, prices, and headings use the UI sans with `tabular-nums`.
- Remove `.obsidian-shimmer-track` glowing blue shimmer and `backdrop-blur-md` chrome. Replace with quiet hairline skeleton pulses respecting `prefers-reduced-motion`.

---

## Stage 2 — Core Primitives, Complete 8-State Matrix & ARIA APG Compliance
*Files:* `apps/web/components/ui/*`, `apps/web/components/{severity,verification,workflow,confidence}-badge.tsx`, `apps/web/components/copy-evidence-block.tsx`, `apps/web/components/coverage-meter.tsx`

- **`Button`**: Enforced 8 states (`default`, `hover`, `focus-visible`, `active`, `loading`, `disabled`, `error`, `success`), minimum `44px` touch target on mobile / `≥ 36px` comfortable on desktop, zero `scale` jitter on dense controls.
- **`Input` / `Select` / `Textarea`**: Generate unique IDs with `useId()`, wire `aria-describedby` to both `hint` and `error` messages, ensure visible `<label>` (never placeholder-only), high-contrast borders (`≥ 3:1`).
- **`Modal` & `SlideOverDrawer`**: Switch to `aria-labelledby`, enforce `≥ 36px`/`44px` close button target, remove backdrop blur distraction.
- **`CommandPalette`**: Reuse `useDialogFocus`, implement proper ARIA `combobox` + `listbox` + ArrowUp/ArrowDown/Enter navigation + `aria-activedescendant`, remove raw `/dashboard/...` paths and dev jargon.
- **`Badge` / Orthogonal Taxonomies**: Ensure non-color shape/icon + crisp text redundancy on **all four** families (Severity, Verification, Confidence, Workflow) at `≥ 4.5:1` contrast.
- **`BrandMark`**: Replace generic check-in-square SVG with a distinctive bespoke geometric mark matching the chosen direction (e.g., folded audit dossier sheet + verification rule).
- **Target Size Fix**: Guarantee every icon button, dismiss button, sidebar `Sign out`, workspace `<select>`, and row action meets **≥ 24×24px WCAG 2.2 AA (`2.5.8`)** everywhere and **≥ 44×44px** on touch/mobile viewports.

---

## Stage 3 — Shell, Information Architecture & Navigation Overhaul
*Files:* `apps/web/components/app-shell.tsx`, `apps/web/components/shells/{public-shell,auth-split-shell,context-subnav}.tsx`, `apps/web/lib/subnav.ts`

- **True Breadcrumbs:** Replace naive `pathname.split("/")` strings with semantic `<Link>` crumbs mapping real route hierarchy (`Projects → Checkout Platform → Scope Rules`, `Scans → scan_1 → Engines`). No dead non-clickable `"Scan"` crumbs!
- **Declutter Sidebar IA (`19` → `13–14` crisp items):**
  - Move `Team & RBAC` into visible Governance nav (or clear Settings subnav) so it is no longer orphaned.
  - Gate/relocate `On-Call Monitor`, `Workers`, and `API Playground` cleanly into contextual links or collapsible "Advanced Ops" group so core tasks (`Overview`, `Projects`, `Targets`, `Scans`, `Findings`, `Reports`) lead immediately.
  - Fix search input placeholder truncation (`Search…` + `⌘K` without overlap).
  - Fix sidebar user skeleton so `Sign in` never flashes while `/api/v1/auth/me` is loading (`dashboard_1920.png` flicker bug).
  - Add focus trap, Escape handler, and `role="dialog"` to mobile drawer.
- **PublicShell & AuthSplitShell:**
  - Single clear primary CTA on header/hero; balanced auth split panel showing concise product value proof instead of a 52% empty black void.
- **`ContextSubnav`**: Ensure proper active indicator, scroll-fade affordance on narrow viewports so clipped tabs (like `Resolved (0` on 390px) are visibly scrollable, and consider genuine `tablist` keyboard Arrow navigation where switching client views vs. `<nav>` links where navigating URLs!

---

## Stage 4 — Route Archetype Redesigns (Visual Differentiation, Zero Cloned Boilerplate)
Execute route-by-route using semantic tokens (replacing remaining `2,156` hex literals and `1,668` arbitrary px values):
1. **Public & Marketing** (`/`, `/pricing`, `/demo`, `/trust`, `/trust/security`, `/privacy`, `/terms`, `/design-system`): Distinct editorial/product hero, **one** dominant CTA, transparent GST pricing matrix, clearly labeled sample preview on `/`.
2. **Auth & Onboarding** (`/login`, `/register`, `/forgot-password`, `/mfa`, `/verify-email`, `/invitations/accept`, `/onboarding`): Balanced split layout, explicit error preservation, draft safety, non-silent project creation errors on onboarding.
3. **Overview & Analytics** (`/dashboard`, `/dashboard/analytics`): Real data charts with labeled **X/Y axes, point values, and accessible data-table toggle**; remove fake `"Clean"` badge when coverage is low (`1` check run).
4. **Projects, Targets, Scope & Scan Wizard** (`/dashboard/projects/**`, `/dashboard/targets`, `/dashboard/scan-setup`): Fix `htmlFor` labels & `22px` trash button in `scope/page.tsx`; align client-side path preview with exact-vs-prefix rules; turn `scan-setup` into an actual step-indicated wizard (or honest clean single-page form with sticky summary + launch bar above fold!) and fix misleading lock icon on verified targets.
5. **Scans, Engines, Assets, Compare** (`/dashboard/scans`, `/dashboard/scan/[id]/**`): Confirmation modal before canceling active scan; human-friendly engine names (`HTTP Security Headers`, not `http_headers`); fetch-safe authenticated PDF download; explicit timeout/partial-failure banners.
6. **Findings, Detail, Governance & Evidence** (`/dashboard/findings/**`, `/dashboard/evidence`): Replace whole-row `<tr onClick>` where inner actions exist with accessible row primary link/button + keyboard controls; add `catch` error handling to `handleWorkflowPatch` & `handleAddComment`; sanitize CSV export against formula injection (`=`, `+`, `-`, `@`); enhance AI Advisory block with copy/dismiss/feedback/uncertainty & "Verify before applying" provenance bar (Handbook §24.4).
7. **Reports & Guest Share** (`/dashboard/reports`, `/shared/[token]`): Print-grade dossier layout (`@media print` stylesheet), remove demo passphrase placeholder leak from real guest token views.
8. **Admin, Settings, Team, Billing, On-Call, Error Boundaries** (`/dashboard/settings`, `/dashboard/team`, `/dashboard/billing`, `/dashboard/on-call`, `/dashboard/developer`, `/dashboard/webhooks`, `/dashboard/integrations`, `/dashboard/ci-gates`, `/dashboard/schedules`, `/dashboard/workers`, `/dashboard/audit-logs`, `error.tsx`, `not-found.tsx`): Copy button + one-time warning on Team invite tokens; fix `on-call` stranded `560px` desktop layout and `"—"` → `"N/A"`; replace `schedules` clickable `<tr>` with keyboard-accessible button/link; clean plain-language error boundaries.

---

## Stage 5 — Verification, Tests & Design QA Gate (Phase 2 Exit Criteria)

| Gate | Command / Tool | Pass Condition |
|---|---|---|
| TypeScript | `npx tsc --noEmit` in `apps/web` | Exit 0, 0 errors |
| ESLint | `npm run lint --prefix apps/web` | Exit 0, 0 new warnings/errors |
| Unit & Component Tests | `npm test --prefix apps/web` | Add tests for `normalizeList`, `Button` 8 states, `Input` `aria-describedby`, `CommandPalette` focus trap + Arrow keys, `ScoreGauge` semantics, preselected-consent default `false`, CSV formula escaping |
| Production Build | `npm run build --prefix apps/web` | Exit 0, all routes compile cleanly |
| Playwright Multi-Viewport + Zoom | Re-run enhanced `playwright_audit.js` | **0 contrast fails (< 4.5:1 / 3:1)**, **0 AA target fails (< 24×24px)**, **0 horizontal overflows** across `320, 390, 768, 1024, 1280, 1440, 1920` + `200%` zoom, **0 console/page errors**, `scan_detail`/`finding_detail`/`reports` render cleanly (no 500 boundary!) |
| Hardcoded Token Audit | Re-run `static_audit.js` | `< 50` hex literals (tokens only in `globals.css`/brand SVG), `0` silent `.catch(() => {})`, `0` raw `/api/v1/` UI leaks, `0` hardcoded `"Veridian"` outside `data/demo-fixtures.ts` |
| Before/After Visual Critique | Side-by-side screenshots in `audit_artifacts/handbook_audit/` | Design lead sign-off on typography, hierarchy, authentic craft, and reduced-scale squint test |
| Honest Human Verification Handoff | Document in `UIUX_HANDBOOK_AUDIT.md` | Keep real human usability testing, NVDA/VoiceOver screen-reader passes, field CrUX CWV, and formal WCAG/ISO conformance marked `REQUIRES HUMAN TEST` |

---

## Explicit Non-Goals (Out of Scope)
- No modifications to `services/api/`, PostgreSQL schemas/migrations, Redis workers, Docker Compose, or backend API routes.
- No fake analytics tracking pixels or third-party telemetry scripts added.
- No fabricated metrics, testimonials, or security certifications.
- Do not claim formal WCAG 2.2 AA or ISO 9241 conformance from automated checks alone.
