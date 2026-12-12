/**
 * Unit and property tests for GA4 analytics helpers (src/lib/analytics.ts).
 * Verifies strict GA4 Measurement ID validation (preventing accidental script
 * injection or malformed config) and standard gtag.js tag generation.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  normalizeGaId,
  buildGtagScriptSrc,
  buildGtagInlineScript,
} from '../src/lib/analytics.ts';

describe('normalizeGaId', () => {
  it('returns null when unset, empty, or whitespace', () => {
    expect(normalizeGaId(undefined)).toBeNull();
    expect(normalizeGaId(null)).toBeNull();
    expect(normalizeGaId('')).toBeNull();
    expect(normalizeGaId('   \t\n  ')).toBeNull();
  });

  it('accepts valid GA4 measurement IDs, trimming whitespace and uppercasing', () => {
    expect(normalizeGaId('G-HJCTSNQ1J2')).toBe('G-HJCTSNQ1J2');
    expect(normalizeGaId('  G-ABC1234567  ')).toBe('G-ABC1234567');
    expect(normalizeGaId('g-hjctsnq1j2')).toBe('G-HJCTSNQ1J2');
  });

  it('rejects non-GA4 IDs and script-injection payloads', () => {
    expect(normalizeGaId('UA-123456-1')).toBeNull();
    expect(normalizeGaId('GTM-ABCDEF')).toBeNull();
    expect(normalizeGaId('G-12')).toBeNull();
    expect(normalizeGaId('G-HJCTSNQ1J2\');alert(1)//')).toBeNull();
    expect(normalizeGaId('G-HJCTSNQ1J2</script><script>alert(1)</script>')).toBeNull();
    expect(normalizeGaId('G-HJCT SNQ1J2')).toBeNull();
  });

  it('only ever returns null or a strictly safe GA4 ID token', () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = normalizeGaId(input);
        if (result !== null) {
          expect(result).toMatch(/^G-[A-Z0-9]{4,20}$/);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('buildGtagScriptSrc', () => {
  it('builds the standard Google tag loader URL', () => {
    expect(buildGtagScriptSrc('G-HJCTSNQ1J2')).toBe(
      'https://www.googletagmanager.com/gtag/js?id=G-HJCTSNQ1J2',
    );
  });

  it('throws when given an invalid GA4 measurement ID', () => {
    expect(() => buildGtagScriptSrc('')).toThrow();
    expect(() => buildGtagScriptSrc("G-1234';alert(1)")).toThrow();
  });
});

describe('buildGtagInlineScript', () => {
  it('builds the standard gtag initialization snippet', () => {
    const snippet = buildGtagInlineScript('G-HJCTSNQ1J2');
    expect(snippet).toContain('window.dataLayer = window.dataLayer || [];');
    expect(snippet).toContain('function gtag(){dataLayer.push(arguments);}');
    expect(snippet).toContain("gtag('js', new Date());");
    expect(snippet).toContain("gtag('config', 'G-HJCTSNQ1J2');");
  });

  it('throws when given an invalid GA4 measurement ID', () => {
    expect(() => buildGtagInlineScript('UA-12345-1')).toThrow();
    expect(() => buildGtagInlineScript('G-1234</script>')).toThrow();
  });
});
