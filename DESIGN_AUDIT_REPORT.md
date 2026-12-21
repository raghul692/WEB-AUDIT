# 3-Way Design, Accessibility & Functional Regression Audit Report

**Project:** Website Audit (`apps/web` + `services/api`)  
**Audit Date:** 2026-12-17  
**Auditor:** Staff Product Designer / Accessibility Auditor / Senior Frontend Engineer  
**Sources Compared:**
1. **Local Design Reference:** `./stitch_audit_console_design_system/` (48 extracted HTML directories)
2. **Live Stitch MCP:** `StitchMCP` project `projects/14242139280477987548` (*Audit Console Design System*, updated `2026-12-17T14:10:47Z`)
3. **Current Codebase:** `apps/web/` (Next.js 15 App Router, React 19, Tailwind CSS, TanStack Query, Zod), `services/api/app/api/v1/` (FastAPI v1 routers), and `./Website_Audit_IEEE_Master_Spec .pdf`

> **Remediation Status (2026-12-17):** Batches 1, 2, 3, 4A, 4B, and 4C are complete and verified against TypeScript (`npx tsc --noEmit`), Jest (`4/4` suites, `18/18` tests), ESLint (`next lint`), production Next build (`next build`, 41 static + dynamic routes), and 5-viewport Playwright QA (`100/100` checks across `320px`, `390px`, `768px`, `1024px`, `1440px` with mocked `/api/v1/*` JSON responses). Stitch MCP `screenshot: {}` was empty on all 48 nodes, so pixel-to-Stitch diff remains `NOT VERIFIED`.

---

## Executive Summary & 3-Way Parity Counts

| Source | Screens / Routes | Alignment Status | Notes |
|---|---|---|---|
| **Live Stitch MCP (`14242139280477987548`)** | 48 screens | `PASS` (HTML) / `NOT VERIFIED` (Screenshots) | Clean HTML retrieved via `download_file`; `designTheme: {}`; `screenshot: {}` on all 48 entries |
| **Local Design Package (`./stitch_audit_console_design_system/`)** | 48 directories | `PASS` (1:1 Content) / `DRIFT` (Archive CSS) | Identical 48-screen inventory; zip HTML contains Stitch `data-stitch-css-vh` archive CSS (`apps/web` has `0` artifacts) |
| **App Codebase (`apps/web/app/`)** | 55 `page.tsx` routes (`app/` routes including 6 new context sub-routes) + `error.tsx` + `not-found.tsx` | `FIXED & VERIFIED` | All Batch 1–4C UI fixes, context sub-routes, governance modals, WCAG 2.2 AA table/tab roles, and mobile overflow fixes verified; Domain Proof Revocation backend persistence remains pending (`DELETE /targets/{id}/verification` absent on FastAPI) |

---

## Prioritized Issues Table

