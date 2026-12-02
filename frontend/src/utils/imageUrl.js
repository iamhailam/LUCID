const NETLIFY_ALLOWED_HOSTS = new Set([
  'images.unsplash.com',
  'cdn.dummyjson.com',
  'thumb.wikimedia.org',
  'upload.wikimedia.org',
]);

function isLocalBrowserHost() {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/**
 * Định tuyến ảnh từ nguồn ngoài qua Netlify Image CDN ở môi trường production
 * để tự động nén WebP/AVIF, resize đúng kích thước hiển thị và tránh rate-limit
 * từ các nguồn ảnh bên thứ ba (như Wikimedia Commons).
 */
export function optimizeImageUrl(rawUrl, { width = 540, quality = 75 } = {}) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (rawUrl.startsWith('/') || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
    return rawUrl;
  }
  if (isLocalBrowserHost()) {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    if (!NETLIFY_ALLOWED_HOSTS.has(parsed.hostname)) {
      return rawUrl;
    }
    const params = new URLSearchParams({
      url: rawUrl,
      w: String(width),
      q: String(quality),
      fm: 'webp',
    });
    return `/.netlify/images?${params.toString()}`;
  } catch {
    return rawUrl;
  }
}

export function isStudioCutoutUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  return rawUrl.includes('cdn.dummyjson.com/');
}

export function handleOptimizedImageError(rawUrl) {
  return (event) => {
    const img = event.currentTarget;
    if (img.dataset.fallbackApplied === '1' || !rawUrl || img.src === rawUrl) return;
    img.dataset.fallbackApplied = '1';
    img.src = rawUrl;
  };
}
