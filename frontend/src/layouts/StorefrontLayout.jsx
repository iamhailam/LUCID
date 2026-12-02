import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Search,
  Heart,
  ShoppingBag,
  User,
  Menu,
  X,
  ShieldCheck,
  LogOut,
  Zap,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useCart } from '../contexts/CartContext.jsx';

const NAV_LINKS = [
  { to: '/products', label: 'Bộ sưu tập' },
  { to: '/products?gender=WOMEN', label: 'Nữ' },
  { to: '/products?gender=MEN', label: 'Nam' },
  { to: '/brands', label: 'Thương hiệu' },
  { to: '/flash-sale', label: 'Flash Sale', accent: true },
];

export function StorefrontLayout() {
  const { user, isAuthenticated, isStaff, isCustomer, logout } = useAuth();
  const { cartCount, wishlistCount } = useCart();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const navigate = useNavigate();

  const handleSearch = (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchOpen(false);
    setMobileMenuOpen(false);
    navigate(q ? `/products?search=${encodeURIComponent(q)}` : '/products');
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Announcement Bar */}
      <div className="bg-ink px-4 py-2 text-center text-[11px] tracking-[0.16em] text-cream uppercase">
        Miễn phí vận chuyển cho đơn từ 1.500.000 ₫ • Thanh toán COD toàn quốc • Đổi trả trong 7 ngày
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:h-20 lg:px-8">
          {/* Left: Mobile toggle + Desktop nav */}
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="flex h-10 w-10 items-center justify-center text-ink lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <nav aria-label="Điều hướng chính" className="hidden items-center gap-6 lg:flex">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  className={`inline-flex items-center gap-1 text-xs font-medium tracking-[0.12em] uppercase transition-colors hover:text-bronze-text ${
                    item.accent ? 'text-bronze-text' : 'text-ink'
                  }`}
                >
                  {item.accent && <Zap className="h-3.5 w-3.5" />}
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Center: Editorial Wordmark */}
          <Link
            to="/"
            className="font-serif text-2xl font-semibold tracking-[0.34em] text-ink sm:text-3xl"
            aria-label="LUCID Trang chủ"
          >
            LUCID
          </Link>

          {/* Right: Utility Icons */}
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Tìm kiếm sản phẩm"
              className="flex h-10 w-10 items-center justify-center text-ink transition-colors hover:text-bronze-text"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>

            {isStaff && (
              <Link
                to="/admin"
                className="hidden items-center gap-1.5 border border-ink px-3 py-1.5 text-[11px] font-medium tracking-wider text-ink uppercase transition-colors hover:bg-ink hover:text-canvas sm:inline-flex"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Quản trị
              </Link>
            )}

            {(!isAuthenticated || isCustomer) && (
              <>
                <Link
                  to="/wishlist"
                  aria-label="Danh sách yêu thích"
                  className="relative flex h-10 w-10 items-center justify-center text-ink transition-colors hover:text-bronze-text"
                >
                  <Heart className="h-[18px] w-[18px]" />
                  {wishlistCount > 0 && (
                    <span className="absolute top-1.5 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-bronze-text px-1 text-[10px] font-medium text-canvas">
                      {wishlistCount}
                    </span>
                  )}
                </Link>

                <Link
                  to="/cart"
                  aria-label="Giỏ hàng"
                  className="relative flex h-10 w-10 items-center justify-center text-ink transition-colors hover:text-bronze-text"
                >
                  <ShoppingBag className="h-[18px] w-[18px]" />
                  {cartCount > 0 && (
                    <span className="absolute top-1.5 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ink px-1 text-[10px] font-medium text-canvas">
                      {cartCount}
                    </span>
                  )}
                </Link>
              </>
            )}

            {isAuthenticated ? (
              <div className="flex items-center gap-1">
                <Link
                  to={isCustomer ? '/account' : '/admin'}
                  aria-label="Tài khoản của tôi"
                  className="flex h-10 items-center gap-1.5 px-2 text-xs font-medium text-ink transition-colors hover:text-bronze-text"
                >
                  <User className="h-[18px] w-[18px]" />
                  <span className="hidden max-w-[100px] truncate md:inline">
                    {user?.fullName || user?.full_name}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Đăng xuất"
                  className="hidden h-10 w-9 items-center justify-center text-muted hover:text-ink sm:flex"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="flex h-10 items-center gap-1.5 px-2.5 text-xs font-medium tracking-wider text-ink uppercase hover:text-bronze-text"
              >
                <User className="h-[18px] w-[18px]" />
                <span className="hidden sm:inline">Đăng nhập</span>
              </Link>
            )}
          </div>
        </div>

        {/* Expandable Search Bar */}
        {searchOpen && (
          <div className="border-t border-border bg-cream/60 px-4 py-3">
            <form onSubmit={handleSearch} className="mx-auto flex max-w-2xl items-center gap-2">
              <label htmlFor="header-search-input" className="sr-only">
                Tìm kiếm sản phẩm
              </label>
              <input
                id="header-search-input"
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm áo sơ mi, áo khoác, thương hiệu..."
                className="min-h-[42px] flex-1 border border-border bg-canvas px-4 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[42px] bg-ink px-5 text-xs font-medium tracking-widest text-canvas uppercase hover:bg-neutral-800"
              >
                Tìm
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/45" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative flex w-80 max-w-[85vw] flex-col bg-canvas p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <span className="font-serif text-2xl font-semibold tracking-[0.28em]">LUCID</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu"
                className="flex h-10 w-10 items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-6 flex flex-col gap-1">
              {NAV_LINKS.map((item) => (
                <NavLink
                  key={item.label}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-3 text-sm font-medium tracking-[0.12em] text-ink uppercase hover:text-bronze-text"
                >
                  {item.label}
                </NavLink>
              ))}
              <div className="my-3 border-t border-border" />
              {isStaff && (
                <Link
                  to="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-3 text-sm font-medium tracking-wider text-bronze-text uppercase"
                >
                  Khu vực Quản trị (Admin)
                </Link>
              )}
              {isAuthenticated ? (
                <>
                  {isCustomer && (
                    <Link
                      to="/account"
                      onClick={() => setMobileMenuOpen(false)}
                      className="py-3 text-sm text-ink"
                    >
                      Tài khoản &amp; Đơn hàng
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleLogout();
                    }}
                    className="py-3 text-left text-sm text-red-700"
                  >
                    Đăng xuất
                  </button>
                </>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-3 text-sm font-medium text-ink"
                >
                  Đăng nhập / Đăng ký
                </Link>
              )}
            </nav>
          </div>
        </div>
      )}

      {/* Page Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Editorial Luxury Dark Footer */}
      <footer className="mt-20 border-t border-ink bg-ink text-cream">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 pt-16 pb-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
          <div className="space-y-4">
            <p className="text-[11px] font-medium tracking-[0.22em] text-bronze uppercase">Maison &amp; Curation</p>
            <p className="text-sm leading-relaxed text-neutral-300">
              Không gian thời trang nam nữ đa thương hiệu theo tinh thần tối giản đương đại. Tuyển chọn thiết kế tinh xảo từ các nhà mốt và thương hiệu thể thao hàng đầu.
            </p>
          </div>

          <div>
            <h3 className="font-sans text-[11px] font-semibold tracking-[0.2em] text-neutral-400 uppercase">Khám phá</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-neutral-300">
              <li>
                <Link to="/products" className="transition-colors hover:text-canvas">
                  Tất cả sản phẩm
                </Link>
              </li>
              <li>
                <Link to="/products?gender=WOMEN" className="transition-colors hover:text-canvas">
                  Thời trang Nữ
                </Link>
              </li>
              <li>
                <Link to="/products?gender=MEN" className="transition-colors hover:text-canvas">
                  Thời trang Nam
                </Link>
              </li>
              <li>
                <Link to="/flash-sale" className="transition-colors hover:text-canvas">
                  Chương trình Flash Sale
                </Link>
              </li>
              <li>
                <Link to="/brands" className="transition-colors hover:text-canvas">
                  Thương hiệu đối tác
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-sans text-[11px] font-semibold tracking-[0.2em] text-neutral-400 uppercase">
              Dịch vụ khách hàng
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-neutral-300">
              <li>Thanh toán khi nhận hàng (COD)</li>
              <li>Phí giao hàng tiêu chuẩn: 30.000 ₫</li>
              <li>Đổi trả linh hoạt trong 07 ngày</li>
              <li>
                <Link to="/account/orders" className="transition-colors hover:text-canvas">
                  Tra cứu đơn hàng
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-sans text-[11px] font-semibold tracking-[0.2em] text-neutral-400 uppercase">
              Boutique &amp; Liên hệ
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-neutral-300">
              <li>128 Đồng Khởi, Quận 1, TP. Hồ Chí Minh</li>
              <li>Giờ mở cửa: 09:00 — 21:30 hàng ngày</li>
              <li>Email: care@lucid.vn</li>
            </ul>
          </div>
        </div>

        <div className="mx-auto max-w-7xl border-t border-white/10 px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center justify-between gap-2 text-center text-xs text-neutral-400 sm:flex-row sm:text-left">
            <span>© {new Date().getFullYear()} LUCID Fashion. All rights reserved.</span>
            <span>Hình ảnh &amp; dữ liệu minh họa sử dụng cho phiên bản trình diễn.</span>
          </div>
        </div>

        {/* Monumental Editorial Wordmark */}
        <div className="overflow-hidden border-t border-white/10 px-4 py-8 text-center sm:py-10">
          <span
            aria-hidden="true"
            className="block select-none font-serif text-[clamp(3.25rem,13vw,9.5rem)] leading-none font-semibold tracking-[0.42em] text-cream/95 uppercase"
          >
            LUCID
          </span>
        </div>
      </footer>
    </div>
  );
}
