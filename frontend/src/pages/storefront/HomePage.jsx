import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Zap, Truck, ShieldCheck, RotateCcw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { Button, ErrorState, ProductCard, ProductGridSkeleton } from '../../components/ui/UIKit.jsx';
import { formatVnd } from '../../utils/format.js';

export function HomePage() {
  const { isAuthenticated, isCustomer } = useAuth();
  const { wishlistIds, toggleWishlist } = useCart();
  const toast = useToast();

  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [products, setProducts] = useState([]);
  const [flashSales, setFlashSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [catRes, brRes, prodRes, fsRes] = await Promise.all([
        api.get('/categories'),
        api.get('/brands'),
        api.get('/products', { query: { limit: 8, sort: 'newest' } }),
        api.get('/flash-sales'),
      ]);
      setCategories(catRes?.data || []);
      setBrands(brRes?.data || []);
      setProducts(prodRes?.data || []);
      setFlashSales(fsRes?.data || []);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu trang chủ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleWishlist = async (productId) => {
    if (!isAuthenticated || !isCustomer) {
      toast.info('Vui lòng đăng nhập bằng tài khoản khách hàng để lưu sản phẩm yêu thích.');
      return;
    }
    try {
      const added = await toggleWishlist(productId);
      toast.success(added ? 'Đã thêm vào danh sách yêu thích.' : 'Đã bỏ khỏi danh sách yêu thích.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const heroImage =
    'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=900&q=80';

  return (
    <div>
      {/* Editorial Hero */}
      <section className="relative border-b border-border bg-cream">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          <div className="space-y-6 lg:col-span-6">
            <p className="text-xs font-medium tracking-[0.26em] text-bronze-text uppercase">
              Bộ sưu tập Thu Đông — Multi-Brand Curated
            </p>
            <h1 className="font-serif text-4xl leading-[1.08] font-semibold tracking-tight text-ink sm:text-5xl lg:text-6xl">
              Tối giản tinh tế,
              <br />
              chuẩn mực đương đại.
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-muted-strong sm:text-base">
              Khám phá các thiết kế nam nữ tuyển chọn từ những nhà mốt đương đại. Tồn kho theo từng kích cỡ cập nhật thời gian thực, thanh toán COD tiện lợi toàn quốc.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link to="/products">
                <Button size="lg">
                  Khám phá bộ sưu tập
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/flash-sale">
                <Button variant="secondary" size="lg">
                  <Zap className="h-4 w-4 text-bronze-text" />
                  Xem Flash Sale
                </Button>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-[4/5] max-h-[540px] w-full overflow-hidden border border-border bg-canvas sm:aspect-[16/11] lg:aspect-[4/5]">
              {heroImage ? (
                <img
                  src={heroImage}
                  alt="Bộ sưu tập thời trang tối giản LUCID"
                  className="h-full w-full object-cover object-center"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-ink text-cream">
                  <span className="font-serif text-4xl tracking-[0.35em]">LUCID</span>
                  <span className="mt-2 text-xs tracking-[0.2em] text-bronze uppercase">Atelier Collection</span>
                </div>
              )}
              <div className="absolute right-4 bottom-4 bg-canvas/95 px-4 py-2.5 text-xs backdrop-blur-sm">
                <span className="font-medium tracking-wider text-ink uppercase">Mã ưu đãi: </span>
                <span className="font-semibold tracking-widest text-bronze-text">LUCID10</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Value Props Strip */}
      <section className="border-b border-border bg-canvas">
        <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-border px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3.5 py-5 sm:px-4">
            <Truck className="h-5 w-5 shrink-0 text-bronze-text" />
            <div>
              <p className="text-xs font-semibold tracking-wider text-ink uppercase">Giao hàng tiêu chuẩn 30.000 ₫</p>
              <p className="text-xs text-muted-strong">Miễn phí vận chuyển cho đơn từ 1.500.000 ₫</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5 py-5 sm:px-6">
            <ShieldCheck className="h-5 w-5 shrink-0 text-bronze-text" />
            <div>
              <p className="text-xs font-semibold tracking-wider text-ink uppercase">Thanh toán COD minh bạch</p>
              <p className="text-xs text-muted-strong">Kiểm tra đơn và thanh toán tiền mặt khi nhận hàng</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5 py-5 sm:px-6">
            <RotateCcw className="h-5 w-5 shrink-0 text-bronze-text" />
            <div>
              <p className="text-xs font-semibold tracking-wider text-ink uppercase">Đổi trả linh hoạt 07 ngày</p>
              <p className="text-xs text-muted-strong">Hỗ trợ đổi kích cỡ hoặc hoàn tiền nhanh chóng</p>
            </div>
          </div>
        </div>
      </section>

      {/* 9 Categories Showcase */}
      {categories.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between border-b border-border pb-4">
            <div>
              <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">Danh mục</p>
              <h2 className="mt-1 font-serif text-3xl font-semibold text-ink">Mua sắm theo phân loại</h2>
            </div>
            <Link to="/products" className="text-xs font-medium tracking-wider text-ink uppercase hover:text-bronze-text">
              Xem tất cả →
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {categories.map((cat) => (
              <Link
                key={cat.categoryId}
                to={`/products?category=${encodeURIComponent(cat.slug)}`}
                className="group flex items-center justify-between border border-border bg-canvas px-4 py-4 transition-colors hover:border-ink hover:bg-cream/60"
              >
                <span className="text-sm font-medium text-ink">{cat.name}</span>
                <ArrowRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-1 group-hover:text-ink" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Active Flash Sale Strip */}
      {flashSales.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
          <div className="border border-ink bg-ink p-6 text-cream sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-[0.2em] text-bronze uppercase">
                  <Zap className="h-3.5 w-3.5" />
                  Đang diễn ra
                </p>
                <h2 className="mt-1 font-serif text-3xl font-semibold text-canvas">Flash Sale Giới Hạn</h2>
              </div>
              <Link to="/flash-sale">
                <Button variant="bronze" size="sm">
                  Xem tất cả suất ưu đãi
                </Button>
              </Link>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {flashSales.slice(0, 4).map((fs) => {
                const orig = Number(fs.sellingPrice || fs.selling_price || 0);
                const disc =
                  (fs.discountType || fs.discount_type) === 'PERCENT'
                    ? Math.round(orig * (1 - Number(fs.discountValue || fs.discount_value) / 100))
                    : Math.max(0, orig - Number(fs.discountValue || fs.discount_value));
                return (
                  <Link
                    key={`${fs.promotionId}-${fs.variantId}`}
                    to={`/products/${fs.productSlug || fs.product_slug}`}
                    className="group flex flex-col justify-between border border-white/15 bg-white/5 p-4 transition-colors hover:border-bronze"
                  >
                    <div>
                      <p className="text-[10px] tracking-widest text-bronze uppercase">{fs.sku}</p>
                      <h3 className="mt-1 line-clamp-2 font-serif text-lg font-medium text-canvas">
                        {fs.productName || fs.product_name}
                      </h3>
                    </div>
                    <div className="mt-4 flex items-baseline gap-2.5 tabular-nums">
                      <span className="text-base font-semibold text-bronze">{formatVnd(disc)}</span>
                      <span className="text-xs text-neutral-400 line-through">{formatVnd(orig)}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Featured Products */}
      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between border-b border-border pb-4">
          <div>
            <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">Tuyển chọn mới nhất</p>
            <h2 className="mt-1 font-serif text-3xl font-semibold text-ink">Thiết kế nổi bật</h2>
          </div>
          <Link to="/products" className="text-xs font-medium tracking-wider text-ink uppercase hover:text-bronze-text">
            Xem bộ sưu tập →
          </Link>
        </div>

        <div className="mt-8">
          {loading ? (
            <ProductGridSkeleton count={8} />
          ) : error ? (
            <ErrorState message={error} onRetry={loadData} />
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {products.map((product) => (
                <ProductCard
                  key={product.productId}
                  product={product}
                  isWishlisted={wishlistIds.has(String(product.productId))}
                  onToggleWishlist={handleWishlist}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Multi-Brand Partners */}
      {brands.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
          <div className="border-t border-border pt-12">
            <p className="text-center text-[11px] font-medium tracking-[0.22em] text-bronze-text uppercase">
              Các thương hiệu tại LUCID
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {brands.map((brand) => (
                <Link
                  key={brand.brandId}
                  to={`/products?brand=${encodeURIComponent(brand.slug)}`}
                  className="flex h-20 items-center justify-center border border-border bg-cream/40 px-4 text-center font-serif text-lg font-semibold tracking-[0.14em] text-ink transition-colors hover:border-ink hover:bg-canvas"
                >
                  {brand.name}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
