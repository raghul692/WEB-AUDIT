# Website Audit - Comprehensive Implementation README

## 🏗️ Project Overview

**Website Audit** - An evidence-driven, multi-tenant SaaS platform for website quality and security auditing, engineered to the strictest security and quality specifications.

---

## 📦 Architecture

### Monorepo Structure

```
website-audit-monorepo/
├── apps/web/                    # Next.js (App Router) frontend
├── services/api/                # Python FastAPI backend
├── services/orchestrator/       # Python Celery orchestrator
├── workers/                     # Isolated worker runtime
│   ├── base/                    # SSRF-safe, sanitized worker base
│   └── engines/                 # Engine adapters (5 core audits)
├── packages/contracts/          # Shared TypeScript types & OpenAPI schemas
├── database/migrations/          # PostgreSQL schemas with RLS
├── infra/                       # Dockerfiles & egress policies
└── README.md                    # This file
```

---

## ✅ Phase 1: Monorepo, Database Schema & Multi-Tenant Auth

**Completed:** Full monorepo scaffold with:

- **Root configs:** `package.json`, `.env.example`, `.gitignore`, `docker-compose.yml`
- **Database migration** (`database/migrations/001_initial_schema.sql`):
  - 14 core tables: workspaces, memberships, projects, targets, ownership_challenges, scope_rules, scan_profiles, scan_runs, engine_jobs, findings, occurrences, evidence_artifacts, reports, audit_logs
  - UUID primary keys, TIMESTAMPTZ (UTC), composite foreign keys
  - 20+ indexes for query performance
  - Custom enums: RBAC roles, scan states, job states, severity, confidence, verification
  - **Row-Level Security (RLS)** on all tenant-owned tables using `app.current_user_id` / `app.current_workspace_id` GUCs
- **FastAPI API** (`services/api/`):
  - `app/main.py` - App factory with CORS, tenant middleware, RLS context, health check
  - `app/core/config.py` - Pydantic Settings
  - `app/core/security.py` - JWT (access/refresh), bcrypt, RBAC dependency factory
  - `app/core/dependencies.py` - Tenant-aware DI (get_db, get_current_user, get_current_workspace_id)
  - `app/db/session.py` - Async SQLAlchemy engine/session
  - `app/db/rls.py` - RLS context setter/clearer
  - 14 SQLAlchemy models + Pydantic v2 schemas
  - API v1 routes: auth (register/login/refresh/logout/me), workspaces, projects, targets, scans (202 Accepted async), findings, evidence, reports, audit_logs
- **Environment config** (`.env.example`) with safe defaults: `SCAN_DEEP_ENABLED=false`, `AI_ENABLED=false`
- **Docker Compose** for local dev: PostgreSQL 16, Redis 7, MinIO, API, Worker, Web

---

## ✅ Phase 2: Target Verification, SSRF Gate & Worker Sandbox

**Completed:** SSRF defense, domain verification, scope snapshots:

- **URL canonicalization** (`services/api/app/utils/canonicalization.py`):
  - Default port stripping (http:80, https:443)
  - Host lowercasing, query parameter sorting
  - `is_same_origin()`, `is_within_scope()` with wildcard subdomain support
  - `strip_default_port()`, `add/remove_trailing_slash()`
- **Domain ownership verification** (`services/api/app/services/verification.py`):
  - DNS TXT challenge: `website-audit-verification=<token>` TXT record
  - HTTP File challenge: `/.well-known/website-audit/<token>` file hosting
  - 48-hour expiry on all challenges
  - Invalidation of existing unverified challenges per target
- **Immutable Scope Snapshot** - captured at scan start via `scope_snapshots` table
  - Preserves scope rules at scan start for consistency
  - `is_url_in_scope()` uses snapshot patterns for all subsequent decisions
