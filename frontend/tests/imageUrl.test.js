import { describe, expect, it } from 'vitest';
import { isStudioCutoutUrl, optimizeImageUrl } from '../src/utils/imageUrl.js';

describe('imageUrl helpers', () => {
  it('identifies studio cutouts (including Cloudflare R2 UUID WebP catalog images) cleanly', () => {
    expect(isStudioCutoutUrl('https://cdn.dummyjson.com/product-images/mens-shoes/nike-air-jordan-1-red-and-black/thumbnail.webp')).toBe(true);
    expect(isStudioCutoutUrl('https://pub-example.r2.dev/products/f28654a0-a44d-40a4-ab45-8734e72ac1d2.webp')).toBe(true);
    expect(isStudioCutoutUrl('https://images.unsplash.com/photo-1539533018447-63fcce2678e3?w=900')).toBe(false);
  });

  it('keeps local and relative URLs intact in test/local environment', () => {
    expect(optimizeImageUrl('/api/v1/uploads/test.png')).toBe('/api/v1/uploads/test.png');
    expect(
      optimizeImageUrl('https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/Panda_Nike_Dunk.jpg/960px-Panda_Nike_Dunk.jpg')
    ).toBe('https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/Panda_Nike_Dunk.jpg/960px-Panda_Nike_Dunk.jpg');
  });
});
