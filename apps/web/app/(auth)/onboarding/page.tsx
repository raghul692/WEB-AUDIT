"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { setStoredWorkspaceId } from "@/lib/auth";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INTENT_OPTIONS = [
  {
    id: "appsec",
    title: "Product Security & AppSec",
    desc: "Deep authenticated scans, RLS verification, and deterministic retest evidence.",
  },
  {
    id: "platform",
    title: "Platform & Release Engineering",
    desc: "CI/CD release gates, scheduled regression runs, and webhook alerts.",
  },
  {
    id: "compliance",
    title: "Client Audits & Compliance",
    desc: "Isolated client projects, frozen PDF snapshots, and watermarked guest reports.",
  },
] as const;

export default function WorkspaceOnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [intent, setIntent] = useState("appsec");
  const [wsName, setWsName] = useState("");
  const [wsSlug, setWsSlug] = useState("");
  const [region, setRegion] = useState("ap-south-1");
  const [projectName, setProjectName] = useState("");
  const [createdWorkspaceId, setCreatedWorkspaceId] = useState<string | null>(null);
  const [partialFailureError, setPartialFailureError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function handleWorkspaceNameChange(value: string) {
    setWsName(value);
    if (!wsSlug) {
      setWsSlug(
        value
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 48)
      );
    }
  }

  async function createInitialProject(): Promise<void> {
    const cleanProjectName = projectName.trim();
    const projectSlug = cleanProjectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    await apiJson("/api/v1/projects", {
      method: "POST",
      body: JSON.stringify({
        name: cleanProjectName,
        slug: projectSlug || "primary-project",
        description: `Initialized via onboarding (${intent}, ${region})`,
      }),
    });
  }

  async function handleFinishOnboarding() {
    setError("");
    setPartialFailureError("");

    if (!projectName.trim()) {
      setError("Enter a project name before provisioning.");
      return;
    }

    setBusy(true);
    let workspaceId = createdWorkspaceId;

    try {
      if (!workspaceId) {
        if (!wsName.trim() || !wsSlug.trim()) {
          setError("Workspace name and slug are required. Go back to Step 2 to complete them.");
          setBusy(false);
          return;
        }
        const ws = await apiJson<{ id: string }>("/api/v1/workspaces", {
          method: "POST",
          body: JSON.stringify({
            name: wsName.trim(),
            slug: wsSlug.trim().toLowerCase(),
          }),
        });
        if (!ws?.id) {
          throw new Error("Workspace creation returned an unexpected response.");
        }
        workspaceId = ws.id;
        setCreatedWorkspaceId(ws.id);
        setStoredWorkspaceId(ws.id);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Sign in first or ensure workspace slug is unique before provisioning."
      );
      setBusy(false);
      return;
    }

    try {
      await createInitialProject();
      router.push("/dashboard");
    } catch (err) {
      const detail =
        err instanceof Error
          ? err.message
          : "Initial project creation failed. You can retry now or create it later in the dashboard.";
      setPartialFailureError(detail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthSplitShell
      maxWidth="wide"
      statusBadge={createdWorkspaceId ? "Workspace provisioned" : `Step 0${step} of 03`}
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between text-[12.5px] text-ink-muted tabular-nums">
          <span className="section-label">Workspace Onboarding</span>
          <Link
            href="/dashboard"
            prefetch={false}
            className="text-accent hover:underline underline-offset-4 min-h-[32px] inline-flex items-center"
          >
            Skip to console
          </Link>
        </div>

        <nav aria-label="Onboarding progress" className="grid grid-cols-3 gap-1.5">
          {[
            { n: 1, label: "Intent" },
            { n: 2, label: "Workspace" },
            { n: 3, label: "First Project" },
          ].map((item) => {
            const done = step > item.n;
            const current = step === item.n;
            return (
              <div
                key={item.n}
                className={`px-2.5 py-1.5 rounded-[6px] border text-[11px] font-medium flex items-center gap-1.5 tabular-nums ${
                  done
                    ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                    : current
                      ? "bg-accent-soft border-accent-border text-accent"
                      : "bg-code border-subtle text-ink-muted"
                }`}
              >
                <span className="font-mono">0{item.n}</span>
                <span className="truncate">{item.label}</span>
              </div>
            );
          })}
        </nav>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[6px] bg-status-critical-bg border border-status-critical-border px-3 py-2 text-[13px] text-status-critical-fg"
        >
          {error}
        </div>
      )}

      {partialFailureError && (
        <div
          role="alert"
          className="rounded-[8px] bg-status-medium-bg border border-status-medium-border p-3.5 space-y-2.5 text-[13px]"
        >
          <div className="flex items-start gap-2 text-status-medium-fg font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>Workspace created, but initial project failed</span>
          </div>
          <p className="text-ink-primary leading-relaxed">
            Your workspace is active and selected. Creating the initial project returned:{" "}
            <span className="text-ink-secondary">{partialFailureError}</span>
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" loading={busy} onClick={handleFinishOnboarding}>
              Retry project creation
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => router.push("/dashboard")}
            >
              Continue to dashboard
            </Button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <div>
            <h1 className="text-[22px] font-semibold text-ink-primary tracking-[-0.025em]">
              How will your team use Website Audit?
            </h1>
            <p className="text-[14px] text-ink-secondary mt-1">
              We tailor default scan profiles and reporting presets to your primary workflow.
            </p>
          </div>
          <div className="space-y-2.5">
            {INTENT_OPTIONS.map((opt) => {
              const selected = intent === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setIntent(opt.id)}
                  className={`w-full text-left p-3.5 rounded-[8px] border transition-colors duration-quick ${
                    selected
                      ? "bg-interactive border-focus"
                      : "bg-rail border-subtle hover:border-strong"
                  }`}
                >
                  <div className="text-[14px] font-semibold text-ink-primary">{opt.title}</div>
                  <div className="text-[12.5px] text-ink-secondary mt-0.5">{opt.desc}</div>
                </button>
              );
            })}
          </div>
          <Button className="w-full" onClick={() => setStep(2)}>
            Continue
          </Button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div>
            <h1 className="text-[22px] font-semibold text-ink-primary tracking-[-0.025em]">
              Configure workspace &amp; data residency
            </h1>
            <p className="text-[14px] text-ink-secondary mt-1">
              Select where your scan artifacts, evidence snapshots, and logs are stored.
            </p>
          </div>
          <Input
            label="Workspace name"
            value={wsName}
            onChange={(e) => handleWorkspaceNameChange(e.target.value)}
            placeholder="Your workspace name"
          />
          <Input
            label="Workspace slug"
            value={wsSlug}
            onChange={(e) => setWsSlug(e.target.value.toLowerCase())}
            placeholder="your-workspace-slug"
            className="font-mono"
          />
          <div className="space-y-1.5">
            <label htmlFor="ws-region" className="block text-[13px] font-medium text-ink-secondary">
              Primary worker &amp; storage region
            </label>
            <select
              id="ws-region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[13.5px] text-ink-primary focus:outline-none focus:border-focus"
            >
              <option value="ap-south-1">ap-south-1 (Mumbai)</option>
              <option value="eu-central-1">eu-central-1 (Frankfurt)</option>
              <option value="us-east-1">us-east-1 (Virginia)</option>
            </select>
          </div>
          <div className="flex gap-2.5">
            <Button variant="outline" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                if (!wsName.trim() || !wsSlug.trim()) {
                  setError("Enter both a workspace name and slug to continue.");
                  return;
                }
                setError("");
                setStep(3);
              }}
            >
              Continue
            </Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div>
            <h1 className="text-[22px] font-semibold text-ink-primary tracking-[-0.025em]">
              Initialize first project
            </h1>
            <p className="text-[14px] text-ink-secondary mt-1">
              Create your initial project container. You can verify domains and invite team members next.
            </p>
          </div>
          <Input
            label="Project name"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder="Primary Web Platform"
          />

          <div className="rounded-[6px] bg-code border border-subtle p-3 text-[12px] text-ink-secondary space-y-1.5">
            <div className="flex justify-between gap-2">
              <span className="text-ink-muted">Tenant</span>
              <span className="text-ink-primary font-medium truncate">
                {wsName || "Workspace"} (<span className="font-mono">{wsSlug || "slug"}</span>)
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-ink-muted">Residency &amp; Preset</span>
              <span className="text-status-verified-fg">
                {region} · <span className="capitalize text-accent">{intent}</span>
              </span>
            </div>
          </div>

          <div className="flex gap-2.5">
            <Button
              variant="outline"
              disabled={Boolean(createdWorkspaceId)}
              onClick={() => setStep(2)}
            >
              Back
            </Button>
            <Button className="flex-1" loading={busy} onClick={handleFinishOnboarding}>
              {createdWorkspaceId ? "Retry Project Setup" : "Provision Workspace"}
            </Button>
          </div>
        </div>
      )}
    </AuthSplitShell>
  );
}