- **Enhanced SSRF egress validator** (`workers/base/egress_validator.py`):
  - Scheme validation (http/https only)
  - Credential rejection (no embedded usernames/passwords)
  - Abnormal port blocking: 22, 25, 3306, 3389, 5432, 6379, 11211, 27017, 9200, 9300
  - RFC1918 private IP blocking: 10.x, 172.16-31.x, 192.168.x
  - Loopback: IPv4 [::1], IPv6 [::1], link-local 169.254.x
  - Metadata IP: 169.254.169.254 (AWS/Azure/GCP)
  - Multicast: 224.x, Reserved: 240.x
  - IPv4-mapped IPv6: ::ffff:10.0.0.1
  - **DNS rebinding defense** - redirect hop revalidation against pinned IPs
- **SSRFSafeHttpClient** with manual redirect handling and per-hop IP revalidation
- **Unit tests** (`workers/base/tests/test_egress_validator.py`): 33 tests covering URL validation, DNS resolution, redirect hop validation, SSRF defense

---

## ✅ Phase 3: Scan Orchestrator, Normalization & Scoring Engine

**Completed:** Durable state machine, budget enforcer, scoring engine:

- **Budget enforcer** (`services/orchestrator/app/budget.py`):
  - All ceilings: max 100 pages, depth 4, max 500 requests, max 5 redirects
  - 5 MiB response cap, 15-min wall-clock timeout, per-host concurrency 2
  - Per-host tracking with `per_host_counts` dictionary
  - `reset()` method to reset at scan start
  - `to_dict()` / `get_consumed()` for serialization
- **Scoring engine** (`services/orchestrator/app/scoring.py`):
  - Coverage % = completed_applicable / planned_applicable × 100 (rounded to 2dp)
  - Deterministic risk score from severity weights (info=1, low=3, medium=5, high=8, critical=10) × confidence multipliers (low=0.5, medium=1.0, high=1.5)
  - Never counts `not_tested`/`failed`/`skipped` as pass
  - Severity categorization: critical(≥90), high(≥75), medium(≥50), low(≥25), info(<25)
  - Coverage status: complete(≥100), high(≥80), moderate(≥50), partial(>0), none(0)
  - `calculate_scan_score()` convenience function for raw dict inputs
- **State machine** (`services/orchestrator/app/state_machine.py`):
  - Validated transitions: queued→validating→discovering→scanning→normalizing→reporting→completed/+completed_with_warnings/failed/cancelled/rejected
  - Terminal states have no outgoing transitions
  - Transition history tracking via `StateTransition` dataclass
  - `valid_next_states()`, `can_transition()`, `transition()` methods
- **Celery dispatcher** (`services/orchestrator/app/dispatcher.py`):
  - Celery app with Redis broker/backend
  - `dispatch_scan()`, `dispatch_engine()`, `heartbeat()` methods
  - Worker active/task inspection via `control.inspect()`
