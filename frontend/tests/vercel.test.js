import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Vercel API rewrite', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllEnvs());

  it('routes /api/v1 to Render before the SPA fallback', async () => {
    vi.stubEnv('LUCID_API_ORIGIN', 'https://test.example/');
    const { config } = await import('../vercel.js');

    expect(config.rewrites).toEqual([
      { source: '/api/v1/:path*', destination: 'https://test.example/api/v1/:path*' },
      { source: '/(.*)', destination: '/index.html' },
    ]);
  });

  it.each([undefined, 'http://test.example', 'https://test.example/api/v1', 'https://user:pass@test.example'])(
    'rejects invalid API origin %s',
    async (origin) => {
      vi.stubEnv('LUCID_API_ORIGIN', origin);

      await expect(import('../vercel.js')).rejects.toThrow('LUCID_API_ORIGIN must be the HTTPS origin');
    }
  );
});
