import { describe, it, expect } from 'vitest';
import { getApiBaseUrl } from '../src/services/apiClient.js';

describe('T03 Frontend apiClient configuration', () => {
  it('mặc định sử dụng /api/v1 khi không truyền biến môi trường', () => {
    expect(getApiBaseUrl({})).toBe('/api/v1');
  });

  it('chuẩn hóa bỏ dấu gạch chéo dư ở cuối VITE_API_BASE_URL', () => {
    expect(getApiBaseUrl({ VITE_API_BASE_URL: 'http://localhost:4000/api/v1/' })).toBe(
      'http://localhost:4000/api/v1'
    );
  });
});
