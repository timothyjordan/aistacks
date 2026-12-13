/**
 * End-to-end unit tests for the Cloudflare Worker entrypoint (worker/index.js)
 * using an in-memory ASSETS binding stub.
 */
import { describe, it, expect } from 'vitest';
import worker from '../worker/index.js';
import { COOKIE_NAME, LOGIN_PATH, tokenFor } from '../worker/alpha-gate.js';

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
  it('301-redirects www.* to the apex before checking auth', async () => {
    const { env } = makeEnv({}, { ALPHA_PASSWORD: 'secret' });
    const res = await worker.fetch(new Request('https://www.aistacks.dev/platforms/aws/?x=1'), env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('https://aistacks.dev/platforms/aws/?x=1');
  });

  it('handles malformed percent-encoding in Cookie header without throwing 500', async () => {
    const password = 'secret';
    const token = await tokenFor(password);
    const { env } = makeEnv({ '/': { status: 200, body: '<h1>Home</h1>' } }, { ALPHA_PASSWORD: password });

    // Unauthenticated with bad sibling cookie -> 401 interstitial, not 500.
    const unauthed = await worker.fetch(
      new Request('https://aistacks.dev/', { headers: { Cookie: 'bad=%E0%A4%A; other=%2' } }),
      env,
    );
    expect(unauthed.status).toBe(401);
    expect(await unauthed.text()).toContain('Invite-only alpha');

    // Authenticated with bad sibling cookie -> 200 with private, no-store.
    const authed = await worker.fetch(
      new Request('https://aistacks.dev/', {
        headers: { Cookie: `bad=%E0%A4%A; ${COOKIE_NAME}=${token}` },
      }),
      env,
    );
    expect(authed.status).toBe(200);
    expect(authed.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('returns 400 interstitial on non-form POST to /__alpha/login instead of throwing 500', async () => {
    const { env } = makeEnv({}, { ALPHA_PASSWORD: 'secret' });

    const jsonPost = await worker.fetch(
      new Request(`https://aistacks.dev${LOGIN_PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'secret' }),
      }),
      env,
    );
    expect(jsonPost.status).toBe(400);
    expect(jsonPost.headers.get('Cache-Control')).toBe('no-store');
    expect(await jsonPost.text()).toContain('did not match');

    const emptyPost = await worker.fetch(
      new Request(`https://aistacks.dev${LOGIN_PATH}`, { method: 'POST' }),
      env,
    );
    expect(emptyPost.status).toBe(400);
  });

  it('authenticates valid form POST and rejects wrong password or file upload', async () => {
    const { env } = makeEnv({}, { ALPHA_PASSWORD: 'secret' });

    const okForm = new URLSearchParams({ password: 'secret' });
    const okRes = await worker.fetch(
      new Request(`https://aistacks.dev${LOGIN_PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: okForm.toString(),
      }),
      env,
    );
    expect(okRes.status).toBe(303);
    expect(okRes.headers.get('Location')).toBe('/');
    expect(okRes.headers.get('Set-Cookie')).toContain(`${COOKIE_NAME}=`);

    const wrongForm = new URLSearchParams({ password: 'wrong' });
    const badRes = await worker.fetch(
      new Request(`https://aistacks.dev${LOGIN_PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: wrongForm.toString(),
      }),
      env,
    );
    expect(badRes.status).toBe(401);

    const fileForm = new FormData();
    fileForm.set('password', new File(['secret'], 'pw.txt', { type: 'text/plain' }));
    const fileRes = await worker.fetch(
      new Request(`https://aistacks.dev${LOGIN_PATH}`, { method: 'POST', body: fileForm }),
      env,
    );
    expect(fileRes.status).toBe(401);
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

    // Markdown negotiation hit
    const mdRes = await worker.fetch(
      new Request('https://aistacks.dev/platforms/aws/', {
        headers: { Accept: 'text/markdown, text/html;q=0.9' },
      }),
      env,
    );
    expect(mdRes.status).toBe(200);
    expect(await mdRes.text()).toBe('# AWS');
    expect(mdRes.headers.get('Link')).toBe('<https://aistacks.dev/platforms/aws/>; rel="canonical"');
    expect(mdRes.headers.get('Vary')).toBe('Accept');

    // HTML request on the same page also carries Vary: Accept and preserves ungated Cache-Control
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
