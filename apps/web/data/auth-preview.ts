export const MFA_PREVIEW_FIXTURE = {
  secretKey: "JBSWY3DPEHPK3PXP",
  issuerLabel: "Website Audit",
  accountLabel: "user@example.com",
  recoveryCodes: [
    "WA-84K2-91MP",
    "WA-39PL-47QX",
    "WA-52NR-18VZ",
    "WA-77TD-63JB",
    "WA-21HC-85FW",
    "WA-64YM-29KS",
  ] as readonly string[],
} as const;

export const INVITE_PREVIEW_FIXTURE = {
  workspaceName: "Acme Security Operations",
  role: "analyst" as const,
  inviterEmail: "owner@example.com",
  invitedEmail: "new-analyst@example.com",
  signedInEmail: "different-account@example.com",
} as const;
