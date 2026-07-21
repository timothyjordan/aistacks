/**
 * Unit + property tests for the invite-only alpha gate helpers
 * (functions/alpha-gate.js). Oracles derive from the gate's intended contract,
 * not its implementation: a shared-password soft gate whose cookie stores a
 * SHA-256 token (never the raw password), with a branded, asset-free
 * interstitial. The Pages middleware (_middleware.js) composes these helpers.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  COOKIE_NAME,
  LOGIN_PATH,
  COOKIE_MAX_AGE,
  tokenFor,
  parseCookies,
  isAuthed,
  sessionCookie,
  interstitialHTML,
} from '../functions/alpha-gate.js';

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
