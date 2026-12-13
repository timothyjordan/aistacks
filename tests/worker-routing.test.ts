/**
 * Unit tests for the pure Cloudflare Worker routing helpers (worker/routing.js).
 */
import { describe, it, expect } from 'vitest';
import {
  apexRedirectLocation,
  retiredPathRedirectLocation,
  acceptsMarkdown,
  appendVary,
  canonicalLinkHeader,
} from '../worker/routing.js';

describe('apexRedirectLocation', () => {
  it('redirects a www host to the apex, preserving path and query', () => {
    expect(apexRedirectLocation(new URL('https://www.aistacks.dev/'))).toBe('https://aistacks.dev/');
    expect(apexRedirectLocation(new URL('https://www.aistacks.dev/platforms/aws/?x=1'))).toBe(
      'https://aistacks.dev/platforms/aws/?x=1',
    );
  });

  it('accepts a string URL as well as a URL object and does not mutate the input URL', () => {
    expect(apexRedirectLocation('https://www.aistacks.dev/llms.txt')).toBe(
      'https://aistacks.dev/llms.txt',
    );
    const input = new URL('https://www.aistacks.dev/about/');
    expect(apexRedirectLocation(input)).toBe('https://aistacks.dev/about/');
    expect(input.hostname).toBe('www.aistacks.dev');
  });

  it('returns null for the apex, bare www., and other non-www hosts', () => {
    expect(apexRedirectLocation(new URL('https://aistacks.dev/'))).toBeNull();
    expect(apexRedirectLocation(new URL('https://www./'))).toBeNull();
    expect(apexRedirectLocation(new URL('https://aistacks.example.workers.dev/'))).toBeNull();
    expect(apexRedirectLocation(new URL('http://127.0.0.1:8787/'))).toBeNull();
  });
});

describe('retiredPathRedirectLocation', () => {
  it('redirects retired /skills paths to /about equivalents without mutating input', () => {
    const input = new URL('https://aistacks.dev/skills/?ref=old');
    expect(retiredPathRedirectLocation(input)).toBe('https://aistacks.dev/about/?ref=old');
    expect(input.pathname).toBe('/skills/');
    expect(retiredPathRedirectLocation('https://aistacks.dev/skills')).toBe(
      'https://aistacks.dev/about/',
    );
    expect(retiredPathRedirectLocation('https://aistacks.dev/skills.md')).toBe(
      'https://aistacks.dev/about.md',
    );
  });

  it('returns null for active paths', () => {
    expect(retiredPathRedirectLocation('https://aistacks.dev/')).toBeNull();
    expect(retiredPathRedirectLocation('https://aistacks.dev/about/')).toBeNull();
    expect(retiredPathRedirectLocation('https://aistacks.dev/platforms/aws/')).toBeNull();
  });
});

describe('acceptsMarkdown', () => {
  it('matches text/markdown case-insensitively with positive quality weights', () => {
    expect(acceptsMarkdown('text/markdown')).toBe(true);
    expect(acceptsMarkdown('TEXT/MARKDOWN; charset=utf-8')).toBe(true);
    expect(acceptsMarkdown('text/html, text/markdown;q=0.9, */*;q=0.1')).toBe(true);
    expect(acceptsMarkdown('text/markdown; q=1.000')).toBe(true);
  });

  it('rejects q=0, malformed quality weights, and non-markdown Accept headers', () => {
    expect(acceptsMarkdown('text/markdown;q=0')).toBe(false);
    expect(acceptsMarkdown('text/markdown; q=0.000, text/html')).toBe(false);
    expect(acceptsMarkdown('text/markdown;q=1.5')).toBe(false);
    expect(acceptsMarkdown('text/markdown;q=abc')).toBe(false);
    expect(acceptsMarkdown(undefined)).toBe(false);
    expect(acceptsMarkdown(null)).toBe(false);
    expect(acceptsMarkdown('')).toBe(false);
    expect(acceptsMarkdown('text/html, application/xhtml+xml')).toBe(false);
  });
});

describe('appendVary', () => {
  it('sets Vary when absent and appends without duplicating existing tokens', () => {
    const h = new Headers();
    appendVary(h, 'Accept');
    expect(h.get('Vary')).toBe('Accept');

    appendVary(h, 'accept');
    expect(h.get('Vary')).toBe('Accept');

    const h2 = new Headers({ Vary: 'Accept-Encoding' });
    appendVary(h2, 'Accept');
    expect(h2.get('Vary')).toBe('Accept-Encoding, Accept');

    const hStar = new Headers({ Vary: '*' });
    appendVary(hStar, 'Accept');
    expect(hStar.get('Vary')).toBe('*');
  });
});

describe('canonicalLinkHeader', () => {
  it('builds a canonical Link header pointing .md responses to their trailing-slash HTML URL', () => {
    expect(
      canonicalLinkHeader('/platforms/aws.md', new URL('https://aistacks.dev/platforms/aws/')),
    ).toBe('<https://aistacks.dev/platforms/aws/>; rel="canonical"');
    expect(
      canonicalLinkHeader('/platforms/aws.md', new URL('https://aistacks.dev/platforms/aws.md')),
    ).toBe('<https://aistacks.dev/platforms/aws/>; rel="canonical"');
  });

  it('strips query parameters and hash from the canonical URL', () => {
    expect(
      canonicalLinkHeader(
        '/platforms/aws.md',
        new URL('https://aistacks.dev/platforms/aws/?utm_source=test#pricing'),
      ),
    ).toBe('<https://aistacks.dev/platforms/aws/>; rel="canonical"');
  });

  it('keeps the original host even for multi-slash paths', () => {
    expect(
      canonicalLinkHeader('///evil.com.md', new URL('https://aistacks.dev///evil.com/')),
    ).toBe('<https://aistacks.dev///evil.com/>; rel="canonical"');
  });

  it('returns null for non-markdown paths', () => {
    expect(canonicalLinkHeader('/', new URL('https://aistacks.dev/'))).toBeNull();
    expect(
      canonicalLinkHeader('/platforms/aws/', new URL('https://aistacks.dev/platforms/aws/')),
    ).toBeNull();
    expect(canonicalLinkHeader('/llms.txt', new URL('https://aistacks.dev/llms.txt'))).toBeNull();
  });
});