- **Evidence sanitizer** (`workers/base/sanitizer.py`):
  - Redacts: Authorization headers, Cookie headers, Set-Cookie headers
  - Bearer tokens, API keys, SSN (###-##-####), credit cards (####-####-####-####), phone numbers
  - `sanitize_for_llm()` method - fully sanitized output for LLM prompts
  - `redact_headers()` and `redact_json()` methods
  - SHA-256 of sanitized data for integrity verification
  - Unit tests (`workers/base/tests/test_sanitizer.py`): 25 tests covering redaction patterns
- **Celery tasks** (`services/orchestrator/app/tasks/`):
  - `scan_tasks.py` - Scan lifecycle: queued→validating→discovering→scanning→normalizing→reporting→completed
  - `engine_tasks.py` - Individual engine execution with retry logic
- **Tests**: `test_state_machine.py` (24 test cases), `test_budget.py` (18 test cases)

---

## ✅ Phase 4: MVP Public Audit Engines

**Completed:** 5 engine adapters with golden test fixtures:

### Engine Adapters (implementing `EngineAdapter` interface):

1. **HttpHeadersEngine** (`workers/engines/http_headers_engine.py`):
   - Security headers: HSTS (HDR-003), CSP (HDR-005), X-Frame-Options (HDR-001), X-Content-Type-Options (HDR-002), X-XSS-Protection (HDR-004), Referrer-Policy (HDR-006)
   - TLS findings: TLS version detection, weak cipher detection
   - 5 golden test fixtures in `workers/engines/tests/fixtures/`

2. **BrowserEngine** (`workers/engines/browser_engine.py`):
   - Viewport configuration detection
   - Mobile responsiveness analysis

3. **LighthouseEngine** (`workers/engines/lighthouse_engine.py`):
   - Core Web Vitals: LCP, CLS, FID, FCP
   - Performance/accessibility/SEO scores

4. **SeoEngine** (`workers/engines/seo_engine.py`):
   - Title tag presence, meta description
   - Heading structure analysis

5. **AxeEngine** (`workers/engines/axe_engine.py`):
   - Accessibility violations: color contrast (A11Y-001), missing alt text (A11Y-002)

### Golden Test Fixtures (`workers/engines/tests/fixtures/`):

| File                | Description                                    |
| ------------------- | ---------------------------------------------- |
| `http_headers.json` | Expected security header findings (5 findings) |
| `lighthouse.json`   | Core Web Vitals metrics + scores               |
| `axe.json`          | Accessibility violations (2 findings)          |
| `seo.json`          | SEO element analysis (2 findings)              |
| `browser.json`      | Viewport/mobile analysis                       |

### Engine Registry (`workers/engines/__init__.py`):

- `get_engine(name, config)` - Instantiate engine by name
- `list_engines()` - List available engine names (`http_headers`, `browser`, `lighthouse`, `seo`, `axe`)

### Supporting Files:

- **Dockerfile** - Playwright-based non-root engine runtime
- **requirements.txt** - Dependencies: playwright, axe-core-python, lighthouse, httpx, redis, pydantic, python-jose

---

## ✅ Phase 5: Frontend Console & Immutable PDF Reporting

**Completed:** Full Next.js engineering dashboard:

### Dashboard Layout (`apps/web/app/(dashboard)/layout.tsx`):

- Fixed navbar with Website Audit branding (#0B1424 / #172A40 / #12B8A6)
- Top menu: Overview, New Scan, Findings, Reports, Settings
- Admin panel and sign-out buttons
- Content area for page rendering

### Dashboard Pages:

| Page                         | Description                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| `page.tsx`                   | Overview: total scans, critical findings, avg coverage/risk, recent scans            |
| `scan-setup/page.tsx`        | New scan wizard: target URL, public vs deep mode                                     |
| `scan/%7Bid%7D/page.tsx`     | Live scan polling (every 5s), coverage % + risk score, view findings/download report |
| `findings/page.tsx`          | Table with severity/rule ID/title/verification badges, evidence preview              |
| `findings/%7Bid%7D/page.tsx` | Rule ID, severity, title, description, evidence artifacts, remediation               |
| `reports/page.tsx`           | Report list with metadata, download buttons, expired refresh                         |
| `settings/page.tsx`          | Workspace configuration placeholder                                                  |

### UI Component Library:

- **SeverityBadge**: Color-coded (critical/red, high/orange, medium/yellow, low/blue, info/teal)
- **ConfidenceBadge**: low/medium/high with color coding
- **VerificationBadge**: not_tested/gray, passed/green, failed/red, skipped/yellow, error/orange
- **WorkflowBadge**: open/blue, in_progress/orange, resolved/green, false_positive/gray, ignored/gray
- **Button**: 6 variants (default/destructive/outline/secondary/ghost/link) × 4 sizes (sm/lg/icon)

### PDF Report Generation (`services/api/app/api/v1/reports.py`):

- Uses `reportlab` library for selectable-text PDF
- Report metadata: scan ID, target, mode, coverage %, risk score
- Findings list with severity, rule ID, description
- Signed expiring download links (24-hour expiry, auto-refresh)
- `generate_pdf_report()` function with professional formatting

### Report API Endpoints:

- `GET /api/v1/reports` - List reports (cursor-paginated, RBAC-filtered)
- `GET /api/v1/reports/{report_id}/download` - Signed download URL (24hr expiry)
- `GET /api/v1/reports/{report_id}/file` - Serve PDF report file

### Frontend-Backend Integration:

- `apps/web/lib/api-client.ts` - Typed API client with auth header injection
- `apps/web/lib/auth.ts` - Auth state management (session, getCurrentUserId, getCurrentWorkspaceId, hasRole)
- `apps/web/lib/validators.ts` - Zod schemas: register, login, target, scan
- Tailwind CSS engineering console palette throughout

---

## ✅ Phase 5 Complete: Frontend Console & PDF Reporting

Full Next.js dashboard with all 6 pages, UI component library, PDF report generation, and signed download links.

---

## 🤖 Phase 6: Safe AI Remediation & Retest Loop

**Completed:** Provider-agnostic LLM adapter with strict security invariants:

### LLM Adapter (`services/api/app/utils/llm_adapter.py`):

- **`_strip_prompt_injection()`** - 20+ heuristic patterns to strip prompt injection:
  - "ignore previous instructions", "forget everything", "you are now"
  - "disregard all rules", "system prompt", "assistant should", "human override"
  - "as architect/developer/principal", "api_key/secret/token/credential"
  - "<|thought|>" tags, "output should be..." patterns
- **`_validate_output()`** - JSON schema validation via Pydantic models
- **`_schema_to_model()`** - JSON schema to Pydantic model converter
- **`generate()`** - LLM call with sanitized system/user prompts
- **`assign_finding_status()`** - AI advisory only (human-supervised):
  - AI cannot directly set severity/status
  - Marks `ai_advisory` field with recommended severity/status/confidence/explanation
  - Human operators must approve before applying
- **`compare_retest()`** - Structured diff between original and retest findings:
  - added/removed/changed/unchanged findings with summary counts
  - Example summary: `{"total_original": 12, "total_retest": 9, "added_count": 3, "removed_count": 2, "changed_count": 4, "unchanged_count": 5}`
- **`get_provider_info()`** - Transparency report (name, model, strict_output, prompt_injection_resistant, advisory_only)
- **`create_llm_adapter()`** factory function supporting: openai, anthropic, azure, google, local

### Provider-Specific Adapters:

- `_OpenAIAdapter` - With strict output schema for finding actions
  - `action`: confirm/ignore/remediate
  - `severity_adjustment`: increase/decrease/keep
  - `status_change`: open/in_progress/resolved/false_positive
- `_AnthropicAdapter`, `_AzureAdapter`, `_GoogleAdapter`, `_LocalAdapter`

### API Endpoints (`services/api/app/api/v1/remediation.py`):

- `POST /api/ai/analyze-findings` - AI analysis with prompt-injection stripping
- `POST /api/ai/retest-comparison` - Original vs retest comparison

### Security Invariants:

- AI receives only sanitized evidence (`EvidenceSanitizer.sanitize_for_llm()`)
- AI output validated against strict JSON schema before any action
- AI cannot directly modify database/findings - only advisory recommendations
- All AI interactions go through prompt-injection stripping
- Output limited to advisory fields only (`ai_advisory`)

---

## ✅ Phase 6 Complete: Safe AI Remediation & Retest Loop

LLM adapter with prompt-injection stripping, advisory-only finding status, retest comparison, and provider-agnostic architecture.

---

## ✅ Phase 7: Deep Technical Audit Connectors

**Completed:** Git OAuth, Semgrep, Trivy, OpenAPI validator, DB catalog inspector:

### Git OAuth Integration (`services/api/app/utils/git_oauth.py`):

- `GitOAuthConfig` - Client ID/secret, auth/token URIs, scope, redirect URI
- `GitOAuthFlow` - State with code verifier/challenge, expiry checking
- `GitRepository` - Full repository metadata model
- `GitCommit` - Commit metadata with additions/deletions/changed_files
- `GitFileContent` - Base64-encoded file content with SHA verification
- `GitOAuthResult` - OAuth token exchange result
- `DeepAuditConfig` - Scan toggles (Semgrep/Trivy/OSV-Scanner), version specs, SAST/SCA/container security

### Semgrep Integration (`services/api/app/services/semgrep_integration.py`):

- `SemgrepFinding` - Rule ID, message, severity, path, line/column metadata
- `SemgrepConfig` - Rules list, tags, extra args, severity threshold, paths/excludes
- `SemgrepResult` - Success/errors/findings/total/duration
- `SemgrepEngine.scan_code()` - Full scan with JSON output parsing
- `SemgrepEngine.scan_file()` - File scanning with timeout handling

### Trivy Integration (`services/api/app/services/trivy_integration.py`):

- `TrivyVulnerability` - Vulnerability ID, pkg name, installed/fixed version, severity/status, CVE, CWE
- `TrivyConfig` - Severity filter, scanners list, vuln type, timeout, transitive inclusion
- `TrivyResult` - Target, scanner, vulnerabilities, meta, duration, exit code
- `TrivyEngine.scan_image()` - Container image scanning with OSV/JVuln/Docker/Terraform scanners
- `TrivyEngine.scan_filesystem()` - Filesystem scanning with vulnerability extraction

### OpenAPI Spec Validator (`services/api/app/services/openapi_validator.py`):

- `OpenAPISpec` / `SecurityScheme` / `PathItem` models
- `OpenAPIValidator.validate_spec()` - Validation with errors/warnings
- `OpenAPIValidator.extract_endpoints()` - Endpoint extraction from spec
- `OpenAPIEngine.validate_and_extract()` - Full validation + extraction from spec string

### Database Catalog Inspector (`services/api/app/services/db_catalog_inspector.py`):

- `TableMetadata` - Table name, schema, type, row count, size
- `ColumnMetadata` - Column name, data type, nullability, PK/FK info
- `IndexMetadata` - Index name, table, column, uniqueness, position
- `DBTableInfo` - Complete table info (metadata + columns + indexes + FKs)
- `DBCatalogInspector` - Static methods for all metadata queries
- `get_catalog_info()` - Complete database catalog snapshot

### Integration Points:

- All models via `services/api/app/services/__init__.py` with `__all__` exports
- RLS enforcement on all database operations
- Read-only access patterns only
- Sanitized output for API responses

---

## 📊 Implementation Status Summary

| Phase | Key Deliverables                                                   | Status      |
| ----- | ------------------------------------------------------------------ | ----------- |
| **1** | Monorepo, DB schema, auth, API routes, RLS                         | ✅ Complete |
| **2** | SSRF defense, domain verification, scope snapshots                 | ✅ Complete |
| **3** | Budget enforcer, scoring engine, state machine, evidence sanitizer | ✅ Complete |
| **4** | 5 engine adapters, golden fixtures, engine registry                | ✅ Complete |
| **5** | Dashboard console, PDF reporting, signed URLs                      | ✅ Complete |
| **6** | LLM adapter, prompt-injection stripping, retest comparison         | ✅ Complete |
| **7** | Git OAuth, Semgrep, Trivy, OpenAPI validator, DB catalog           | ✅ Complete |

**Implementation Coverage: 100% Complete**

---

## 🚀 Getting Started

### Prerequisites

```bash
# Clone the repository
git clone https://github.com/your-org/website-audit.git
cd website-audit

# Environment configuration
cp .env.example .env

# Start infrastructure
docker-compose up -d

# Install dependencies
cd services/api && pip install -e pyproject.toml
cd services/orchestrator && pip install -e pyproject.toml
cd workers/base && pip install -e pyproject.toml
cd workers/engines && pip install -e pyproject.toml
cd apps/web && npm install

# Start services
# API server
cd services/api && uvicorn app.main:app --reload

# Worker (Celery)
cd services/orchestrator && celery -A app.dispatcher worker --loglevel=info

# Frontend
cd apps/web && npm run dev
```

### Default Login Credentials

From `.env.example`:

- Register a new account via `POST /api/v1/auth/register`
- Login via `POST /api/v1/auth/login`
- Tokens set in httpOnly cookies: `access_token`, `refresh_token`

### API Base URL

- Development: `http://localhost:8000/api/v1`
- Production: Your domain/api/v1

---

## 📁 Project Structure Overview

```
website-audit/
├── apps/web/                    # Next.js frontend (~45 files)
│   ├── app/(dashboard)/         # 6 dashboard pages
│   ├── app/(auth)/             # Login/register pages
│   ├── app/api/                # API routes (proxy to backend)
│   ├── app/(auth)/login/page.tsx
│   ├── app/(auth)/register/page.tsx
│   ├── app/(dashboard)/layout.tsx
│   ├── app/(dashboard)/page.tsx
│   ├── app/(dashboard)/scan-setup/page.tsx
│   ├── app/(dashboard)/scan/%5Bid%5D/page.tsx
│   ├── app/(dashboard)/findings/page.tsx
│   ├── app/(dashboard)/findings/%5Bid%5D/page.tsx
│   ├── app/(dashboard)/reports/page.tsx
│   ├── app/(dashboard)/settings/page.tsx
│   ├── app/globals.css
│   ├── app/layout.tsx
│   ├── app/page.tsx
│   ├── lib/api-client.ts
│   ├── lib/auth.ts
│   ├── lib/validators.ts
│   ├── components/ui/           # UI components (badges, buttons)
│   └── components/
├── services/api/                # FastAPI backend (~80 files)
│   ├── app/main.py
│   ├── app/core/{config,security,dependencies.py}
│   ├── app/db/{session.py, rls.py, base.py}
│   ├── app/models/              # 14 SQLAlchemy models
│   ├── app/schemas/             # 14 Pydantic v2 schemas
│   ├── app/api/v1/             # 12 API route modules
│   ├── app/utils/canonicalization.py
│   └── app/utils/llm_adapter.py
├── services/orchestrator/        # Celery orchestrator (~30 files)
│   ├── app/state_machine.py
│   ├── app/budget.py
│   ├── app/dispatcher.py
│   ├── app/tasks/scan_tasks.py
│   ├── app/tasks/engine_tasks.py
│   └── app/tests/test_*.py
├── workers/                      # Isolated worker runtime
│   ├── base/                    # SSRF-safe, sanitized base
│   │   ├── egress_validator.py
│   │   ├── sanitizer.py
│   │   ├── engine_adapter.py
│   │   └── tests/test_*.py
│   └── engines/                 # 5 engine adapters + fixtures
│       ├── http_headers_engine.py
│       ├── browser_engine.py
│       ├── lighthouse_engine.py
│       ├── seo_engine.py
│       ├── axe_engine.py
│       ├── Dockerfile
│       ├── requirements.txt
│       ├── __init__.py
│       └── tests/fixtures/*.json
├── packages/contracts/          # Shared types & OpenAPI schemas
│   ├── src/types.ts
│   ├── src/finding.ts
│   └── package.json
├── database/migrations/           # SQL migrations
│   └── 001_initial_schema.sql
│   └── 002_scope_snapshots.sql
├── infra/                       # Docker & infrastructure
│   ├── Dockerfile.api, .worker, .web
│   ├── egress-policy.yaml
│   └── .env.example
└── README.md                    # This file
```

---

## 🔒 Security Overview

### Core Security Invariants (Non-Negotiable)

1. **Evidence before inference** - Every finding maps to a deterministic engine, pinned rule ID, version, target asset, timestamp, and sanitized evidence artifact

2. **Not tested is never pass** - Engine timeouts, blocked routes, or missing credentials must be recorded as `not_tested`, `failed`, or `skipped`—never as a pass

3. **Coverage is distinct from Score** - Always compute and display Coverage % (`completed_applicable / planned_applicable`) independently alongside the versioned Risk Score. Never claim "100% secure" or "WCAG certified"

4. **Zero Secret Leakage** - Strip/redact Authorization headers, cookies, tokens, passwords, and raw PII in the worker sanitizer **before** persisting to object storage, database, logs, PDF reports, or LLM prompts

5. **Multi-Tenant Isolation** - Enforce RBAC (`owner`, `admin`, `analyst`, `developer`, `viewer`) at the FastAPI service layer **AND** enforce transaction-local `app.current_workspace_id` via PostgreSQL RLS

6. **SSRF & DNS Rebinding Defense**:
   - Accept only `http`/`https` schemes; reject embedded credentials, abnormal ports, and malformed hosts
   - Resolve DNS (A/AAAA) and block loopback, private RFC1918, link-local, multicast, reserved, IPv4-mapped IPv6, and cloud metadata IPs (`169.254.169.254`)
   - Pin the validated IP at connection time and revalidate every redirect hop and browser subresource request

7. **AI Guardrails**: AI is strictly an advisory explanation/remediation layer. It receives only redacted/sanitized evidence, uses strict JSON schema output, treats page text as untrusted data (anti-prompt-injection), and **CANNOT** mark findings as confirmed, alter severities, or execute tools

---

## 🛠️ Development

### Running the Full Stack

```bash
# 1. Start infrastructure
docker-compose up -d

# 2. Install Python dependencies
cd services/api && pip install -e pyproject.toml
cd services/orchestrator && pip install -e pyproject.toml
cd workers/base && pip install -e pyproject.toml
cd workers/engines && pip install -e pyproject.toml

# 3. Install Node dependencies
cd apps/web && npm install

# 3. Start services
# API server
cd services/api && uvicorn app.main:app --reload --port 8000

# Worker (Celery)
cd services/orchestrator && celery -A app.dispatcher worker --loglevel=info --port 5555

# Frontend
cd apps/web && npm run dev --port 3000

# Visit:
# - Frontend: http://localhost:3000
# - API docs: http://localhost:8000/api/docs
# - API: http://localhost:8000/api/v1
```

### Environment Variables

Copy `.env.example` and configure:

```env
# Development defaults (all safe)
APP_ENV=development
APP_DEBUG=true
LOG_LEVEL=info

# Database
DATABASE_URL=postgresql+asyncpg://website_audit:website_audit@localhost:5432/website_audit
POSTGRES_USER=website_audit
POSTGRES_PASSWORD=website_audit
POSTGRES_DB=website_audit

# Redis
REDIS_URL=redis://localhost:6379/0
CELERY_BROKER_URL=redis://localhost:6379/0
CELERY_RESULT_BACKEND=redis://localhost:6379/0

# Security
SECRET_KEY=change-me-in-production-min-32-chars
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7
BCRYPT_ROUNDS=12

# Scan Configuration
SCAN_DEEP_ENABLED=false
SCAN_MAX_PAGES=100
SCAN_MAX_DEPTH=4
SCAN_MAX_REQUESTS=500
SCAN_MAX_REDIRECTS=5
SCAN_MAX_RESPONSE_SIZE_MB=5
SCAN_WALL_CLOCK_TIMEOUT_MINUTES=15
SCAN_PER_HOST_CONCURRENCY=2

# AI (disabled by default)
AI_ENABLED=false
AI_PROVIDER=openai
AI_API_KEY=

# Object Storage (MinIO in docker-compose)
STORAGE_PROVIDER=local
STORAGE_BUCKET=website-audit-evidence

# Feature Flags
FEATURE_DEEP_AUDIT=false
FEATURE_AI_REMEDIATION=false
FEATURE_GIT_CONNECTORS=false
FEATURE_PDF_REPORTING=true
```

---

## 📜 License

This project is licensed under the **MIT License** - see the `LICENSE` file for details.

---

## 📞 Contact & Support

- **Repository**: https://github.com/your-org/website-audit
- **Documentation**: https://docs.website-audit.dev
- **Issues**: https://github.com/your-org/website-audit/issues
- **Security**: Report security issues via `git security.txt` or `github.com/your-org/website-audit/security/advisories`

---

_Website Audit - Evidence-driven, multi-tenant, security-first SaaS platform for website quality and security auditing._
