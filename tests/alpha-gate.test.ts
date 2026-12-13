/**
 * Unit + property tests for the invite-only alpha gate helpers
 * (worker/alpha-gate.js). Oracles derive from the gate's intended contract,
 * not its implementation: a shared-password soft gate whose cookie stores a
 * SHA-256 token (never the raw password), with a branded, asset-free
 * interstitial. The Worker entry (worker/index.js) composes these helpers.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  COOKIE_NAME,
  LOGIN_PATH,
  COOKIE_MAX_AGE,
  tokenFor,
  constantTimeEqual,
  parseCookies,
  isAuthed,
  sessionCookie,
  interstitialHTML,
  apexRedirectLocation,
  acceptsMarkdown,
  appendVary,
} from '../worker/alpha-gate.js';

describe('parseCookies', () => {
  it('returns {} for missing or empty headers', () => {
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies('')).toEqual({});
    expect(parseCookies(null)).toEqual({});
  });

  it('parses one and many cookies, trimming whitespace', () => {
    expect(parseCookies('a=1')).toEqual({ a: '1' });
    expect(parseCookies('a=1; b=2 ;  c=3')).toEqual({ a: '1', b: '2', c: '3' });
  });

  it('url-decodes values and ignores malformed pairs', () => {
    expect(parseCookies('x=%2Fpath%20here')).toEqual({ x: '/path here' });
    // A stray segment with no '=' is skipped, not thrown on.
    expect(parseCookies('novalue; y=2')).toEqual({ y: '2' });
  });

  it('falls back to raw value on malformed percent-encoding instead of throwing URIError', () => {
    expect(parseCookies('bad=%E0%A4%A; good=ok; trailing=%2')).toEqual({
      bad: '%E0%A4%A',
      good: 'ok',
      trailing: '%2',
    });
  });

  it('returns a null-prototype map so __proto__ cookies cannot pollute prototypes', () => {
    const cookies = parseCookies('__proto__=polluted; a=1');
    expect(Object.getPrototypeOf(cookies)).toBeNull();
    expect(cookies.a).toBe('1');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('constantTimeEqual', () => {
  it('compares equal and unequal strings accurately', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
    expect(constantTimeEqual('', '')).toBe(true);
    expect(constantTimeEqual('abc', null as unknown as string)).toBe(false);
  });
});

describe('tokenFor', () => {
  it('is a 64-char lowercase hex SHA-256 digest', async () => {
    const t = await tokenFor('hunter2');
    expect(t).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic for a password and distinct across passwords', async () => {
    expect(await tokenFor('same')).toBe(await tokenFor('same'));
    expect(await tokenFor('a')).not.toBe(await tokenFor('b'));
  });

  it('never equals the raw password (no plaintext leak into the cookie)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ minLength: 1 }), async (pw) => {
        expect(await tokenFor(pw)).not.toBe(pw);
      }),
      { numRuns: 25 },
    );
  });
});

describe('isAuthed', () => {
  it('is true only when the alpha cookie equals the token', async () => {
    const token = await tokenFor('pw');
    expect(isAuthed(`${COOKIE_NAME}=${token}`, token)).toBe(true);
    expect(isAuthed(`${COOKIE_NAME}=${token}; other=1`, token)).toBe(true);
  });

  it('is false for a missing, empty, or wrong cookie', async () => {
    const token = await tokenFor('pw');
    expect(isAuthed(undefined, token)).toBe(false);
    expect(isAuthed('other=1', token)).toBe(false);
    expect(isAuthed(`${COOKIE_NAME}=deadbeef`, token)).toBe(false);
  });
});

describe('sessionCookie', () => {
  it('is HttpOnly, Secure, SameSite=Lax, path-scoped, with the token and max-age', () => {
    const c = sessionCookie('tok123');
    expect(c).toContain(`${COOKIE_NAME}=tok123`);
    expect(c).toContain('HttpOnly');
    expect(c).toContain('Secure');
    expect(c).toContain('SameSite=Lax');
    expect(c).toContain('Path=/');
    expect(c).toContain(`Max-Age=${COOKIE_MAX_AGE}`);
  });
});

describe('apexRedirectLocation', () => {
  it('redirects a www host to the apex, preserving path and query', () => {
    expect(apexRedirectLocation(new URL('https://www.aistacks.dev/'))).toBe('https://aistacks.dev/');
    expect(apexRedirectLocation(new URL('https://www.aistacks.dev/platforms/aws/?x=1'))).toBe(
      'https://aistacks.dev/platforms/aws/?x=1',
    );
  });

  it('accepts a string URL as well as a URL object', () => {
    expect(apexRedirectLocation('https://www.aistacks.dev/llms.txt')).toBe(
      'https://aistacks.dev/llms.txt',
    );
  });

  it('returns null for the apex and other (non-www) hosts', () => {
    expect(apexRedirectLocation(new URL('https://aistacks.dev/'))).toBeNull();
    expect(apexRedirectLocation(new URL('https://aistacks.example.workers.dev/'))).toBeNull();
    expect(apexRedirectLocation('https://www./')).toBeNull();
  });

  it('does not mutate a caller-supplied URL instance', () => {
    const input = new URL('https://www.aistacks.dev/platforms/aws/');
    expect(apexRedirectLocation(input)).toBe('https://aistacks.dev/platforms/aws/');
    expect(input.hostname).toBe('www.aistacks.dev');
  });
});

describe('acceptsMarkdown', () => {
  it('returns true when text/markdown is requested with non-zero quality', () => {
    expect(acceptsMarkdown('text/markdown')).toBe(true);
    expect(acceptsMarkdown('TEXT/MARKDOWN; charset=utf-8')).toBe(true);
    expect(acceptsMarkdown('text/html, text/markdown;q=0.8')).toBe(true);
  });

  it('returns false for q=0, malformed q, non-markdown, or missing headers', () => {
    expect(acceptsMarkdown(null)).toBe(false);
    expect(acceptsMarkdown('')).toBe(false);
    expect(acceptsMarkdown('text/html, application/xhtml+xml')).toBe(false);
    expect(acceptsMarkdown('text/markdown;q=0')).toBe(false);
    expect(acceptsMarkdown('text/markdown; q=0.000')).toBe(false);
    expect(acceptsMarkdown('text/markdown;q=invalid')).toBe(false);
    expect(acceptsMarkdown('text/markdown-extra')).toBe(false);
  });
});

describe('appendVary', () => {
  it('sets, appends, deduplicates, and respects wildcard Vary headers', () => {
    const h1 = new Headers();
    appendVary(h1, 'Accept');
    expect(h1.get('Vary')).toBe('Accept');

    const h2 = new Headers({ Vary: 'Accept-Encoding' });
    appendVary(h2, 'Accept');
    expect(h2.get('Vary')).toBe('Accept-Encoding, Accept');

    const h3 = new Headers({ Vary: 'Accept-Encoding, accept' });
    appendVary(h3, 'Accept');
    expect(h3.get('Vary')).toBe('Accept-Encoding, accept');

    const h4 = new Headers({ Vary: '*' });
    appendVary(h4, 'Accept');
    expect(h4.get('Vary')).toBe('*');
  });
});

describe('interstitialHTML', () => {
  it('is a self-contained, noindex page posting to the login path', () => {
    const html = interstitialHTML();
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('Invite-only alpha');
    expect(html).toContain(`action="${LOGIN_PATH}"`);
    expect(html).toContain('name="password"');
    expect(html).toContain('noindex');
    // Asset-free: no external stylesheet/script references.
    expect(html).not.toMatch(/<link[^>]+stylesheet/i);
    expect(html).not.toMatch(/<script[^>]+src=/i);
  });

  it('shows an error message only in the error variant', () => {
    expect(interstitialHTML({ error: true })).toContain('did not match');
    expect(interstitialHTML()).not.toContain('did not match');
  });

  it('contains no em-dash (house style)', () => {
    expect(interstitialHTML()).not.toContain('—');
    expect(interstitialHTML({ error: true })).not.toContain('—');
  });
});
