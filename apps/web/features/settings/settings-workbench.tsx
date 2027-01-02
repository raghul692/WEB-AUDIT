"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { SettingsLayout } from "./components/settings-layout";
import { AccountTab } from "./tabs/account-tab";
import type { SettingsSectionId } from "./types";
import { useSettingsStore } from "./use-settings-store";

const AppearanceTab = dynamic(
  () => import("./tabs/appearance-tab").then((mod) => mod.AppearanceTab),
  { ssr: false, loading: () => <TableRowsSkeleton rows={5} /> }
);
const ApplicationTab = dynamic(
  () => import("./tabs/application-tab").then((mod) => mod.ApplicationTab),
  { ssr: false, loading: () => <TableRowsSkeleton rows={5} /> }
);
const NotificationsTab = dynamic(
  () => import("./tabs/notifications-tab").then((mod) => mod.NotificationsTab),
  { ssr: false, loading: () => <TableRowsSkeleton rows={4} /> }
);
const PrivacyTab = dynamic(
  () => import("./tabs/privacy-tab").then((mod) => mod.PrivacyTab),
  { ssr: false, loading: () => <TableRowsSkeleton rows={4} /> }
);

export function SettingsWorkbench() {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>("account");
  const [highlightedAnchorId, setHighlightedAnchorId] = useState<string | null>(null);

  const {
    settings,
    loading,
    loadError,
    savingSection,
    dirtySections,
    rateLimitRemaining,
    toast,
    reload,
    dismissToast,
    showToast,
    markDirty,
    updateAppearance,
    saveAccountProfile,
    revokeSessionOptimistic,
    revokeOtherSessionsOptimistic,
    patchMfaStatus,
    patchPendingEmail,
    saveApplicationConfig,
    createApiKeyAction,
    revokeApiKeyOptimistic,
    toggleWebhookOptimistic,
    updateNotificationsOptimistic,
    updatePrivacyOptimistic,
    refreshAuditLog,
  } = useSettingsStore();

  useEffect(() => {
    if (!highlightedAnchorId) return;
    const target = document.getElementById(highlightedAnchorId);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      target.focus({ preventScroll: true });
    }
    const timer = window.setTimeout(() => setHighlightedAnchorId(null), 2400);
    return () => window.clearTimeout(timer);
  }, [highlightedAnchorId, activeSection]);

  function handleSectionChange(section: SettingsSectionId, anchorId?: string) {
    setActiveSection(section);
    setHighlightedAnchorId(anchorId ?? null);
  }

  function handleDiscardAndSwitch() {
    markDirty(activeSection, false);
  }

  return (
    <SettingsLayout
      activeSection={activeSection}
      onSectionChange={handleSectionChange}
      dirtySections={dirtySections}
      loading={loading}
      loadError={loadError}
      rateLimitRemaining={rateLimitRemaining}
      toast={toast}
      onRetry={() => void reload()}
      onDismissToast={dismissToast}
      onDiscardUnsavedAndSwitch={handleDiscardAndSwitch}
    >
      {settings && activeSection === "account" && (
        <AccountTab
          account={settings.account}
          sessions={settings.sessions}
          saving={savingSection === "account"}
          rateLimitRemaining={rateLimitRemaining}
          highlightedAnchorId={highlightedAnchorId}
          onDirtyChange={(dirty) => markDirty("account", dirty)}
          onSaveProfile={saveAccountProfile}
          onRevokeSession={revokeSessionOptimistic}
          onRevokeOtherSessions={revokeOtherSessionsOptimistic}
          onMfaStatusChange={patchMfaStatus}
          onPendingEmailChange={patchPendingEmail}
          onNotify={showToast}
        />
      )}

      {settings && activeSection === "appearance" && (
        <AppearanceTab
          appearance={settings.appearance}
          highlightedAnchorId={highlightedAnchorId}
          onUpdateAppearance={updateAppearance}
        />
      )}

      {settings && activeSection === "application" && (
        <ApplicationTab
          application={settings.application}
          saving={savingSection === "application"}
          highlightedAnchorId={highlightedAnchorId}
          onDirtyChange={(dirty) => markDirty("application", dirty)}
          onSaveApplication={saveApplicationConfig}
          onCreateApiKey={createApiKeyAction}
          onRevokeApiKey={revokeApiKeyOptimistic}
          onToggleWebhook={toggleWebhookOptimistic}
          onNotify={showToast}
        />
      )}

      {settings && activeSection === "notifications" && (
        <NotificationsTab
          notifications={settings.notifications}
          highlightedAnchorId={highlightedAnchorId}
          onUpdateNotifications={updateNotificationsOptimistic}
        />
      )}

      {settings && activeSection === "privacy" && (
        <PrivacyTab
          settings={settings}
          highlightedAnchorId={highlightedAnchorId}
          onUpdatePrivacy={updatePrivacyOptimistic}
          onRefreshAuditLog={refreshAuditLog}
          onNotify={showToast}
        />
      )}
    </SettingsLayout>
  );
}
