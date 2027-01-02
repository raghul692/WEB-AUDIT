"use client";

import React from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          backgroundColor: "#111110",
          color: "#F4F2EC",
          fontFamily: "system-ui, -apple-system, sans-serif",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
        }}
      >
        <main
          role="alert"
          style={{
            width: "100%",
            maxWidth: "560px",
            backgroundColor: "#1B1A17",
            border: "1px solid #2E2B25",
            borderTop: "2px solid #FF948E",
            borderRadius: "10px",
            padding: "28px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "16px",
              fontSize: "12px",
            }}
          >
            <span
              style={{
                padding: "3px 8px",
                borderRadius: "4px",
                backgroundColor: "rgba(232, 101, 94, 0.14)",
                border: "1px solid rgba(232, 101, 94, 0.36)",
                color: "#FF948E",
                fontWeight: 600,
              }}
            >
              Application Error
            </span>
            {error?.digest && (
              <span style={{ color: "#ABA598", fontFamily: "monospace" }}>
                Digest {error.digest}
              </span>
            )}
          </div>

          <h1 style={{ margin: 0, fontSize: "22px", fontWeight: 600, letterSpacing: "-0.02em" }}>
            Something went wrong loading the console
          </h1>
          <p style={{ margin: "10px 0 22px", fontSize: "14px", color: "#CBC5B8", lineHeight: 1.6 }}>
            An unexpected rendering error interrupted this page. Retry the current view or return to the home page.
          </p>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                height: "38px",
                padding: "0 16px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: "#E5984C",
                color: "#111110",
                fontSize: "13.5px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            <Link
              href="/"
              style={{
                height: "38px",
                padding: "0 16px",
                borderRadius: "6px",
                border: "1px solid #7C7466",
                color: "#F4F2EC",
                fontSize: "13.5px",
                fontWeight: 500,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              Back to Home
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
