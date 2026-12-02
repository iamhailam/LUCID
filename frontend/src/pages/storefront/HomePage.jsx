import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Zap, Truck, ShieldCheck, RotateCcw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { Button, ErrorState, ProductCard, ProductGridSkeleton } from '../../components/ui/UIKit.jsx';
import { formatVnd } from '../../utils/format.js';
import { handleOptimizedImageError, optimizeImageUrl } from '../../utils/imageUrl.js';

const SPOTLIGHT_TILES = [
  {
    title: 'Túi Xách Tuyển Chọn',
    subtitle: 'Prada • Aurelia • LUCID',
    to: '/products?category=tui-xach',
    img: 'https://cdn.dummyjson.com/product-images/womens-bags/women-handbag-black/1.webp',
  },
  {
    title: 'Giày Thể Thao & Da',
    subtitle: 'Nike • Adidas • New Balance',
    to: '/products?category=giay-dep',
    img: 'https://cdn.dummyjson.com/product-images/mens-shoes/nike-air-jordan-1-red-and-black/1.webp',
  },
  {
    title: 'Áo Khoác & Blazer',
    subtitle: 'The North Face • Burberry • Hugo Boss',
    to: '/products?category=ao-khoac',
    img: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/88/The_North_Face_Mountain_Light_Triclimate_Down_Jacket.jpg/960px-The_North_Face_Mountain_Light_Triclimate_Down_Jacket.jpg',
  },
  {
    title: 'Phụ Kiện & Đồng Hồ',
    subtitle: 'Longines • Kính Mát • Khăn Lụa',
    to: '/products?category=phu-kien',
    img: 'https://cdn.dummyjson.com/product-images/mens-watches/longines-master-collection/1.webp',
  },
];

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
        api.get('/products', { query: { limit: 100, sort: 'newest' } }),
        api.get('/flash-sales'),
      ]);
      setCategories(catRes?.data || []);
      setBrands(brRes?.data || []);
      const allProds = prodRes?.data || [];
      // Balance featured 12 items round-robin across categories so homepage highlights shoes, outerwear, bags, apparel & accessories
      const buckets = new Map();
      for (const item of allProds) {
        const key = item.categorySlug || 'other';
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(item);
      }
      const priorityOrder = [
        'tui-xach',
        'giay-dep',
        'ao-khoac',
        'vay-dam',
        'ao-thun',
        'ao-so-mi',
        'phu-kien',
        'quan-dai',
        'quan-short',
      ];
      const featured = [];
      const keys = [
        ...priorityOrder.filter((k) => buckets.has(k)),
        ...Array.from(buckets.keys()).filter((k) => !priorityOrder.includes(k)),
      ];
      let round = 0;
      while (featured.length < 12 && round < 10) {
        let added = false;
        for (const k of keys) {
          const arr = buckets.get(k);
          if (arr[round]) {
            featured.push(arr[round]);
            added = true;
            if (featured.length >= 12) break;
          }
        }
        if (!added) break;
        round++;
      }
      setProducts(featured);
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
    'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=1600&q=85';
  const secondaryBannerImage =
    'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=1600&q=85';

  return (
    <div>
      {/* 1. Full-Bleed Editorial Hero (High-Fashion Dual CTA) */}
      <section className="relative h-[76vh] min-h-[540px] max-h-[760px] w-full overflow-hidden bg-ink text-canvas sm:h-[82vh] sm:min-h-[620px] sm:max-h-[820px]">
        <img
          src={optimizeImageUrl(heroImage, { width: 1440, quality: 78 })}
          onError={handleOptimizedImageError(heroImage)}
          alt="Bộ sưu tập thời trang tối giản LUCID Thu Đông"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-85"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/20"
        />

        <div className="relative mx-auto flex h-full max-w-7xl flex-col items-center justify-end px-4 pb-16 text-center sm:px-6 lg:px-8 lg:pb-20">
          <p className="text-[11px] font-medium tracking-[0.3em] text-bronze uppercase">
            Bộ sưu tập Thu Đông • Đa thương hiệu
          </p>
          <h1 className="mt-3 max-w-3xl font-serif text-4xl leading-[1.06] font-semibold tracking-tight text-canvas sm:text-6xl lg:text-7xl">
            Tối giản tinh tế,
            <br />
            chuẩn mực đương đại.
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-neutral-200 sm:text-base">
            Tuyển chọn hơn 100 thiết kế chính hãng từ Nike, Adidas, The North Face, Ralph Lauren, Burberry và LUCID Atelier.
          </p>

          {/* Dual Minimal Rectangular CTAs */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              to="/products?gender=WOMEN"
              className="inline-flex min-h-[46px] min-w-[168px] items-center justify-center bg-canvas px-7 text-xs font-semibold tracking-[0.16em] text-ink uppercase transition-colors hover:bg-cream"
            >
              Mua sắm Nữ
            </Link>
            <Link
              to="/products?gender=MEN"
              className="inline-flex min-h-[46px] min-w-[168px] items-center justify-center border border-canvas/85 bg-black/35 px-7 text-xs font-semibold tracking-[0.16em] text-canvas uppercase backdrop-blur-sm transition-colors hover:bg-canvas hover:text-ink"
            >
              Mua sắm Nam
            </Link>
          </div>
          <Link
            to="/products"
            className="mt-5 inline-flex items-center gap-1.5 border-b border-canvas/60 pb-0.5 text-[11px] font-medium tracking-[0.2em] text-cream uppercase transition-colors hover:border-bronze hover:text-bronze"
          >
            Khám phá toàn bộ bộ sưu tập
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {/* 2. Curated 4-Column Studio Category Tiles (Minimalist Showcase) */}
      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
        <div className="text-center">
          <p className="text-[11px] font-medium tracking-[0.24em] text-bronze-text uppercase">Curated Edit</p>
          <h2 className="mt-1.5 font-serif text-3xl font-semibold text-ink sm:text-4xl">
            Tuyển tập theo phong cách
          </h2>
        </div>

        <div className="mt-10 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          {SPOTLIGHT_TILES.map((tile) => (
            <Link key={tile.title} to={tile.to} className="group flex flex-col text-center">
              <div className="aspect-[3/4] w-full overflow-hidden border border-border bg-cream/60 p-4">
                <img
                  src={optimizeImageUrl(tile.img, { width: 520, quality: 78 })}
                  onError={handleOptimizedImageError(tile.img)}
                  alt={tile.title}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-contain object-center transition-transform duration-700 group-hover:scale-[1.04]"
                />
              </div>
              <h3 className="mt-4 font-serif text-xl font-medium text-ink transition-colors group-hover:text-bronze-text">
                {tile.title}
              </h3>
              <p className="mt-0.5 text-[11px] tracking-[0.14em] text-muted-strong uppercase">{tile.subtitle}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. All Categories Quick Navigation Strip */}
      {categories.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between border-b border-border pb-4">
            <div>
              <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">Danh mục</p>
              <h2 className="mt-1 font-serif text-2xl font-semibold text-ink sm:text-3xl">Mua sắm theo phân loại</h2>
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
                className="group flex items-center justify-between border border-border bg-canvas px-4 py-3.5 transition-colors hover:border-ink hover:bg-cream/60"
              >
                <span className="text-sm font-medium text-ink">{cat.name}</span>
                <ArrowRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-1 group-hover:text-ink" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 4. Secondary Full-Bleed Campaign Banner (Sportwear & Outerwear) */}
      <section className="relative mt-16 overflow-hidden bg-ink text-canvas">
        <img
          src={optimizeImageUrl(secondaryBannerImage, { width: 1440, quality: 75 })}
          onError={handleOptimizedImageError(secondaryBannerImage)}
          alt="Outerwear và Sneaker Đa Thương Hiệu tại LUCID"
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-50"
        />
        <div className="relative mx-auto flex max-w-7xl flex-col items-center px-4 py-20 text-center sm:px-6 lg:px-8 lg:py-24">
          <p className="text-[11px] font-medium tracking-[0.28em] text-bronze uppercase">
            Streetwear &amp; Outerwear Edit
          </p>
          <h2 className="mt-3 max-w-2xl font-serif text-3xl font-semibold text-canvas sm:text-5xl">
            Nike • Adidas • The North Face
          </h2>
          <p className="mt-3 max-w-xl text-sm text-neutral-200">
            Khoảng giá minh bạch, kiểm soát tồn thực từng phiên bản màu và kích cỡ. Nhập mã{' '}
            <span className="font-semibold tracking-wider text-bronze">LUCID10</span> để được giảm 10% khi thanh toán.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link to="/products?category=ao-khoac">
              <Button variant="bronze" size="lg">
                Áo khoác &amp; Parka
              </Button>
            </Link>
            <Link to="/products?category=giay-dep">
              <Button
                variant="secondary"
                size="lg"
                className="border-canvas/70 bg-black/30 text-canvas hover:bg-canvas hover:text-ink"
              >
                Bộ sưu tập Giày
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* 5. Active Flash Sale Strip */}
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
                    to={`/products/${fs.slug || fs.productSlug || fs.product_slug}`}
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

      {/* 6. Featured Products (12 curated items) */}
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
            <ProductGridSkeleton count={12} />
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

      {/* 7. Multi-Brand Partners */}
      {brands.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
          <div className="border-t border-border pt-12">
            <div className="text-center">
              <p className="text-[11px] font-medium tracking-[0.22em] text-bronze-text uppercase">
                Thương hiệu tại LUCID
              </p>
              <h2 className="mt-1 font-serif text-2xl font-semibold text-ink sm:text-3xl">
                {brands.length} Thương hiệu Thời trang &amp; Thể thao
              </h2>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {brands.map((brand) => (
                <Link
                  key={brand.brandId}
                  to={`/products?brand=${encodeURIComponent(brand.slug)}`}
                  className="flex h-16 items-center justify-center border border-border bg-cream/40 px-3 text-center font-serif text-sm font-semibold tracking-[0.1em] text-ink transition-colors hover:border-ink hover:bg-canvas"
                >
                  {brand.name}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 8. Service Philosophy Strip */}
      <section className="mt-16 border-y border-border bg-cream/40">
        <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-border px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3.5 py-6 sm:px-4">
            <Truck className="h-5 w-5 shrink-0 text-bronze-text" />
            <div>
              <p className="text-xs font-semibold tracking-wider text-ink uppercase">Giao hàng tiêu chuẩn 30.000 ₫</p>
              <p className="text-xs text-muted-strong">Miễn phí vận chuyển cho đơn từ 1.500.000 ₫</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5 py-6 sm:px-6">
            <ShieldCheck className="h-5 w-5 shrink-0 text-bronze-text" />
            <div>
              <p className="text-xs font-semibold tracking-wider text-ink uppercase">Thanh toán COD minh bạch</p>
              <p className="text-xs text-muted-strong">Kiểm tra đơn và thanh toán tiền mặt khi nhận hàng</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5 py-6 sm:px-6">
            <RotateCcw className="h-5 w-5 shrink-0 text-bronze-text" />
            <div>
              <p className="text-xs font-semibold tracking-wider text-ink uppercase">Đổi trả linh hoạt 07 ngày</p>
              <p className="text-xs text-muted-strong">Hỗ trợ đổi kích cỡ hoặc hoàn tiền nhanh chóng</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
