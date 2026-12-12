/**
 * Pure helpers for Google Analytics 4 (GA4) standard gtag.js integration.
 * Validates PUBLIC_GA_ID strictly before emitting script tags so malformed or
 * unsafe environment values remain inert.
 */

const GA4_ID_PATTERN = /^G-[A-Z0-9]{4,20}$/;

/**
 * Normalize and validate a raw GA4 Measurement ID (e.g. "G-HJCTSNQ1J2").
 * Returns the trimmed, uppercased ID if valid, or null when unset or invalid.
 */
export function normalizeGaId(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  if (!GA4_ID_PATTERN.test(trimmed)) return null;
  return trimmed;
}

function requireValidGaId(gaId: string): string {
  const normalized = normalizeGaId(gaId);
  if (!normalized) {
    throw new Error(`Invalid GA4 measurement ID: ${JSON.stringify(gaId)}`);
  }
  return normalized;
}

/**
 * Return the standard Google tag loader script URL for a validated GA4 ID.
 */
export function buildGtagScriptSrc(gaId: string): string {
  const validId = requireValidGaId(gaId);
  return `https://www.googletagmanager.com/gtag/js?id=${validId}`;
}

/**
 * Return the standard inline gtag.js bootstrap snippet for a validated GA4 ID.
 */
export function buildGtagInlineScript(gaId: string): string {
  const validId = requireValidGaId(gaId);
  return [
    'window.dataLayer = window.dataLayer || [];',
    'function gtag(){dataLayer.push(arguments);}',
    "gtag('js', new Date());",
    `gtag('config', '${validId}');`,
  ].join('\n');
}
