import { ReferenceManager } from '../../components/admin/ReferenceManager.jsx';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Upload, Trash2, Layers, Eye, EyeOff, Edit3 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import {
  Button,
  ButtonLink,
  ConfirmDialog,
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
  const [loadError, setLoadError] = useState(null);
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

  useEffect(() => {
    Promise.all([api.get('/admin/categories'), api.get('/admin/brands')])
      .then(([cRes, bRes]) => {
        setCategories(cRes?.data || []);
        setBrands(bRes?.data || []);
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const pRes = await api.get('/admin/products', { query: { search, status, page, limit: 15 } });
      setProducts(pRes?.data || []);
      setPagination(pRes?.pagination || null);
    } catch (err) {
      setLoadError(err.message || 'Không thể tải danh sách sản phẩm.');
    } finally {
      setLoading(false);
    }
  }, [search, status, page]);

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
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : products.length === 0 ? (
        <EmptyState title="Không tìm thấy sản phẩm phù hợp" />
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
                      <ButtonLink to={`/admin/variants?productId=${p.productId}`} variant="subtle" size="xs">
                        <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                        SKU &amp; Ảnh
                      </ButtonLink>
                      <Button variant="secondary" size="xs" onClick={() => openEdit(p)}>
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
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
  const [gallerySaving, setGallerySaving] = useState(false);
  const [priceDraft, setPriceDraft] = useState(null);
  const [savingPrice, setSavingPrice] = useState(false);
  const [colorModalOpen, setColorModalOpen] = useState(false);
  const [colorForm, setColorForm] = useState({ name: '', hexCode: '#111111' });
  const [savingColor, setSavingColor] = useState(false);
  const [sizeModalOpen, setSizeModalOpen] = useState(false);
  const [sizeForm, setSizeForm] = useState({ sizeCode: '', sizeType: 'CLOTHING', sortOrder: '0' });
  const [savingSize, setSavingSize] = useState(false);
  const [prodSearch, setProdSearch] = useState('');
  const [deleteImageId, setDeleteImageId] = useState(null);
  const [deletingImage, setDeletingImage] = useState(false);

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
        } else if (!selectedProductId && list.length === 0) {
          setLoading(false);
        }
        setNewVar((prev) => ({
          ...prev,
          colorId: prev.colorId || String(cRes?.data?.[0]?.colorId || ''),
          sizeId: prev.sizeId || String(sRes?.data?.[0]?.sizeId || ''),
        }));
      })
      .catch((err) => {
        toast.error(err.message);
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadDetail = useCallback(async () => {
    if (!selectedProductId) {
      setLoading(false);
      return;
    }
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

  const savePrice = async (e) => {
    e.preventDefault(); if (savingPrice) return;
    setSavingPrice(true);
    try {
      await api.patch(`/admin/variants/${priceDraft.variantId}`, { sellingPrice: priceDraft.sellingPrice });
      toast.success('Đã cập nhật giá bán SKU. Giá đơn cũ được giữ nguyên.');
      setPriceDraft(null); await loadDetail();
    } catch (err) { toast.error(err.message); }
    finally { setSavingPrice(false); }
  };

  const saveGallery = async (images, primaryImageId) => {
    if (gallerySaving) return;
    setGallerySaving(true);
    try {
      await api.patch(`/admin/products/${selectedProductId}/images`, {imageIds:images.map(i=>i.imageId),primaryImageId});
      toast.success('Đã lưu thứ tự và ảnh chính.');await loadDetail();
    } catch(err){toast.error(err.message);} finally{setGallerySaving(false);}
  };
  const moveImage = (index, delta) => {
    const images=[...detail.images];[images[index],images[index+delta]]=[images[index+delta],images[index]];
    return saveGallery(images,images.find(i=>i.isPrimary)?.imageId || images[0].imageId);
  };
  const handleUploadImage = async (e) => {
    const files=Array.from(e.target.files || []);if(!files.length || !selectedProductId || uploading)return;
    setUploading(true);
    try {
      for(let index=0;index<files.length;index++){
        const formData=new FormData();formData.append('file',files[index]);
        formData.append('isPrimary',String((detail?.images?.length || 0)===0 && index===0));
        formData.append('sortOrder',String((detail?.images?.length || 0)+index));
        await api.post(`/admin/products/${selectedProductId}/images`,formData);
      }
      toast.success('Đã tải hình ảnh lên.');
    }catch(err){toast.error(err.message);}finally{await loadDetail();setUploading(false);e.target.value='';}
  };

  const handleCreateColor = async (e) => {
    e.preventDefault();
    if (savingColor) return;
    setSavingColor(true);
    try {
      const created = await api.post('/admin/colors', {
        name: colorForm.name.trim(),
        hexCode: colorForm.hexCode.trim() || null,
      });
      const cRes = await api.get('/admin/colors');
      setColors(cRes?.data || []);
      setNewVar((prev) => ({ ...prev, colorId: String(created.colorId) }));
      setColorForm({ name: '', hexCode: '#111111' });
      setColorModalOpen(false);
      toast.success('Đã thêm màu sắc mới.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingColor(false);
    }
  };

  const handleCreateSize = async (e) => {
    e.preventDefault();
    if (savingSize) return;
    setSavingSize(true);
    try {
      const created = await api.post('/admin/sizes', {
        sizeCode: sizeForm.sizeCode.trim(),
        sizeType: sizeForm.sizeType,
        sortOrder: Number(sizeForm.sortOrder || 0),
      });
      const sRes = await api.get('/admin/sizes');
      setSizes(sRes?.data || []);
      setNewVar((prev) => ({ ...prev, sizeId: String(created.sizeId) }));
      setSizeForm({ sizeCode: '', sizeType: 'CLOTHING', sortOrder: '0' });
      setSizeModalOpen(false);
      toast.success('Đã thêm kích cỡ mới.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingSize(false);
    }
  };

  const confirmDeleteImage = async () => {
    if (!deleteImageId) return;
    setDeletingImage(true);
    try {
      await api.delete(`/admin/images/${deleteImageId}`);
      toast.success('Đã xóa ảnh sản phẩm.');
      setDeleteImageId(null);
      await loadDetail();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeletingImage(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">Biến thể &amp; Hình ảnh</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Quản lý Biến thể SKU &amp; Hình ảnh</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setColorModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Thêm màu sắc
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setSizeModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Thêm kích cỡ
          </Button>
        </div>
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
                    <td className="px-4 py-3 text-right font-medium">{formatVnd(v.sellingPrice)} <Button size="xs" variant="subtle" onClick={() => setPriceDraft({variantId:v.variantId,sellingPrice:v.sellingPrice})}>Sửa giá</Button></td>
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
                  multiple
                  aria-label="Tải ảnh sản phẩm"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadImage}
                  disabled={uploading}
                  className="sr-only"
                />
              </label>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
              {(detail.images || []).map((img,index) => (
                <div key={img.imageId} className="border border-border bg-cream">
                  <img src={img.imageUrl} alt={img.altText || detail.name} className="aspect-[3/4] w-full object-cover" />
                  <div className="flex flex-wrap gap-1 p-2">
                    <Button size="xs" variant="subtle" disabled={gallerySaving || img.isPrimary} onClick={()=>saveGallery(detail.images,img.imageId)}>{img.isPrimary?'Ảnh chính':'Đặt ảnh chính'}</Button>
                    <Button size="xs" variant="ghost" aria-label={`Chuyển ảnh ${index+1} lên`} disabled={gallerySaving || index===0} onClick={()=>moveImage(index,-1)}>↑</Button>
                    <Button size="xs" variant="ghost" aria-label={`Chuyển ảnh ${index+1} xuống`} disabled={gallerySaving || index===detail.images.length-1} onClick={()=>moveImage(index,1)}>↓</Button>
                    <Button size="xs" variant="ghost" aria-label={`Xóa ảnh ${index+1}`} disabled={gallerySaving} onClick={()=>setDeleteImageId(img.imageId)}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : null}
      <Modal open={Boolean(priceDraft)} onClose={() => !savingPrice && setPriceDraft(null)} title="Chỉnh sửa giá SKU">
        {priceDraft && <form onSubmit={savePrice} className="space-y-4">
          <Input label="Giá bán (VND)" type="number" min="0" step="0.01" required value={priceDraft.sellingPrice} onChange={e => setPriceDraft({...priceDraft,sellingPrice:e.target.value})} />
          <Button type="submit" loading={savingPrice}>Lưu giá bán</Button>
        </form>}
      </Modal>

      <Modal open={colorModalOpen} onClose={() => !savingColor && setColorModalOpen(false)} title="Thêm màu sắc mới" size="sm">
        <form onSubmit={handleCreateColor} className="space-y-4">
          <Input
            label="Tên màu sắc"
            required
            maxLength={60}
            placeholder="Ví dụ: Xanh Rêu"
            value={colorForm.name}
            onChange={(e) => setColorForm({ ...colorForm, name: e.target.value })}
          />
          <Input
            label="Mã màu HEX"
            placeholder="#1F3A2C"
            pattern="^#[0-9A-Fa-f]{6}$"
            hint="Định dạng #RRGGBB (tùy chọn)"
            value={colorForm.hexCode}
            onChange={(e) => setColorForm({ ...colorForm, hexCode: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setColorModalOpen(false)} disabled={savingColor}>
              Hủy
            </Button>
            <Button type="submit" loading={savingColor}>
              Lưu màu sắc
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={sizeModalOpen} onClose={() => !savingSize && setSizeModalOpen(false)} title="Thêm kích cỡ mới" size="sm">
        <form onSubmit={handleCreateSize} className="space-y-4">
          <Input
            label="Mã kích cỡ"
            required
            maxLength={20}
            placeholder="Ví dụ: XXL, 46, ONE_SIZE"
            value={sizeForm.sizeCode}
            onChange={(e) => setSizeForm({ ...sizeForm, sizeCode: e.target.value })}
          />
          <Select
            label="Nhóm kích cỡ"
            value={sizeForm.sizeType}
            onChange={(e) => setSizeForm({ ...sizeForm, sizeType: e.target.value })}
          >
            <option value="CLOTHING">Quần áo (CLOTHING)</option>
            <option value="SHOE">Giày dép (SHOE)</option>
            <option value="ONE_SIZE">Một kích cỡ (ONE_SIZE)</option>
          </Select>
          <Input
            label="Thứ tự sắp xếp"
            type="number"
            min="0"
            value={sizeForm.sortOrder}
            onChange={(e) => setSizeForm({ ...sizeForm, sortOrder: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSizeModalOpen(false)} disabled={savingSize}>
              Hủy
            </Button>
            <Button type="submit" loading={savingSize}>
              Lưu kích cỡ
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteImageId)}
        onClose={() => setDeleteImageId(null)}
        onConfirm={confirmDeleteImage}
        title="Xác nhận xóa ảnh sản phẩm"
        description="Hình ảnh sẽ bị gỡ khỏi thư viện sản phẩm và không thể khôi phục."
        confirmLabel="Xóa ảnh"
        danger
        loading={deletingImage}
      />
    </div>
  );
}

// ==================== AD-03: CATEGORIES ====================
const categoryFields = [
  { key: 'name', label: 'Tên danh mục', required: true, maxLength: 120 },
  { key: 'slug', label: 'Slug', required: true, maxLength: 140 },
  {
    key: 'parentId',
    label: 'Danh mục cha',
    type: 'select',
    emptyOptionLabel: '— Danh mục gốc —',
    options: (items, editing) =>
      items
        .filter((c) => !editing || String(c.categoryId) !== String(editing.categoryId))
        .map((c) => ({ value: String(c.categoryId), label: c.name })),
    renderCell: (item, items) => {
      if (!item.parentId) return 'Danh mục gốc';
      const parent = items.find((c) => String(c.categoryId) === String(item.parentId));
      return parent ? parent.name : `#${item.parentId}`;
    },
  },
  { key: 'sortOrder', label: 'Thứ tự', type: 'number' },
];
const brandFields = [{key:'name',label:'Tên thương hiệu',required:true,maxLength:120},{key:'slug',label:'Slug',required:true,maxLength:140},{key:'description',label:'Mô tả'}];
export function AdminCategoriesPage() { return <ReferenceManager title="Quản lý Danh mục" endpoint="/admin/categories" idKey="categoryId" fields={categoryFields} />; }
export function AdminBrandsPage() { return <ReferenceManager title="Quản lý Thương hiệu" endpoint="/admin/brands" idKey="brandId" fields={brandFields} />; }

// ==================== REVIEW MODERATION (ADMIN) ====================
export function AdminReviewsPage() {
  const toast = useToast();
  const [reviews, setReviews] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [moderateTarget, setModerateTarget] = useState(null);
  const [moderating, setModerating] = useState(false);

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

  const confirmModerate = async (reason = '') => {
    if (!moderateTarget) return;
    const nextStatus = moderateTarget.status === 'VISIBLE' ? 'HIDDEN' : 'VISIBLE';
    setModerating(true);
    try {
      await api.patch(`/admin/reviews/${moderateTarget.review_id}/status`, {
        status: nextStatus,
        hiddenReason: nextStatus === 'HIDDEN' ? reason || 'Ẩn do vi phạm chuẩn mực nội dung' : null,
      });
      toast.success(nextStatus === 'HIDDEN' ? 'Đã ẩn đánh giá.' : 'Đã hiển thị lại đánh giá.');
      setModerateTarget(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setModerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Kiểm duyệt Đánh giá Khách hàng</h1>
        <div className="w-44">
          <Select
            aria-label="Lọc trạng thái đánh giá"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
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
                    <Button variant="subtle" size="xs" onClick={() => setModerateTarget(rv)}>
                      {rv.status === 'VISIBLE' ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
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

      <ConfirmDialog
        open={Boolean(moderateTarget)}
        onClose={() => setModerateTarget(null)}
        onConfirm={confirmModerate}
        title={moderateTarget?.status === 'VISIBLE' ? 'Xác nhận ẩn đánh giá khách hàng' : 'Xác nhận hiển thị lại đánh giá'}
        description={
          moderateTarget?.status === 'VISIBLE'
            ? 'Đánh giá này sẽ không còn hiển thị trên trang chi tiết sản phẩm.'
            : 'Đánh giá sẽ được hiển thị lại công khai trên trang chi tiết sản phẩm.'
        }
        confirmLabel={moderateTarget?.status === 'VISIBLE' ? 'Ẩn đánh giá' : 'Hiển thị lại'}
        danger={moderateTarget?.status === 'VISIBLE'}
        requireReason={moderateTarget?.status === 'VISIBLE'}
        reasonLabel="Lý do ẩn đánh giá"
        loading={moderating}
      />
    </div>
  );
}
