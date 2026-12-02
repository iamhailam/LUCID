import { afterEach, describe, it, expect, vi } from 'vitest';
import { api, getApiBaseUrl } from '../src/services/apiClient.js';

describe('T03 Frontend apiClient configuration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mặc định sử dụng /api/v1 khi không truyền biến môi trường', () => {
    expect(getApiBaseUrl({})).toBe('/api/v1');
  });

  it('chuẩn hóa bỏ dấu gạch chéo dư ở cuối VITE_API_BASE_URL', () => {
    expect(getApiBaseUrl({ VITE_API_BASE_URL: 'http://localhost:4000/api/v1/' })).toBe(
      'http://localhost:4000/api/v1'
    );
  });

  it('hiển thị đúng thông báo lỗi mạng chuẩn khi kết nối thất bại', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api.get('/products')).rejects.toThrow('Lỗi mạng. Vui lòng thử lại !');
  });
});
