/**
 * End-to-end unit tests for the Cloudflare Worker entrypoint (worker/index.js)
 * using an in-memory ASSETS binding stub.
 */
import { describe, it, expect } from 'vitest';
import worker from '../worker/index.js';

interface AssetRecord {
  status: number;
  body: string;
  headers?: Record<string, string>;
}

function makeEnv(
  assets: Record<string, AssetRecord>,
  extra: { ALPHA_PASSWORD?: string } = {},
) {
  const seenUrls: string[] = [];
  const seenFullUrls: string[] = [];
  let cancelledBodies = 0;

  const env = {
    ...extra,
    ASSETS: {
      async fetch(req: Request) {
        const u = new URL(req.url);
        seenUrls.push(u.pathname + u.search);
        seenFullUrls.push(req.url);
        const rec = assets[u.pathname];
        if (!rec) {
          const stream = new ReadableStream({
            cancel() {
              cancelledBodies += 1;
            },
          });
          return new Response(stream, { status: 404, headers: { 'Content-Type': 'text/plain' } });
        }
        return new Response(rec.body, {
          status: rec.status,
          headers: rec.headers ?? { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
  };

  return { env, seenUrls, seenFullUrls, getCancelledBodies: () => cancelledBodies };
}

describe('worker/index.js', () => {
  it('301-redirects www.* to the apex before touching ASSETS', async () => {
    const { env, seenUrls } = makeEnv({});
    const res = await worker.fetch(new Request('https://www.aistacks.dev/platforms/aws/?x=1'), env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('https://aistacks.dev/platforms/aws/?x=1');
    expect(seenUrls).toEqual([]);
  });

  it('301-redirects retired /skills/ and /skills.md paths to /about equivalents before touching ASSETS', async () => {
    const { env, seenUrls } = makeEnv({});
    const htmlRedirect = await worker.fetch(new Request('https://aistacks.dev/skills/'), env);
    expect(htmlRedirect.status).toBe(301);
    expect(htmlRedirect.headers.get('Location')).toBe('https://aistacks.dev/about/');

    const mdRedirect = await worker.fetch(new Request('https://aistacks.dev/skills.md'), env);
    expect(mdRedirect.status).toBe(301);
    expect(mdRedirect.headers.get('Location')).toBe('https://aistacks.dev/about.md');
    expect(seenUrls).toEqual([]);
  });

  it('serves assets directly even if a legacy ALPHA_PASSWORD binding is still present', async () => {
    const { env } = makeEnv(
      { '/': { status: 200, body: '<h1>Public</h1>' } },
      { ALPHA_PASSWORD: 'legacy-secret' },
    );
    const res = await worker.fetch(new Request('https://aistacks.dev/'), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<h1>Public</h1>');
  });

  it('negotiates .md on Accept: text/markdown, sets Link + Vary: Accept, and falls back to HTML on 404', async () => {
    const { env, seenUrls, getCancelledBodies } = makeEnv({
      '/platforms/aws/': {
        status: 200,
        body: '<h1>AWS</h1>',
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
      },
      '/platforms/aws.md': {
        status: 200,
        body: '# AWS',
        headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
      },
      '/no-mirror/': {
        status: 200,
        body: '<h1>HTML only</h1>',
        headers: { 'Content-Type': 'text/html; charset=utf-8', Vary: 'Accept-Encoding' },
      },
    });

    // Markdown negotiation hit (query stripped from canonical Link)
    const mdRes = await worker.fetch(
      new Request('https://aistacks.dev/platforms/aws/?v=2', {
        headers: { Accept: 'text/markdown, text/html;q=0.9' },
      }),
      env,
    );
    expect(mdRes.status).toBe(200);
    expect(await mdRes.text()).toBe('# AWS');
    expect(mdRes.headers.get('Link')).toBe('<https://aistacks.dev/platforms/aws/>; rel="canonical"');
    expect(mdRes.headers.get('Vary')).toBe('Accept');

    // HEAD also negotiates to .md
    const headRes = await worker.fetch(
      new Request('https://aistacks.dev/platforms/aws/', {
        method: 'HEAD',
        headers: { Accept: 'text/markdown' },
      }),
      env,
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get('Link')).toBe('<https://aistacks.dev/platforms/aws/>; rel="canonical"');
    expect(headRes.headers.get('Vary')).toBe('Accept');

    // Direct .md request gets canonical Link header (and no extra Vary)
    const directMdRes = await worker.fetch(new Request('https://aistacks.dev/platforms/aws.md'), env);
    expect(directMdRes.status).toBe(200);
    expect(directMdRes.headers.get('Link')).toBe('<https://aistacks.dev/platforms/aws/>; rel="canonical"');
    expect(directMdRes.headers.get('Vary')).toBeNull();

    // HTML request on the same page also carries Vary: Accept and preserves Cache-Control
    const htmlRes = await worker.fetch(
      new Request('https://aistacks.dev/platforms/aws/', { headers: { Accept: 'text/html' } }),
      env,
    );
    expect(htmlRes.status).toBe(200);
    expect(await htmlRes.text()).toBe('<h1>AWS</h1>');
    expect(htmlRes.headers.get('Vary')).toBe('Accept');
    expect(htmlRes.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(htmlRes.headers.get('Link')).toBeNull();

    // Missing .md mirror falls back cleanly to HTML, cancels 404 body, and preserves existing Vary
    const fbRes = await worker.fetch(
      new Request('https://aistacks.dev/no-mirror/', {
        headers: { Accept: 'text/markdown, text/html;q=0.9' },
      }),
      env,
    );
    expect(fbRes.status).toBe(200);
    expect(await fbRes.text()).toBe('<h1>HTML only</h1>');
    expect(fbRes.headers.get('Vary')).toBe('Accept-Encoding, Accept');
    expect(fbRes.headers.get('Link')).toBeNull();
    expect(getCancelledBodies()).toBe(1);

    // text/markdown;q=0 does not negotiate to .md
    const q0Res = await worker.fetch(
      new Request('https://aistacks.dev/platforms/aws/', {
        headers: { Accept: 'text/markdown;q=0, text/html' },
      }),
      env,
    );
    expect(await q0Res.text()).toBe('<h1>AWS</h1>');

    // POST does not rewrite to .md
    seenUrls.length = 0;
    await worker.fetch(
      new Request('https://aistacks.dev/platforms/aws/', {
        method: 'POST',
        headers: { Accept: 'text/markdown' },
      }),
      env,
    );
    expect(seenUrls).toEqual(['/platforms/aws/']);
  });

  it('does not rewrite the root path when Accept: text/markdown is sent', async () => {
    const { env, seenUrls } = makeEnv({
      '/': { status: 200, body: '<h1>Home</h1>' },
    });
    const res = await worker.fetch(
      new Request('https://aistacks.dev/', { headers: { Accept: 'text/markdown' } }),
      env,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Link')).toBeNull();
    expect(seenUrls).toEqual(['/']);
  });

  it('safely handles multi-slash paths without protocol-relative URL parsing errors', async () => {
    const { env, seenUrls, seenFullUrls } = makeEnv({});
    const res1 = await worker.fetch(
      new Request('https://aistacks.dev///', { headers: { Accept: 'text/markdown' } }),
      env,
    );
    expect(res1.status).toBe(404);
    expect(seenUrls).toEqual(['///']);
    expect(seenFullUrls).toEqual(['https://aistacks.dev///']);

    seenUrls.length = 0;
    seenFullUrls.length = 0;
    const res2 = await worker.fetch(
      new Request('https://aistacks.dev///evil.com/', { headers: { Accept: 'text/markdown' } }),
      env,
    );
    expect(res2.status).toBe(404);
    expect(seenUrls).toEqual(['///evil.com.md', '///evil.com/']);
    expect(seenFullUrls).toEqual([
      'https://aistacks.dev///evil.com.md',
      'https://aistacks.dev///evil.com/',
    ]);
  });
});
