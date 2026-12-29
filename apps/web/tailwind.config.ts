import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./features/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "1.75rem",
      screens: {
        "2xl": "1440px",
      },
    },
    extend: {
      fontFamily: {
        display: ["var(--font-bricolage)", "var(--font-ibm-sans)", "system-ui", "sans-serif"],
        sans: ["var(--font-ibm-sans)", "var(--font-noto-tamil)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        canvas: "var(--surface-canvas)",
        rail: "var(--surface-rail)",
        sheet: "var(--surface-sheet)",
        elevated: "var(--surface-elevated)",
        interactive: "var(--surface-interactive)",
        code: "var(--surface-code)",
        "code-head": "var(--surface-code-head)",

        subtle: "var(--border-subtle)",
        strong: "var(--border-strong)",
        focus: "var(--border-focus)",

        ink: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
          placeholder: "var(--text-placeholder)",
        },

        action: {
          DEFAULT: "var(--action-primary)",
          hover: "var(--action-primary-hover)",
          ink: "var(--action-primary-ink)",
        },

        accent: {
          DEFAULT: "var(--accent-text)",
          soft: "var(--accent-soft)",
          border: "var(--accent-border)",
        },
        "accent-soft": "var(--accent-soft)",
        "accent-border": "var(--accent-border)",

        status: {
          critical: {
            fg: "var(--status-critical-fg)",
            bg: "var(--status-critical-bg)",
            border: "var(--status-critical-border)",
          },
          high: {
            fg: "var(--status-high-fg)",
            bg: "var(--status-high-bg)",
            border: "var(--status-high-border)",
          },
          medium: {
            fg: "var(--status-medium-fg)",
            bg: "var(--status-medium-bg)",
            border: "var(--status-medium-border)",
          },
          low: {
            fg: "var(--status-low-fg)",
            bg: "var(--status-low-bg)",
            border: "var(--status-low-border)",
          },
          verified: {
            fg: "var(--status-verified-fg)",
            bg: "var(--status-verified-bg)",
            border: "var(--status-verified-border)",
          },
          untested: {
            fg: "var(--status-untested-fg)",
            bg: "var(--status-untested-bg)",
            border: "var(--status-untested-border)",
          },
        },
      },
      borderRadius: {
        outer: "10px",
        inner: "8px",
        control: "6px",
        tag: "4px",
      },
      boxShadow: {
        grounded: "0 14px 34px -10px rgba(0, 0, 0, 0.55)",
      },
      transitionTimingFunction: {
        standard: "cubic-bezier(0.16, 1, 0.3, 1)",
        drawer: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
      transitionDuration: {
        quick: "120ms",
        standard: "180ms",
      },
    },
  },
  plugins: [],
} satisfies Config;

export default config;
