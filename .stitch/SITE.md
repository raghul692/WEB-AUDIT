# SITE.md — Website Audit Identity & External Architecture Constitution

## 1. Core Identity
- **Project Name**: Website Audit (`webaudit`)
- **Mission**: Bounded, evidence-driven web security, performance, and accessibility auditing with SSRF egress isolation, redacted artifacts, deterministic posture scoring, and tamper-evident PDF snapshots.
- **Target Audience**: AppSec engineers, platform/release engineers, DevSecOps operators, and compliance auditors.
- **Voice**: Technical, precise, transparent, active voice—no filler hype or vague security claims.

## 2. Visual Language
- **Vibe (Adjectives)**: Forensic, Architectural, High-Contrast (`Warm Graphite Instrument`).
- **Palette Tokens**:
  - Canvas: `#171614` | Rail: `#1D1C19` | Sheet: `#21201C` | Code Well: `#11100E`
  - Glass Instrument: `rgba(33, 32, 28, 0.8)` + `blur(14px)` + specular `1px` inset hairline (`prefers-reduced-transparency: reduce` solid fallback)
  - Primary Accent: `#E2944B` (Copper-Amber) | Verified Teal: `#6AD2BA` | Critical Coral: `#FF948E`
- **Typography**: `Bricolage Grotesque` (Display), `IBM Plex Sans` (UI/Body), `JetBrains Mono` (Tokens/Slugs/SHA-256), `Noto Sans Tamil`.

## 3. Architecture & File Structure
- **Root App**: `apps/web/app/`
  - Single-stage architectural authentication shell: `apps/web/components/shells/auth-split-shell.tsx`
  - Public layout shell: `apps/web/components/shells/public-shell.tsx`
  - Authentication UI primitives: `apps/web/components/ui/input.tsx`, `apps/web/components/ui/password-strength.tsx`, `apps/web/components/ui/skeleton.tsx`, `apps/web/components/google-signin-button.tsx`
- **Navigation Strategy**: Single centered `.glass-instrument` focal stage for `(auth)` routes (zero distracting right-side `<aside>`), sleek top utility bar (`Trust Center`, `Security`, home link), and cohesive footer links (`/terms`, `/privacy`, `/trust`, `/trust/security`).

## 4. Live Sitemap
- `[x]` `/` — Landing showcase & Quick Surface Audit launcher
- `[x]` `/login` — Workspace Sign In & Google OAuth entry
- `[x]` `/register` — Workspace Creation & Password Strength validation
- `[x]` `/forgot-password` — 3-step self-service password recovery & reset
- `[x]` `/verify-email` — Single-use email verification handshake
- `[x]` `/mfa` — RFC 6238 TOTP setup & recovery codes vault
- `[x]` `/invitations/accept` — Email-bound RBAC team invitation acceptance
- `[x]` `/onboarding` — 3-step workspace & initial project provisioning
- `[x]` `/auth/google/callback` — BFF Google OAuth token exchange
- `[x]` `/workspaces` — Multi-tenant workspace switcher directory
- `[x]` `/workspace-suspended` — Workspace suspension notice & recovery links
- `[x]` `/trust`, `/trust/security`, `/privacy`, `/terms` — Public trust & governance routes
- `[x]` `/shared/[token]` — External guest encrypted/frozen report portal
- `[x]` `/dashboard/**` — Authenticated workspace instrumentation console

## 5. Roadmap (Auth & External Portal Track)
- **High Priority**: Remove two-column right-side aside clutter, deliver centered `.glass-instrument` single-stage shell, upgrade `/login`, `/register`, `/forgot-password`, password visibility toggle, password strength meter, and `GoogleSignInButton`.
- **Medium Priority**: Harmonize `/verify-email`, `/mfa`, `/invitations/accept`, `/onboarding`, `/auth/google/callback`, `/workspaces`, `/workspace-suspended`, and `AuthCardSkeleton`.
- **Low Priority**: Align `PublicShell`, `/trust`, `/trust/security`, `/privacy`, `/terms`, `/error`, and `/not-found` with `.glass-instrument` chrome and full 5-viewport Axe verification.

## 6. Creative Freedom Guidelines
- Reserve `.glass-instrument` exclusively for overlay/stage/header surfaces; keep dense inputs (`#11100E`) and tabular metrics high-contrast and opaque for WCAG 2.2 AA compliance.
- Strictly zero `/pricing` or billing links (`free-navigation.test.tsx`).
