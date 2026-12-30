import {
  DEFAULT_APPEARANCE_CONFIG,
  accessibilityConfigSchema,
  type AccessibilityConfig,
  type ThemeMode,
} from "./types";

export const APPEARANCE_STORAGE_KEY = "wa_settings_appearance";
export const APPEARANCE_COOKIE_NAME = "wa_appearance";

export function resolveEffectiveTheme(mode: ThemeMode): "dark" | "light" {
  if (mode === "dark" || mode === "light") return mode;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "dark";
  }
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function readLocalAppearance(): AccessibilityConfig {
  if (typeof window === "undefined") {
    return DEFAULT_APPEARANCE_CONFIG;
  }
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE_CONFIG;
    const parsed = accessibilityConfigSchema.partial().safeParse(JSON.parse(raw));
    if (!parsed.success) return DEFAULT_APPEARANCE_CONFIG;
    return {
      ...DEFAULT_APPEARANCE_CONFIG,
      ...parsed.data,
      shortcutBindings: {
        ...DEFAULT_APPEARANCE_CONFIG.shortcutBindings,
        ...(parsed.data.shortcutBindings ?? {}),
      },
    };
  } catch {
    return DEFAULT_APPEARANCE_CONFIG;
  }
}

export function writeLocalAppearance(config: AccessibilityConfig): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(config);
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, serialized);

    const cookiePayload = encodeURIComponent(
      JSON.stringify({
        theme: config.theme,
        fontScale: config.fontScale,
        highContrast: config.highContrast,
        reducedMotion: config.reducedMotion,
        focusIndicator: config.focusIndicator,
      })
    );
    const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${APPEARANCE_COOKIE_NAME}=${cookiePayload}; Path=/; Max-Age=31536000; SameSite=Lax${secureFlag}`;
  } catch {
    // Ignore quota or storage restrictions cleanly
  }
}

export function applyAppearanceToDocument(config: AccessibilityConfig): "dark" | "light" {
  const effectiveTheme = resolveEffectiveTheme(config.theme);
  if (typeof document === "undefined") return effectiveTheme;

  const root = document.documentElement;
  root.dataset.theme = effectiveTheme;
  root.dataset.themeMode = config.theme;
  root.dataset.fontScale = config.fontScale;
  root.dataset.contrast = config.highContrast ? "high" : "standard";
  root.dataset.reducedMotion = config.reducedMotion ? "true" : "false";
  root.dataset.focusRing = config.focusIndicator;

  root.classList.toggle("dark", effectiveTheme === "dark");
  root.classList.toggle("light", effectiveTheme === "light");
  root.classList.toggle("reduce-motion", config.reducedMotion);
  root.classList.toggle("high-contrast", config.highContrast);

  return effectiveTheme;
}

export function persistAndApplyAppearance(config: AccessibilityConfig): "dark" | "light" {
  writeLocalAppearance(config);
  return applyAppearanceToDocument(config);
}

export function subscribeSystemTheme(
  mode: ThemeMode,
  onThemeChange: (effective: "dark" | "light") => void
): () => void {
  if (
    mode !== "system" ||
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }
  const mql = window.matchMedia("(prefers-color-scheme: light)");
  const handler = () => {
    const next = mql.matches ? "light" : "dark";
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = next;
      document.documentElement.classList.toggle("dark", next === "dark");
      document.documentElement.classList.toggle("light", next === "light");
    }
    onThemeChange(next);
  };
  mql.addEventListener("change", handler);
  return () => mql.removeEventListener("change", handler);
}

/**
 * Synchronous pre-hydration script executed in RootLayout <head> to prevent
 * Flash of Unstyled Content (FOUC) for theme, font scale, contrast, and reduced motion.
 */
export const APPEARANCE_BOOTSTRAP_SCRIPT = `
(function(){
  try {
    var raw = window.localStorage.getItem(${JSON.stringify(APPEARANCE_STORAGE_KEY)});
    var cfg = raw ? JSON.parse(raw) : {};
    var mode = cfg.theme || 'dark';
    var effective = (mode === 'light' || mode === 'dark')
      ? mode
      : (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    var root = document.documentElement;
    root.dataset.theme = effective;
    root.dataset.themeMode = mode;
    root.dataset.fontScale = cfg.fontScale || 'md';
    root.dataset.contrast = cfg.highContrast ? 'high' : 'standard';
    root.dataset.reducedMotion = cfg.reducedMotion ? 'true' : 'false';
    root.dataset.focusRing = cfg.focusIndicator || 'standard';
    root.classList.toggle('dark', effective === 'dark');
    root.classList.toggle('light', effective === 'light');
    root.classList.toggle('reduce-motion', Boolean(cfg.reducedMotion));
    root.classList.toggle('high-contrast', Boolean(cfg.highContrast));
  } catch (e) {}
})();
`.trim();
