import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Zap, Truck, ShieldCheck, RotateCcw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { ButtonLink, ErrorState, ProductCard, ProductGridSkeleton } from '../../components/ui/UIKit.jsx';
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

const BRAND_SLIDES = [
  {
    id: 'nike',
    label: 'Nike',
    eyebrow: 'Athletic Heritage • Performance Edit',
    title: 'Nike',
    description:
      'Biểu tượng thời trang thể thao toàn cầu với các thiết kế Air Jordan 1, Air Max 90, Dunk và áo khoác năng động.',
    primaryCta: { label: 'Khám phá Nike', to: '/products?brand=nike' },
    secondaryCta: { label: 'Bộ sưu tập Giày', to: '/products?category=giay-dep' },
    img: 'https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=1600&q=85',
  },
  {
    id: 'adidas',
    label: 'Adidas',
    eyebrow: 'Originals Archive • Streetwear Icon',
    title: 'Adidas',
    description:
      'Tinh thần di sản Ba Sọc với Samba, Stan Smith, Gazelle và dòng athleisure tối giản cho nhịp sống đô thị.',
    primaryCta: { label: 'Khám phá Adidas', to: '/products?brand=adidas' },
    secondaryCta: { label: 'Tất cả thương hiệu', to: '/brands' },
    img: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=1600&q=85',
  },
  {
    id: 'the-north-face',
    label: 'The North Face',
    eyebrow: 'Technical Outerwear • All-Weather',
    title: 'The North Face',
    description:
      'Áo khoác giữ ấm Gore-Tex, parka ba lớp và phụ kiện dã ngoại hiệu năng cao bền bỉ qua mọi điều kiện thời tiết.',
    primaryCta: { label: 'Khám phá The North Face', to: '/products?brand=the-north-face' },
    secondaryCta: { label: 'Áo khoác & Parka', to: '/products?category=ao-khoac' },
    img: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=1600&q=85',
  },
  {
    id: 'prada',
    label: 'Prada',
    eyebrow: 'Italian Minimalism • Milan Atelier',
    title: 'Prada',
    description:
      'Ngôn ngữ thiết kế Ý đương đại với túi da Saffiano, kính mát tinh xảo và trang phục may đo sang trọng tối giản.',
    primaryCta: { label: 'Khám phá Prada', to: '/products?brand=prada' },
    secondaryCta: { label: 'Túi xách Tuyển chọn', to: '/products?category=tui-xach' },
    img: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=1600&q=85',
  },
  {
    id: 'burberry',
    label: 'Burberry',
    eyebrow: 'British Heritage • Tailored Luxury',
    title: 'Burberry',
    description:
      'Di sản thời trang Anh Quốc nổi bật với áo khoác trench coat cấu trúc sắc nét, len dệt cổ điển và sắc thái tinh tế.',
    primaryCta: { label: 'Khám phá Burberry', to: '/products?brand=burberry' },
    secondaryCta: { label: 'Thời trang Nữ', to: '/products?gender=WOMEN' },
    img: 'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=1600&q=85',
  },
  {
    id: 'ralph-lauren-lacoste',
    label: 'Ralph Lauren • Lacoste',
    eyebrow: 'Timeless Preppy • Smart Casual',
    title: 'Ralph Lauren & Lacoste',
    description:
      'Phong thái thanh lịch vượt thời gian từ áo polo piqué thoáng khí, sơ mi poplin đến trang phục dạo phố chuẩn mực.',
    primaryCta: { label: 'Khám phá Ralph Lauren', to: '/products?brand=ralph-lauren' },
    secondaryCta: { label: 'Khám phá Lacoste', to: '/products?brand=lacoste' },
    img: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?auto=format&fit=crop&w=1600&q=85',
  },
  {
    id: 'new-balance-hugo-boss',
    label: 'New Balance • Hugo Boss',
    eyebrow: 'Crafted Modern • Work & Weekend',
    title: 'New Balance & Hugo Boss',
    description:
      'Giao điểm giữa thủ công sneaker cổ điển 550/2002R và âu phục cấu trúc chuẩn Đức cho ngày làm việc lẫn cuối tuần.',
    primaryCta: { label: 'Khám phá New Balance', to: '/products?brand=new-balance' },
    secondaryCta: { label: 'Khám phá Hugo Boss', to: '/products?brand=hugo-boss' },
    img: 'https://images.unsplash.com/photo-1614252235316-8c857d38b5f4?auto=format&fit=crop&w=1600&q=85',
  },
];