| ID | Priority | Status | Dimension | Location (File : Line) | Resolution Summary & Evidence |
|---|---|---|---|---|---|
| **P0-1** | `P0` | `FIXED & VERIFIED` | Copy & Honesty | `apps/web/components/verification-badge.tsx` | `confirmed` -> `#30A46C`, `likely` -> `#60A5FA`, `potential` -> `#D9B236`, `not_reproducible` -> neutral `#A0A3AD`. Verified via Jest (`primitives.test.tsx`). |
| **P0-2** | `P0` | `FIXED & VERIFIED` | Interactive / Security | `apps/web/app/(dashboard)/dashboard/webhooks/page.tsx`, `apps/web/lib/validators.ts` | Client-side SSRF preflight (`validateWebhookUrl` parsing `new URL().hostname`, blocking `http://`, creds, `localhost`, loopback, RFC1918, link-local, metadata, IPv6 private/mapped); server DNS/redirect egress checks remain authoritative. Verified via Jest (`validators.test.ts`). |
| **P0-3** | `P0` | `FIXED & VERIFIED` | API Contract | `apps/web/app/(dashboard)/dashboard/webhooks/page.tsx` | Replaced `"finding.critical"` with `"finding.created"` (`"Finding created (all severities)"`) and normalized `response_code ?? response_status`, `attempt_number ?? attempt_count`, `tried_at ?? created_at`. Verified via `tsc --noEmit`. |
| **P0-4** | `P0` | `FIXED & VERIFIED` | API Contract | `apps/web/app/(dashboard)/dashboard/developer/page.tsx` | Matched `?name=`, `res.secret || res.api_key || res.key`, `k.key_prefix ?? k.prefix` + 2-step Show-Once reveal modal prepending prefix-only row and locking Escape/backdrop close during reveal. Verified via `tsc` + `primitives.test.tsx`. |
| **P0-5** | `P0` | `FIXED & VERIFIED` | API Contract | `apps/web/app/(auth)/invitations/accept/page.tsx` | Fixed to pass `?token=${encodeURIComponent(...)}` matching FastAPI `workspaces.py:229` (tracked backend follow-up logged below). Verified via `tsc --noEmit`. |
| **P0-6** | `P0` | `FIXED & VERIFIED` | Security / Error Boundary | `apps/web/app/error.tsx` | Removed raw `error?.message` from `500_fault` `<ErrorBoundaryPanel>` so stack/runtime internals stay suppressed. |
| **P0-7** | `P0` | `FIXED & VERIFIED` | Interactive / Honesty | `apps/web/app/(dashboard)/dashboard/findings/[id]/page.tsx`, `apps/web/lib/finding-governance.ts` | Kept `Resolved` disabled unless compatible retest passed/verified fix OR operator completes Manual Resolution modal (`manual_resolution_approved: true` + mandatory rationale + actor). `not_reproducible` never bypasses verification. Verified via Jest (`finding-governance.test.ts`). |
| **P0-8** | `P0` | `FIXED & VERIFIED` | Honesty Metrics | `apps/web/components/ui/score-gauge.tsx`, `dashboard/page.tsx`, `scans/page.tsx`, `analytics/page.tsx`, `projects/[id]/page.tsx` | Renders `"N/A"` instead of `"--"`/`"—"` when score/coverage is null or zero applicable checks. Verified via Jest (`primitives.test.tsx`). |
| **P1-1** | `P1` | `FIXED & VERIFIED` | Design Tokens | `apps/web/tailwind.config.ts` | Replaced `cobalt.600` `#3B82F6` with `#3A6FD8`, locking `#0B0B0D` + `#4B83F2` Obsidian Specular tokens (`0` `#3B82F6` hits across repo). |
| **P1-2** | `P1` | `FIXED & VERIFIED` | Typography & Deps | `apps/web/app/layout.tsx`, `apps/web/package.json` | Restricted `Geist` to weights `["400", "500", "600"]`; removed unused `@fontsource/jetbrains-mono` and `@fontsource/plus-jakarta-sans`. |
| **P1-3** | `P1` | `FIXED & VERIFIED` | Anti-Slop Copy | `scan/[id]/page.tsx`, `on-call/page.tsx`, `lib/api-client.ts` | Removed all `"Mission Control"` UI/copy references (`0` grep hits across codebase). |
| **P1-4** | `P1` | `FIXED & VERIFIED` | Domain Honesty | `apps/web/app/(public)/demo/page.tsx`, `apps/web/app/shared/[token]/page.tsx` | Added visible `"Synthetic Demo Data"` badges/disclosures on public demo and guest demo snapshot (`token === "demo"`). |
| **P1-5** | `P1` | `FIXED & VERIFIED` | 9-State / Spinners | `globals.css`, `button.tsx`, `skeleton.tsx`, `google/callback/page.tsx` | Replaced circular `animate-spin` spinners (`0` grep hits) and `animate-pulse` with `.obsidian-shimmer-track` linear shimmer bars; enabled `disabled:cursor-not-allowed` + `enabled:hover:`. Verified via `primitives.test.tsx`. |
| **P1-6** | `P1` | `FIXED & VERIFIED` | Interactive Regression | `findings/page.tsx`, `scans/page.tsx`, `evidence/page.tsx`, `audit-logs/page.tsx`, `scan/[id]/engines/page.tsx` | Filter tabs recalculate counts dynamically from live data arrays and render `({count})` with `tabular-nums`. |
| **P1-7** | `P1` | `FIXED & VERIFIED` | Empty States | `findings/page.tsx`, `projects/[id]/findings/page.tsx`, `scan/[id]/evidence/page.tsx`, `command-palette.tsx` | Added `"No findings: review coverage; do not infer absence of risk"` and composed empty states with recovery CTAs (`Reset filters`, `Clear search`, `New scan`). |
| **P1-8** | `P1` | `FIXED & VERIFIED` | `Cmd+K` Jump | `command-palette.tsx`, `findings/page.tsx` | Command Palette queries live findings, navigates via `?highlight={id}&reset_filters=1`, resets conflicting active filters, opens inspector, and scrolls target row into view. |
| **P1-9** | `P1` | `FIXED & VERIFIED` | Scan Compare | `scan/[id]/compare/page.tsx`, `lib/compare-utils.ts` | Added Run A/B selectors, `Swap A <-> B` button flipping run order & delta sign, and mode/scope mismatch guard suppressing score delta to `"N/A"`. Verified via Jest (`compare-utils.test.ts`). |
| **P1-10** | `P1` | `FIXED & VERIFIED` | Modal / Drawer Focus | `modal.tsx`, `slide-over-drawer.tsx`, `use-dialog-focus.ts` | Extracted `useDialogFocus` hook providing open-focus, Tab/Shift+Tab trapping, and focus restore on close across both Modals and Drawers. Verified via `primitives.test.tsx`. |
| **P1-11** | `P1` | `FIXED & VERIFIED` | Disabled Action Guards | `integrations/page.tsx`, `projects/[id]/integrations/page.tsx`, `webhooks/page.tsx` | Disabled Test/Send actions on `revoked`/`unlinked`/`paused`/`disconnected` items (`disabled` + `aria-disabled` + reduced opacity), added `Send Test Event` button on Webhooks, and fixed `spec.spec_version \|\| spec.version`. |
| **P1-12** | `P1` | `FIXED & VERIFIED` | Reports & TTL | `reports/page.tsx`, `scan/[id]/report/page.tsx` | Added status column/badge (`ready`/`generating`/`failed`), disabled Download PDF & Share when non-ready, and added `24h`/`48h`/`7d` TTL radio selector with matching unit banner. |
| **P1-13** | `P1` | `FIXED & VERIFIED` | Billing / GSTIN | `billing/page.tsx` | Marked `Pro` as `Current Plan`, disabled quote submission when active `Current Plan + same billing cycle` is selected, and enforced strict 15-char `validateIndianGstin` when non-empty. Verified via Jest (`validators.test.ts`). |
| **P1-14** | `P1` | `FIXED & VERIFIED` | Responsive Tables | 13 table pages across `dashboard/` & `(public)/trust` | Added `overflow-x-auto`, `min-w-0 max-w-full` filter wrappers, and mobile Playwright verification (`0` horizontal overflows across all 20 routes at `320px` and `390px`). |
| **P1-15** | `P1` | `FIXED & VERIFIED` | WCAG 2.2 AA Keyboard | Interactive tables & filter/context strips | Added `role="grid"`, `tabIndex={0}`, `aria-selected`, and `Enter`/`Space` row activation on interactive tables; added `role="tablist"`, `role="tab"`, and `aria-selected` on filter/context strips. |
| **P1-16** | `P1` | `FIXED & VERIFIED` | Code Hygiene | `apps/web/data/demo-fixtures.ts`, `findings/[id]/page.tsx`, `integrations/page.tsx` | Extracted shared demo/preview constants into `apps/web/data/demo-fixtures.ts`; eliminated all `: any` / `as any` leaks (`0` grep hits). |
| **P1-17** | `P1` | `FIXED & VERIFIED` | Scan Stop Reasons | `apps/web/app/(dashboard)/dashboard/scan/[id]/page.tsx` | Added explicit `resolveStopReason` banner mapping terminal failure/stop states (`policy rejected`, `budget exhausted`, `target refusal`, `infrastructure failure`, `cancelled`, `expired`). |
| **P2-1** | `P2` | `FIXED & VERIFIED` | Context Sub-Routes | `lib/subnav.ts`, `projects/[id]/{scans,findings,integrations,targets/[targetId]}/page.tsx` | Implemented all 4 missing Project Context sub-routes (`Scans`, `Findings`, `Integrations`, single `Target` detail) and unified `buildProjectSubnav` across all 7 Project siblings. |
| **P2-2** | `P2` | `FIXED & VERIFIED` | Context Sub-Routes | `lib/subnav.ts`, `scan/[id]/{evidence,report}/page.tsx` | Implemented `Evidence` and `Report` Scan sub-routes (`Coverage & Engines` unified) and shared `buildScanSubnav` across all 6 Scan siblings. |
| **P2-3** | `P2` | `FIXED & VERIFIED` | Context Tabs | `apps/web/app/(dashboard)/dashboard/findings/[id]/page.tsx` | Implemented 5 Finding Context tabs: `Summary`, `Evidence`, `Occurrences / Affected Assets`, `Retest`, and `Activity`. |
| **P2-4** | `P2` | `FIXED & VERIFIED` (UI) / `PENDING` (Revoke Backend) | Governance Modals | `components/finding-governance-modals.tsx`, `components/domain-revocation-modal.tsx`, `findings/[id]/page.tsx`, `targets/` | Implemented all 4 Finding Governance Modals (`Severity Override`, `Risk Acceptance with expiry`, `False-Positive Dispute`, `Assignment / SLA / Git link / Manual Resolution`) + `DomainRevocationModal` (honestly disabled pending `DELETE /api/v1/targets/{id}/verification` on FastAPI). |
| **P2-5** | `P2` | `PARTIAL` (`100/100` Playwright `[PASS]`; Stitch PNG Diff `NOT VERIFIED`) | Visual QA & Viewports | `qa_5_viewports.mjs`, screenshots in conversation artifacts | Verified `20` routes across `[320, 390, 768, 1024, 1440]` (`100/100` checks passed, `0` console/page errors, `0` horizontal overflow, single `<h1>`). Pixel comparison against Stitch MCP PNGs remains `NOT VERIFIED` (`screenshot: {}`). |
| **P3-1** | `P3` | `FIXED & VERIFIED` | Numeric Polish | `analytics/page.tsx`, `billing/page.tsx`, `projects/[id]/page.tsx`, `projects/[id]/scope/page.tsx`, `trust/page.tsx` | Applied consistent `tabular-nums` on scores, counts, pricing, GST breakdowns, and timestamps. |

---

## Remaining Tracked Backend Follow-Up Items (Post-Migration API Hardening)
1. **Migrate Query Tokens/Params to JSON Bodies (`P1` Security Hygiene):** FastAPI currently expects query parameters on `POST /api/v1/workspaces/invitations/accept?token=...` (`workspaces.py:229`) and `POST /api/v1/workspaces/{id}/api-keys?name=...` (`workspaces.py:348`). Frontend matches live FastAPI contracts today, but backend routes should migrate to JSON bodies (`InvitationAcceptRequest`, `ApiKeyCreateRequest`) so tokens and metadata stay out of proxy access logs.
2. **Add `DELETE /api/v1/targets/{target_id}/verification` (`P2`):** Required before enabling the live confirm action inside `DomainRevocationModal`.
3. **Add `POST /api/v1/webhooks/{webhook_id}/test` (`P2`):** Enables live synthetic ping delivery from the `Send Test Event` action on `webhooks/page.tsx` (currently surfaces honest preflight notice on `404`/`405`).
