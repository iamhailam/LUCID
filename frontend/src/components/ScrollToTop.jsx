import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Tự động cuộn lên đầu trang khi người dùng chuyển tuyến đường,
 * chọn danh mục, lọc thương hiệu, chuyển Flash Sale hoặc đổi trang bộ sưu tập.
 */
export function ScrollToTop() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname, search]);

  return null;
}
