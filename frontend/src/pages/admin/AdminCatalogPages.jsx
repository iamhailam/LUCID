import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Upload, Trash2, Layers, Eye, EyeOff, Edit3 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingSkeleton,
  Modal,
  Pagination,
  Select,
  StatusBadge,
  Textarea,
} from '../../components/ui/UIKit.jsx';
import { formatDateTime, formatVnd, GENDER_LABELS } from '../../utils/format.js';

function slugify(str) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ==================== AD-02: ADMIN PRODUCTS ====================
export function AdminProductsPage() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    slug: '',
    categoryId: '',
    brandId: '',
    gender: 'UNISEX',
    status: 'ACTIVE',
    description: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, cRes, bRes] = await Promise.all([
        api.get('/admin/products', { query: { search, status, page, limit: 15 } }),
        api.get('/admin/categories'),
        api.get('/admin/brands'),
      ]);
      setProducts(pRes?.data || []);
      setPagination(pRes?.pagination || null);
      setCategories(cRes?.data || []);
      setBrands(bRes?.data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, status, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      slug: '',
      categoryId: categories[0]?.categoryId || '',
      brandId: brands[0]?.brandId || '',
      gender: 'UNISEX',
      status: 'ACTIVE',
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setForm({
      name: p.name,
      slug: p.slug,
      categoryId: String(p.categoryId),
      brandId: String(p.brandId),
      gender: p.gender,
      status: p.status,
      description: p.description || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/admin/products/${editing.productId}`, form);
        toast.success('Đã cập nhật sản phẩm.');
      } else {
        await api.post('/admin/products', form);
        toast.success('Đã tạo sản phẩm mới.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">Danh mục sản phẩm</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Quản lý Sản phẩm</h1>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Thêm sản phẩm
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="w-64">
          <Input
            aria-label="Tìm sản phẩm"
            placeholder="Tìm tên sản phẩm..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="w-44">
          <Select
            aria-label="Lọc trạng thái"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="ACTIVE">Đang bán</option>
            <option value="INACTIVE">Ngừng bán</option>
          </Select>
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Sản phẩm</th>
                <th className="px-4 py-3">Danh mục</th>
                <th className="px-4 py-3">Thương hiệu</th>
                <th className="px-4 py-3">Giới tính</th>
                <th className="px-4 py-3 text-right">Số SKU</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {products.map((p) => (
                <tr key={p.productId}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{p.name}</p>
                    <p className="font-mono text-[11px] text-muted-strong">{p.slug}</p>
                  </td>
                  <td className="px-4 py-3">{p.categoryName}</td>
                  <td className="px-4 py-3">{p.brandName}</td>
                  <td className="px-4 py-3">{GENDER_LABELS[p.gender] || p.gender}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.variantCount ?? '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={p.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <Link to={`/admin/variants?productId=${p.productId}`}>
                        <Button variant="subtle" size="xs">
                          <Layers className="h-3.5 w-3.5" />
                          SKU &amp; Ảnh
                        </Button>
                      </Link>
                      <Button variant="secondary" size="xs" onClick={() => openEdit(p)}>
                        <Edit3 className="h-3.5 w-3.5" />
                        Sửa
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination pagination={pagination} onPageChange={setPage} />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm mới'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Tên sản phẩm"
            required
            value={form.name}
            onChange={(e) =>
              setForm({
                ...form,
                name: e.target.value,
                slug: editing ? form.slug : slugify(e.target.value),
              })
            }
          />
          <Input
            label="Slug URL"
            required
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Danh mục"
              required
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            >
              {categories.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select
              label="Thương hiệu"
              required
              value={form.brandId}
              onChange={(e) => setForm({ ...form, brandId: e.target.value })}
            >
              {brands.map((b) => (
                <option key={b.brandId} value={b.brandId}>
                  {b.name}
                </option>
              ))}
            </Select>
            <Select label="Giới tính" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="WOMEN">Nữ</option>
              <option value="MEN">Nam</option>
              <option value="UNISEX">Unisex</option>
            </Select>
            <Select label="Trạng thái" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="ACTIVE">Đang bán</option>
              <option value="INACTIVE">Ngừng bán</option>
            </Select>
          </div>
          <Textarea
            label="Mô tả chi tiết"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" loading={saving}>
              Lưu sản phẩm
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ==================== AD-05: VARIANTS (SKU) & IMAGE UPLOAD ====================
export function AdminVariantsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [colors, setColors] = useState([]);
  const [sizes, setSizes] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState(searchParams.get('productId') || '');
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);

  const [newVar, setNewVar] = useState({ colorId: '', sizeId: '', sku: '', sellingPrice: '590000.00', lowStockThreshold: 5 });
  const [creatingVar, setCreatingVar] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [prodSearch, setProdSearch] = useState('');

  const searchAdminProducts = async (keyword) => {
    setProdSearch(keyword);
    try {
      const pRes = await api.get('/admin/products', { query: { search: keyword, limit: 100 } });
      setProducts(pRes?.data || []);
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    Promise.all([
      api.get('/admin/products', { query: { limit: 100 } }),
      api.get('/admin/colors'),
      api.get('/admin/sizes'),
    ])
      .then(([pRes, cRes, sRes]) => {
        const list = pRes?.data || [];
        setProducts(list);
        setColors(cRes?.data || []);
        setSizes(sRes?.data || []);
        if (!selectedProductId && list[0]) {
          setSelectedProductId(String(list[0].productId));
        }
        setNewVar((prev) => ({
          ...prev,
          colorId: prev.colorId || String(cRes?.data?.[0]?.colorId || ''),
          sizeId: prev.sizeId || String(sRes?.data?.[0]?.sizeId || ''),
        }));
      })
      .catch((err) => toast.error(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadDetail = useCallback(async () => {
    if (!selectedProductId) return;
    setLoading(true);
    try {
      const res = await api.get(`/admin/products/${selectedProductId}`);
      setDetail(res);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedProductId, toast]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleAddVariant = async (e) => {
    e.preventDefault();
    setCreatingVar(true);
    try {
      await api.post(`/admin/products/${selectedProductId}/variants`, {
        colorId: newVar.colorId,
        sizeId: newVar.sizeId,
        sku: newVar.sku.trim(),
        sellingPrice: newVar.sellingPrice,
        lowStockThreshold: Number(newVar.lowStockThreshold || 5),
      });
      toast.success('Đã thêm biến thể SKU mới.');
      setNewVar((prev) => ({ ...prev, sku: '' }));
      await loadDetail();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreatingVar(false);
    }
  };

  const handleToggleVariant = async (v) => {
    try {
      await api.patch(`/admin/variants/${v.variantId}`, {
        status: v.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      toast.success('Đã cập nhật trạng thái SKU.');
      await loadDetail();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleUploadImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selectedProductId) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('isPrimary', String((detail?.images?.length || 0) === 0));
      await api.post(`/admin/products/${selectedProductId}/images`, formData);
      toast.success('Đã tải ảnh sản phẩm lên thành công.');
      await loadDetail();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteImage = async (imageId) => {
    try {
      await api.delete(`/admin/images/${imageId}`);
      toast.success('Đã xóa ảnh sản phẩm.');
      await loadDetail();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">Biến thể &amp; Hình ảnh</p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Quản lý Biến thể SKU &amp; Hình ảnh</h1>
      </div>

      <div className="grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="Tìm nhanh sản phẩm (trong toàn bộ 121 SP)"
          placeholder="Nhập tên sản phẩm, Nike, Adidas..."
          value={prodSearch}
          onChange={(e) => searchAdminProducts(e.target.value)}
        />
        <Select
          label="Chọn sản phẩm"
          value={selectedProductId}
          onChange={(e) => {
            setSelectedProductId(e.target.value);
            setSearchParams({ productId: e.target.value });
          }}
        >
          {detail && !products.some((p) => String(p.productId) === String(selectedProductId)) && (
            <option value={selectedProductId}>
              {detail.name} ({detail.brandName || ''})
            </option>
          )}
          {products.map((p) => (
            <option key={p.productId} value={p.productId}>
              {p.name} ({p.brandName})
            </option>
          ))}
        </Select>
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : detail ? (
        <div className="space-y-8">
          {/* Add Variant Form */}
          <form onSubmit={handleAddVariant} className="grid grid-cols-1 gap-3 border border-border bg-canvas p-5 sm:grid-cols-6">
            <Select label="Màu sắc" value={newVar.colorId} onChange={(e) => setNewVar({ ...newVar, colorId: e.target.value })}>
              {colors.map((c) => (
                <option key={c.colorId} value={c.colorId}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select label="Kích cỡ" value={newVar.sizeId} onChange={(e) => setNewVar({ ...newVar, sizeId: e.target.value })}>
              {sizes.map((s) => (
                <option key={s.sizeId} value={s.sizeId}>
                  {s.sizeCode}
                </option>
              ))}
            </Select>
            <Input
              label="Mã SKU"
              required
              placeholder="LCD-NEW-M"
              value={newVar.sku}
              onChange={(e) => setNewVar({ ...newVar, sku: e.target.value })}
            />
            <Input
              label="Giá bán (VND)"
              required
              value={newVar.sellingPrice}
              onChange={(e) => setNewVar({ ...newVar, sellingPrice: e.target.value })}
            />
            <Input
              label="Ngưỡng cảnh báo"
              type="number"
              min="0"
              value={newVar.lowStockThreshold}
              onChange={(e) => setNewVar({ ...newVar, lowStockThreshold: e.target.value })}
            />
            <div className="flex items-end">
              <Button type="submit" className="w-full" loading={creatingVar}>
                Thêm SKU
              </Button>
            </div>
          </form>

          {/* Variants Table */}
          <div className="overflow-x-auto border border-border bg-canvas">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="border-b border-border bg-cream/60 uppercase">
                <tr>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Màu / Size</th>
                  <th className="px-4 py-3 text-right">Giá bán</th>
                  <th className="px-4 py-3 text-right">Giá vốn BQ</th>
                  <th className="px-4 py-3 text-right">Tồn khả dụng</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {(detail.variants || []).map((v) => (
                  <tr key={v.variantId}>
                    <td className="px-4 py-3 font-mono font-medium">{v.sku}</td>
                    <td className="px-4 py-3">
                      {v.colorName} / {v.sizeCode}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">{formatVnd(v.sellingPrice)}</td>
                    <td className="px-4 py-3 text-right text-muted-strong">{formatVnd(v.averageCost || 0)}</td>
                    <td className="px-4 py-3 text-right font-semibold">{v.quantityAvailable}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={v.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="subtle" size="xs" onClick={() => handleToggleVariant(v)}>
                        {v.status === 'ACTIVE' ? 'Ngừng bán' : 'Kích hoạt'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Product Images */}
          <section className="border border-border bg-canvas p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-2xl font-semibold text-ink">Hình ảnh sản phẩm</h2>
              <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 border border-ink bg-ink px-4 text-xs font-medium tracking-wider text-canvas uppercase hover:bg-neutral-800">
                <Upload className="h-3.5 w-3.5" />
                {uploading ? 'Đang tải...' : 'Tải ảnh lên'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadImage}
                  disabled={uploading}
                  className="sr-only"
                />
              </label>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
              {(detail.images || []).map((img) => (
                <div key={img.imageId} className="group relative aspect-[3/4] overflow-hidden border border-border bg-cream">
                  <img src={img.imageUrl} alt={img.altText || detail.name} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => handleDeleteImage(img.imageId)}
                    aria-label="Xóa ảnh"
                    className="absolute top-2 right-2 flex h-8 w-8 items-center justify-center bg-canvas/90 text-red-700 hover:bg-red-700 hover:text-canvas"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

// ==================== AD-03: CATEGORIES ====================
export function AdminCategoriesPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/categories');
      setItems(res?.data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/admin/categories', { name: name.trim(), slug: slug.trim() || slugify(name) });
      setName('');
      setSlug('');
      toast.success('Đã tạo danh mục mới.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (c) => {
    try {
      await api.patch(`/admin/categories/${c.categoryId}`, {
        status: c.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      toast.success('Đã cập nhật trạng thái danh mục.');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Quản lý Danh mục</h1>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 border border-border bg-canvas p-5 sm:grid-cols-3">
        <Input
          label="Tên danh mục"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSlug(slugify(e.target.value));
          }}
        />
        <Input label="Slug" required value={slug} onChange={(e) => setSlug(e.target.value)} />
        <div className="flex items-end">
          <Button type="submit" loading={saving}>
            Thêm danh mục
          </Button>
        </div>
      </form>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Tên danh mục</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((c) => (
                <tr key={c.categoryId}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="px-4 py-3 font-mono text-muted-strong">{c.slug}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={c.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="subtle" size="xs" onClick={() => toggleStatus(c)}>
                      {c.status === 'ACTIVE' ? 'Tạm ẩn' : 'Kích hoạt'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ==================== AD-04: BRANDS ====================
export function AdminBrandsPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/brands');
      setItems(res?.data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/admin/brands', {
        name: name.trim(),
        slug: slug.trim() || slugify(name),
        description: description.trim() || null,
      });
      setName('');
      setSlug('');
      setDescription('');
      toast.success('Đã tạo thương hiệu mới.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (b) => {
    try {
      await api.patch(`/admin/brands/${b.brandId}`, {
        status: b.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      toast.success('Đã cập nhật trạng thái thương hiệu.');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Quản lý Thương hiệu</h1>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 border border-border bg-canvas p-5 sm:grid-cols-4">
        <Input
          label="Tên thương hiệu"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSlug(slugify(e.target.value));
          }}
        />
        <Input label="Slug" required value={slug} onChange={(e) => setSlug(e.target.value)} />
        <Input label="Mô tả ngắn" value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="flex items-end">
          <Button type="submit" loading={saving}>
            Thêm thương hiệu
          </Button>
        </div>
      </form>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Thương hiệu</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Mô tả</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((b) => (
                <tr key={b.brandId}>
                  <td className="px-4 py-3 font-medium">{b.name}</td>
                  <td className="px-4 py-3 font-mono text-muted-strong">{b.slug}</td>
                  <td className="px-4 py-3 text-muted-strong">{b.description || '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={b.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="subtle" size="xs" onClick={() => toggleStatus(b)}>
                      {b.status === 'ACTIVE' ? 'Ngừng hoạt động' : 'Kích hoạt'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ==================== REVIEW MODERATION (ADMIN) ====================
export function AdminReviewsPage() {
  const toast = useToast();
  const [reviews, setReviews] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/admin/reviews', { query: { status, page, limit: 15 } });
      setReviews(res?.data || []);
      setPagination(res?.pagination || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleVisibility = async (rv) => {
    const nextStatus = rv.status === 'VISIBLE' ? 'HIDDEN' : 'VISIBLE';
    try {
      await api.patch(`/admin/reviews/${rv.review_id}/status`, {
        status: nextStatus,
        hiddenReason: nextStatus === 'HIDDEN' ? 'Ẩn do vi phạm chuẩn mực nội dung' : null,
      });
      toast.success(nextStatus === 'HIDDEN' ? 'Đã ẩn đánh giá.' : 'Đã hiển thị lại đánh giá.');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Kiểm duyệt Đánh giá Khách hàng</h1>
        <div className="w-44">
          <Select aria-label="Lọc trạng thái đánh giá" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tất cả</option>
            <option value="VISIBLE">Đang hiển thị</option>
            <option value="HIDDEN">Đã ẩn</option>
          </Select>
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : reviews.length === 0 ? (
        <EmptyState title="Chưa có đánh giá nào cần kiểm duyệt" />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Sản phẩm</th>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="px-4 py-3">Sao</th>
                <th className="px-4 py-3">Nội dung</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Kiểm duyệt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {reviews.map((rv) => (
                <tr key={rv.review_id}>
                  <td className="px-4 py-3 font-medium">{rv.product_name}</td>
                  <td className="px-4 py-3">
                    {rv.author_name}
                    <p className="text-[11px] text-muted-strong">{formatDateTime(rv.created_at)}</p>
                  </td>
                  <td className="px-4 py-3 font-semibold text-bronze-text">{rv.rating} ★</td>
                  <td className="px-4 py-3 max-w-xs text-muted-strong">{rv.content || '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={rv.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="subtle" size="xs" onClick={() => toggleVisibility(rv)}>
                      {rv.status === 'VISIBLE' ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {rv.status === 'VISIBLE' ? 'Ẩn' : 'Hiện lại'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination pagination={pagination} onPageChange={setPage} />
    </div>
  );
}
