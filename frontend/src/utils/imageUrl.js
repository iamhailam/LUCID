const NETLIFY_ALLOWED_HOSTS = new Set([
  'images.unsplash.com',
  'cdn.dummyjson.com',
  'thumb.wikimedia.org',
  'upload.wikimedia.org',
]);

function isNetlifyHosted() {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.endsWith('.netlify.app');
}

/**
 * Tối ưu đường dẫn ảnh theo nền tảng deploy:
 * - Trên Netlify: dùng Netlify Image CDN (/.netlify/images) nén WebP.
 * - Trên Vercel / Localhost: tối ưu trực tiếp tham số kích thước/WebP cho Unsplash CDN
 *   và giữ nguyên đường dẫn đã xác minh cho các CDN khác (tránh 404 /.netlify/images trên Vercel).
 */
export function optimizeImageUrl(rawUrl, { width = 540, quality = 75 } = {}) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (rawUrl.startsWith('/') || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    if (isNetlifyHosted() && NETLIFY_ALLOWED_HOSTS.has(parsed.hostname)) {
      const params = new URLSearchParams({
        url: rawUrl,
        w: String(width),
        q: String(quality),
        fm: 'webp',
      });
      return `/.netlify/images?${params.toString()}`;
    }
    if (parsed.hostname === 'images.unsplash.com') {
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('fit', 'crop');
      parsed.searchParams.set('w', String(width));
      parsed.searchParams.set('q', String(quality));
      parsed.searchParams.set('fm', 'webp');
      return parsed.toString();
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

export function isStudioCutoutUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  return rawUrl.includes('cdn.dummyjson.com/') || /\/products\/[a-f0-9-]{36}\.(webp|png|jpg)$/i.test(rawUrl);
}

export function handleOptimizedImageError(rawUrl) {
  return (event) => {
    const img = event.currentTarget;
    if (img.dataset.fallbackApplied === '1' || !rawUrl || img.src === rawUrl) return;
    img.dataset.fallbackApplied = '1';
    img.src = rawUrl;
  };
}