function BrandBannerSlider() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const total = BRAND_SLIDES.length;
  const goPrev = () => setActiveIndex((idx) => (idx - 1 + total) % total);
  const goNext = () => setActiveIndex((idx) => (idx + 1) % total);

  useEffect(() => {
    if (paused) return undefined;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((idx) => (idx + 1) % total);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [paused, total]);

  const current = BRAND_SLIDES[activeIndex];

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Banner thương hiệu thời trang tại LUCID"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="relative mt-16 overflow-hidden bg-ink text-canvas"
    >
      {/* Background images with smooth cross-fade */}
      <div className="absolute inset-0">
        {BRAND_SLIDES.map((slide, idx) => (
          <img
            key={slide.id}
            src={optimizeImageUrl(slide.img, { width: 1440, quality: 75 })}
            onError={handleOptimizedImageError(slide.img)}
            alt={`Banner thương hiệu ${slide.title} tại LUCID`}
            loading={idx === 0 ? 'eager' : 'lazy'}
            decoding="async"
            aria-hidden={idx !== activeIndex}
            className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${
              idx === activeIndex ? 'opacity-50' : 'opacity-0'
            }`}
          />
        ))}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/75"
        />
      </div>

      {/* Prev / Next Controls */}
      <button
        type="button"
        onClick={goPrev}
        aria-label="Banner thương hiệu trước"
        className="absolute top-1/2 left-3 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center border border-canvas/35 bg-black/40 text-canvas backdrop-blur-sm transition-colors hover:border-bronze hover:bg-black/70 hover:text-bronze sm:left-6"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={goNext}
        aria-label="Banner thương hiệu tiếp theo"
        className="absolute top-1/2 right-3 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center border border-canvas/35 bg-black/40 text-canvas backdrop-blur-sm transition-colors hover:border-bronze hover:bg-black/70 hover:text-bronze sm:right-6"
      >
        <ChevronRight className="h-5 w-5" />
      </button>

      {/* Slide Content */}
      <div className="relative z-10 mx-auto flex min-h-[430px] max-w-7xl flex-col items-center justify-center px-14 py-16 text-center sm:min-h-[470px] sm:px-20 lg:py-20">
        <p className="text-[11px] font-medium tracking-[0.28em] text-bronze uppercase">
          {current.eyebrow}
        </p>
        <h2 className="mt-3 max-w-2xl font-serif text-4xl font-semibold text-canvas sm:text-5xl lg:text-6xl">
          {current.title}
        </h2>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-neutral-200 sm:text-base">
          {current.description}
        </p>

        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <ButtonLink to={current.primaryCta.to} variant="bronze" size="lg">
            {current.primaryCta.label}
          </ButtonLink>
          <ButtonLink
            to={current.secondaryCta.to}
            variant="secondary"
            size="lg"
            className="border-canvas/70 bg-black/30 text-canvas hover:bg-canvas hover:text-ink"
          >
            {current.secondaryCta.label}
          </ButtonLink>
        </div>

        {/* Brand Pills & Counter */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-2">
          {BRAND_SLIDES.map((slide, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                aria-label={`Xem banner ${slide.label}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => setActiveIndex(idx)}
                className={`border px-3 py-1.5 text-[11px] font-medium tracking-[0.12em] uppercase transition-colors ${
                  active
                    ? 'border-bronze bg-bronze text-ink'
                    : 'border-canvas/30 bg-black/30 text-neutral-200 hover:border-canvas/70 hover:text-canvas'
                }`}
              >
                {slide.label}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] tracking-[0.2em] text-neutral-300 tabular-nums">
          {String(activeIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </p>
      </div>
    </section>
  );
}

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
        'vay-va-dam',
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

      {/* 4. Multi-Brand Editorial Banner Slider */}
      <BrandBannerSlider />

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
              <ButtonLink to="/flash-sale" variant="bronze" size="sm">
                Xem tất cả suất ưu đãi
              </ButtonLink>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {flashSales.slice(0, 4).map((fs) => {
                const orig = Number(fs.sellingPrice || fs.selling_price || 0);
                const dType = fs.discountType || fs.discount_type;
                const dVal = Number(fs.discountValue || fs.discount_value || 0);
                const maxCap = fs.maxDiscount ?? fs.max_discount;
                let discountAmt = dType === 'PERCENT' ? Math.round((orig * dVal) / 100) : Math.round(dVal);
                if (maxCap != null) discountAmt = Math.min(discountAmt, Math.round(Number(maxCap)));
                const disc = Math.max(0, orig - Math.max(0, discountAmt));
                return (
                  <Link
                    key={`${fs.promotionId}-${fs.productId || fs.variantId}`}
                    to={`/products/${fs.slug || fs.productSlug || fs.product_slug}`}
                    className="group flex flex-col justify-between border border-white/15 bg-white/5 p-4 transition-colors hover:border-bronze"
                  >
                    <div>
                      <p className="text-[10px] tracking-widest text-bronze uppercase">
                        {fs.brandName || fs.sku}
                        {Number(fs.variantCount) > 1 ? ` • ${fs.variantCount} phiên bản` : ''}
                      </p>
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
