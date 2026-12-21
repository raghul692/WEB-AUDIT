// Finding/Check taxonomy for Website Audit
// Standardized rule IDs and severity mappings

export interface FindingRule {
  rule_id: string;
  rule_version: string;
  engine: string;
  severity: "info" | "low" | "medium" | "high" | "critical";
  title: string;
  description: string;
  recommendation: string;
}

// HTTP/TLS/DNS & Security Headers rules
export const HTTP_HEADERS_RULES: FindingRule[] = [
  {
    rule_id: "SEC-001",
    rule_version: "1.0.0",
    engine: "http_headers",
    severity: "high",
    title: "Missing Content-Security-Policy header",
    description: "The response does not include a Content-Security-Policy header, increasing risk of XSS attacks.",
    recommendation: "Implement a Content-Security-Policy header with appropriate directives.",
  },
  {
    rule_id: "SEC-002",
    rule_version: "1.0.0",
    engine: "http_headers",
    severity: "medium",
    title: "Missing X-Frame-Options header",
    description: "The response does not include X-Frame-Options, making it vulnerable to clickjacking.",
    recommendation: "Add X-Frame-Options: DENY or SAMEORIGIN header.",
  },
  {
    rule_id: "SEC-003",
    rule_version: "1.0.0",
    engine: "http_headers",
    severity: "medium",
    title: "Missing X-Content-Type-Options header",
    description: "The response does not include X-Content-Type-Options: nosniff, allowing MIME-type sniffing.",
    recommendation: "Add X-Content-Type-Options: nosniff header.",
  },
  {
    rule_id: "SEC-004",
    rule_version: "1.0.0",
    engine: "http_headers",
    severity: "high",
    title: "Missing Strict-Transport-Security header",
    description: "HTTPS is used but HSTS is not enforced, allowing protocol downgrade attacks.",
    recommendation: "Add Strict-Transport-Security header with appropriate max-age.",
  },
  {
    rule_id: "SEC-005",
    rule_version: "1.0.0",
    engine: "http_headers",
    severity: "low",
    title: "Missing Referrer-Policy header",
    description: "The response does not include a Referrer-Policy, potentially leaking referrer information.",
    recommendation: "Add Referrer-Policy header (e.g., no-referrer-when-downgrade).",
  },
];

// Browser/Frontend rules
export const BROWSER_RULES: FindingRule[] = [
  {
    rule_id: "UX-001",
    rule_version: "1.0.0",
    engine: "browser",
    severity: "medium",
    title: "Viewport not configured for mobile",
    description: "The page does not have a viewport meta tag, causing poor mobile rendering.",
    recommendation: "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">.",
  },
  {
    rule_id: "UX-002",
    rule_version: "1.0.0",
    engine: "browser",
    severity: "low",
    title: "Page uses deprecated HTML elements",
    description: "The page contains deprecated HTML elements that may not render correctly.",
    recommendation: "Replace deprecated elements with modern HTML5 equivalents.",
  },
];

// Lighthouse / Core Web Vitals rules
export const LIGHTHOUSE_RULES: FindingRule[] = [
  {
    rule_id: "PERF-001",
    rule_version: "1.0.0",
    engine: "lighthouse",
    severity: "high",
    title: "Largest Contentful Paint exceeds threshold",
    description: "LCP is above 2.5 seconds, indicating poor loading performance.",
    recommendation: "Optimize images, reduce server response times, and eliminate render-blocking resources.",
  },
  {
    rule_id: "PERF-002",
    rule_version: "1.0.0",
    engine: "lighthouse",
    severity: "medium",
    title: "Cumulative Layout Shift exceeds threshold",
    description: "CLS is above 0.1, indicating visual instability.",
    recommendation: "Set explicit dimensions for images and avoid inserting content above existing content.",
  },
];

// SEO rules
export const SEO_RULES: FindingRule[] = [
  {
    rule_id: "SEO-001",
    rule_version: "1.0.0",
    engine: "seo",
    severity: "high",
    title: "Missing title tag",
    description: "The page does not have a title tag, impacting SEO.",
    recommendation: "Add a descriptive <title> tag to the page.",
  },
  {
    rule_id: "SEO-002",
    rule_version: "1.0.0",
    engine: "seo",
    severity: "medium",
    title: "Missing meta description",
    description: "The page does not have a meta description tag.",
    recommendation: "Add a <meta name=\"description\"> tag with a concise summary.",
  },
];

// Accessibility rules (axe-core)
export const AXE_RULES: FindingRule[] = [
  {
    rule_id: "A11Y-001",
    rule_version: "1.0.0",
    engine: "axe",
    severity: "critical",
    title: "Image missing alt attribute",
    description: "An image element does not have an alt attribute, making it inaccessible.",
    recommendation: "Add descriptive alt text to all images.",
  },
  {
    rule_id: "A11Y-002",
    rule_version: "1.0.0",
    engine: "axe",
    severity: "high",
    title: "Insufficient color contrast",
    description: "Text color contrast ratio is below WCAG AA threshold (4.5:1).",
    recommendation: "Increase color contrast to meet WCAG AA standards.",
  },
];

export const ALL_RULES = [
  ...HTTP_HEADERS_RULES,
  ...BROWSER_RULES,
  ...LIGHTHOUSE_RULES,
  ...SEO_RULES,
  ...AXE_RULES,
];

export function getRuleById(ruleId: string): FindingRule | undefined {
  return ALL_RULES.find(r => r.rule_id === ruleId);
}