const configuredOrigin = process.env.LUCID_API_ORIGIN;
const apiOrigin = URL.canParse(configuredOrigin) ? new URL(configuredOrigin) : null;

if (
  apiOrigin?.protocol !== 'https:' ||
  apiOrigin.username ||
  apiOrigin.password ||
  apiOrigin.href !== `${apiOrigin.origin}/`
) {
  throw new Error('LUCID_API_ORIGIN must be the HTTPS origin of the Render API.');
}

export const config = {
  rewrites: [{ source: '/(.*)', destination: '/index.html' }],
  headers: [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
  ],
};

// Git import reads the exported object statically. Add the API rewrite when
// Vercel evaluates the file with the build environment.
config.rewrites.unshift({
  source: '/api/v1/:path*',
  destination: `${apiOrigin.origin}/api/v1/:path*`,
});
