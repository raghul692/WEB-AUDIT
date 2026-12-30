"use client";

import React from "react";
import { Laptop, LogOut, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateUtc } from "@/lib/api-utils";
import { SettingCard } from "../components/setting-card";
import type { SessionInfo } from "../types";

export interface AccountSessionsCardProps {
  readonly sessions: readonly SessionInfo[];
  readonly highlighted?: boolean;
  readonly onRevokeSession: (sessionId: string) => Promise<void>;
  readonly onRevokeOtherSessions: () => Promise<void>;
}

function isMobileOs(os: string): boolean {
  const lower = os.toLowerCase();
  return lower.includes("ios") || lower.includes("android");
}

export function AccountSessionsCard({
  sessions,
  highlighted = false,
  onRevokeSession,
  onRevokeOtherSessions,
}: AccountSessionsCardProps) {
  const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length;

  return (
    <SettingCard
      id="setting-account-sessions"
      title="Active Sessions"
      description="Review authenticated browsers and workstations holding active refresh token families."
      highlighted={highlighted}
      headerAction={
        otherSessionsCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void onRevokeOtherSessions()}
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Revoke others ({otherSessionsCount})
          </Button>
        ) : undefined
      }
    >
      {sessions.length === 0 ? (
        <p className="text-[13px] text-ink-muted">No active sessions found.</p>
      ) : (
        <ul className="divide-y divide-subtle">
          {sessions.map((session) => {
            const MobileIcon = isMobileOs(session.os) ? Smartphone : Laptop;
            return (
              <li
                key={session.id}
                className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-[6px] border border-subtle bg-elevated flex items-center justify-center shrink-0 mt-0.5">
                    <MobileIcon className="w-4 h-4 text-ink-secondary" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-medium text-ink-primary truncate">
                        {session.deviceLabel}
                      </span>
                      {session.isCurrent && <Badge tone="verified">Current session</Badge>}
                    </div>
                    <div className="text-[12px] text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono">
                      <span>{session.ipAddress}</span>
                      <span aria-hidden="true">·</span>
                      <span>{session.location}</span>
                      <span aria-hidden="true">·</span>
                      <span>Last active {formatDateUtc(session.lastActiveAt)}</span>
                    </div>
                  </div>
                </div>

                {!session.isCurrent && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void onRevokeSession(session.id)}
                  >
                    Revoke
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </SettingCard>
  );
}
