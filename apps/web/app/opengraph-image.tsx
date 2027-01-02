import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "Website Audit — Evidence-Driven Security & Quality Console";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          backgroundColor: "#111110",
          backgroundImage:
            "radial-gradient(ellipse 65% 55% at 80% 15%, rgba(226, 148, 75, 0.16), transparent 72%)",
          color: "#F4F2EC",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "9px",
                backgroundColor: "#1D1C19",
                border: "1.5px solid #36332D",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="26" height="26" viewBox="0 0 18 18" fill="none">
                <circle cx="9" cy="9" r="5.5" stroke="#F2EFE9" strokeWidth="1.4" />
                <line x1="9" y1="1.5" x2="9" y2="4.5" stroke="#F2EFE9" strokeWidth="1.3" strokeLinecap="round" />
                <line x1="9" y1="13.5" x2="9" y2="16.5" stroke="#F2EFE9" strokeWidth="1.3" strokeLinecap="round" />
                <line x1="1.5" y1="9" x2="4.5" y2="9" stroke="#F2EFE9" strokeWidth="1.3" strokeLinecap="round" />
                <line x1="13.5" y1="9" x2="16.5" y2="9" stroke="#F2EFE9" strokeWidth="1.3" strokeLinecap="round" />
                <line x1="5.2" y1="9" x2="12.8" y2="9" stroke="#E5984C" strokeWidth="1.6" strokeLinecap="round" />
                <circle cx="9" cy="9" r="1.5" fill="#E5984C" />
              </svg>
            </div>
            <span style={{ fontSize: "26px", fontWeight: 600, letterSpacing: "-0.02em" }}>
              Website Audit
            </span>
          </div>

          <div
            style={{
              padding: "8px 16px",
              borderRadius: "6px",
              border: "1px solid rgba(74, 184, 158, 0.36)",
              backgroundColor: "rgba(74, 184, 158, 0.14)",
              color: "#5FD4B8",
              fontSize: "16px",
              fontWeight: 600,
            }}
          >
            SSRF-Isolated · Passive Only
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "920px" }}>
          <div style={{ fontSize: "56px", fontWeight: 700, lineHeight: 1.08, letterSpacing: "-0.03em" }}>
            Audit web security and speed with proof you can verify.
          </div>
          <div style={{ fontSize: "24px", color: "#CBC5B8", lineHeight: 1.45 }}>
            15 engine tracks · Offline axe-core · Chromium Lab CWV · Redacted evidence &amp; SHA-256 frozen PDFs
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid #2E2B25",
            paddingTop: "24px",
            fontSize: "18px",
            color: "#ABA598",
          }}
        >
          <span>100 pages · Depth 4 · 500 req · 15m cap</span>
          <span style={{ color: "#E5984C", fontWeight: 600 }}>Not tested != Pass</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
