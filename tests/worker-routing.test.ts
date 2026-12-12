/**
 * Unit tests for the Cloudflare Worker routing helpers (worker/routing.js)
 * and Worker entrypoint (worker/index.js). Verifies canonical host redirects
 * (www. to apex), Accept: text/markdown content negotiation, canonical Link
 * headers on .md responses, and direct asset serving without any alpha gate.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  apexRedirectLocation,
  wantsMarkdown,
  resolveAssetPath,
  canonicalLinkHeader,
} from '../worker/routing.js';
import worker from '../worker/index.js';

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

  it('returns null for the apex and other non-www hosts', () => {
    expect(apexRedirectLocation(new URL('https://aistacks.dev/'))).toBeNull();
    expect(apexRedirectLocation(new URL('https://aistacks.example.workers.dev/'))).toBeNull();
    expect(apexRedirectLocation(new URL('http://127.0.0.1:8787/'))).toBeNull();
  });
});

describe('wantsMarkdown', () => {
  it('matches text/markdown case-insensitively and within multi-type headers', () => {
    expect(wantsMarkdown('text/markdown')).toBe(true);
    expect(wantsMarkdown('TEXT/MARKDOWN; charset=utf-8')).toBe(true);
    expect(wantsMarkdown('text/html, text/markdown;q=0.9, */*;q=0.1')).toBe(true);
  });

  it('returns false for missing, empty, or non-markdown Accept headers', () => {
    expect(wantsMarkdown(undefined)).toBe(false);
    expect(wantsMarkdown(null)).toBe(false);
    expect(wantsMarkdown('')).toBe(false);
    expect(wantsMarkdown('text/html, application/xhtml+xml')).toBe(false);
  });
});

describe('resolveAssetPath', () => {
  it('rewrites non-root page paths to .md when Accept requests text/markdown', () => {
    expect(resolveAssetPath('/platforms/aws/', 'text/markdown')).toBe('/platforms/aws.md');
    expect(resolveAssetPath('/about/', 'text/markdown, text/html;q=0.5')).toBe('/about.md');
  });

  it('leaves the root path unchanged even when Accept requests text/markdown', () => {
    expect(resolveAssetPath('/', 'text/markdown')).toBe('/');
  });

  it('leaves non-page paths unchanged when Accept requests text/markdown', () => {
    expect(resolveAssetPath('/platforms/aws.md', 'text/markdown')).toBe('/platforms/aws.md');
    expect(resolveAssetPath('/llms.txt', 'text/markdown')).toBe('/llms.txt');
    expect(resolveAssetPath('/robots.txt', 'text/markdown')).toBe('/robots.txt');
  });

  it('leaves page paths unchanged when Accept does not request text/markdown', () => {
    expect(resolveAssetPath('/platforms/aws/', 'text/html')).toBe('/platforms/aws/');
    expect(resolveAssetPath('/platforms/aws/', null)).toBe('/platforms/aws/');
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

  it('strips query parameters from the canonical URL', () => {
    expect(
      canonicalLinkHeader(
        '/platforms/aws.md',
        new URL('https://aistacks.dev/platforms/aws/?utm_source=test'),
      ),
    ).toBe('<https://aistacks.dev/platforms/aws/>; rel="canonical"');
  });

  it('returns null for non-markdown paths', () => {
    expect(canonicalLinkHeader('/', new URL('https://aistacks.dev/'))).toBeNull();
    expect(
      canonicalLinkHeader('/platforms/aws/', new URL('https://aistacks.dev/platforms/aws/')),
    ).toBeNull();
    expect(canonicalLinkHeader('/llms.txt', new URL('https://aistacks.dev/llms.txt'))).toBeNull();
  });
});

describe('worker.fetch', () => {
  function mockEnv(handler: (req: Request) => Response | Promise<Response>) {
    return {
      ASSETS: {
        fetch: vi.fn(handler),
      },
    };
  }

  it('301-redirects www requests to the apex before touching ASSETS', async () => {
    const env = mockEnv(() => new Response('unexpected', { status: 500 }));
    const req = new Request('https://www.aistacks.dev/platforms/aws/?ref=1');
    const res = await worker.fetch(req, env);

    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('https://aistacks.dev/platforms/aws/?ref=1');
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('serves normal HTML page requests directly without a canonical Link header', async () => {
    const env = mockEnv(
      () => new Response('<html>ok</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );
    const req = new Request('https://aistacks.dev/platforms/aws/', {
      headers: { Accept: 'text/html' },
    });
    const res = await worker.fetch(req, env);

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<html>ok</html>');
    expect(res.headers.get('Link')).toBeNull();
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(1);
    const fetchedReq = env.ASSETS.fetch.mock.calls[0][0] as Request;
    expect(new URL(fetchedReq.url).pathname).toBe('/platforms/aws/');
  });

  it('negotiates Accept: text/markdown on page paths to .md and attaches canonical Link header', async () => {
    const env = mockEnv(
      () =>
        new Response('# AWS', {
          status: 200,
          headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
        }),
    );
    const req = new Request('https://aistacks.dev/platforms/aws/?v=2', {
      headers: { Accept: 'text/markdown' },
    });
    const res = await worker.fetch(req, env);

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('# AWS');
    expect(res.headers.get('Link')).toBe('<https://aistacks.dev/platforms/aws/>; rel="canonical"');
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(1);
    const fetchedReq = env.ASSETS.fetch.mock.calls[0][0] as Request;
    expect(fetchedReq.url).toBe('https://aistacks.dev/platforms/aws.md?v=2');
  });

  it('attaches canonical Link header on direct .md requests that return 200', async () => {
    const env = mockEnv(
      () =>
        new Response('# About', {
          status: 200,
          headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
        }),
    );
    const req = new Request('https://aistacks.dev/about.md');
    const res = await worker.fetch(req, env);

    expect(res.status).toBe(200);
    expect(res.headers.get('Link')).toBe('<https://aistacks.dev/about/>; rel="canonical"');
  });

  it('does not attach canonical Link header when ASSETS returns non-200 for a .md path', async () => {
    const env = mockEnv(() => new Response('Not Found', { status: 404 }));
    const req = new Request('https://aistacks.dev/missing/', {
      headers: { Accept: 'text/markdown' },
    });
    const res = await worker.fetch(req, env);

    expect(res.status).toBe(404);
    expect(res.headers.get('Link')).toBeNull();
  });

  it('does not rewrite the root path when Accept: text/markdown is sent', async () => {
    const env = mockEnv(() => new Response('<html>home</html>', { status: 200 }));
    const req = new Request('https://aistacks.dev/', {
      headers: { Accept: 'text/markdown' },
    });
    const res = await worker.fetch(req, env);

    expect(res.status).toBe(200);
    expect(res.headers.get('Link')).toBeNull();
    const fetchedReq = env.ASSETS.fetch.mock.calls[0][0] as Request;
    expect(new URL(fetchedReq.url).pathname).toBe('/');
  });

  it('serves assets directly without an alpha gate even if a legacy ALPHA_PASSWORD binding exists', async () => {
    const env = {
      ...mockEnv(() => new Response('<html>public</html>', { status: 200 })),
      ALPHA_PASSWORD: 'legacy-secret',
    };
    const req = new Request('https://aistacks.dev/');
    const res = await worker.fetch(req, env);

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<html>public</html>');
  });
});
