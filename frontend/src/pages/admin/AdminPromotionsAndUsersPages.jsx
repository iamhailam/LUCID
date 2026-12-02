import { useCallback, useEffect, useState } from 'react';
import { Plus, Shield, Lock, Unlock } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import {
  Button,
  Input,
  LoadingSkeleton,
  Modal,
  Pagination,
  Select,
  StatusBadge,
} from '../../components/ui/UIKit.jsx';
import { formatDateTime, formatVnd, getStatusMeta, PROMO_TYPE_LABELS, ROLE_LABELS } from '../../utils/format.js';

const ALL_ROLES = ['CUSTOMER', 'ADMIN', 'WAREHOUSE_STAFF', 'ORDER_STAFF', 'PROMOTION_STAFF'];

function toLocalDateTimeInput(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// ==================== AD-13: PROMOTIONS (5-TYPE BUILDER) ====================
export function AdminPromotionsPage() {
  const toast = useToast();
  const [promos, setPromos] = useState([]);
  const [skus, setSkus] = useState([]);
  const [skuSearch, setSkuSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState(() => {
    const nowLocal = toLocalDateTimeInput(new Date());
    const nextMonthLocal = toLocalDateTimeInput(new Date(Date.now() + 30 * 86400000));
    return {
      name: '',
      description: '',
      type: 'PERCENTAGE',
      discountType: 'PERCENT',
      discountValue: '15.00',
      minOrderValue: '0.00',
      maxDiscount: '',
      startAt: nowLocal,
      endAt: nextMonthLocal,
      usageLimit: '',
      perUserLimit: '',
      priority: 10,
      status: 'ACTIVE',
      voucherCode: '',
      selectedVariantId: '',
      quantityLimit: '10',
      giftVariantId: '',
      buyQty: 1,
      giftQty: 1,
    };
  });

  const searchPromotionSkus = async (keyword) => {
    setSkuSearch(keyword);
    try {
      const res = await api.get('/admin/variants/search', { query: { q: keyword, limit: 80 } });
      const flat = (res?.data || []).map((v) => ({
        variantId: String(v.variantId),
        label: `${v.sku} — ${v.productName} (${v.colorName}/${v.sizeCode})`,
      }));
      setSkus(flat);
    } catch {
      // ignore transient error
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, skuRes] = await Promise.all([
        api.get('/admin/promotions', { query: { type: typeFilter, limit: 40 } }),
        api.get('/admin/variants/search', { query: { limit: 80 } }),
      ]);
      setPromos(pRes?.data || []);
      const flat = (skuRes?.data || []).map((v) => ({
        variantId: String(v.variantId),
        label: `${v.sku} — ${v.productName} (${v.colorName}/${v.sizeCode})`,
      }));
      if (skus.length === 0 && flat.length > 0) {
        setSkus(flat);
        if (flat[0]) {
          setForm((prev) => ({
            ...prev,
            selectedVariantId: prev.selectedVariantId || flat[0].variantId,
            giftVariantId: prev.giftVariantId || (flat[1]?.variantId || flat[0].variantId),
          }));
        }
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [typeFilter, skus.length, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleTypeChange = (nextType) => {
    const defaultDiscountType =
      nextType === 'BUY_X_GET_Y'
        ? 'GIFT'
        : nextType === 'FREE_SHIPPING'
          ? 'FREE_SHIP'
          : 'PERCENT';
    setForm((prev) => ({
      ...prev,
      type: nextType,
      discountType: defaultDiscountType,
      discountValue: nextType === 'FREE_SHIPPING' ? '30000.00' : nextType === 'BUY_X_GET_Y' ? '0.00' : '15.00',
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        type: form.type,
        discountType: form.discountType,
        discountValue: form.discountValue,
        minOrderValue: form.minOrderValue || '0.00',
        maxDiscount: form.maxDiscount ? form.maxDiscount : null,
        startAt: new Date(form.startAt).toISOString(),
        endAt: new Date(form.endAt).toISOString(),
        usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
        perUserLimit: form.perUserLimit ? Number(form.perUserLimit) : null,
        priority: Number(form.priority || 10),
        status: form.status,
      };
      if (['PERCENTAGE', 'FLASH_SALE'].includes(form.type)) {
        payload.products = [
          {
            variantId: form.selectedVariantId,
            quantityLimit: form.type === 'FLASH_SALE' && form.quantityLimit ? Number(form.quantityLimit) : null,
          },
        ];
      }
      if (form.type === 'BUY_X_GET_Y') {
        payload.gifts = [
          {
            buyVariantId: form.selectedVariantId,
            giftVariantId: form.giftVariantId,
            buyQty: Number(form.buyQty || 1),
            giftQty: Number(form.giftQty || 1),
          },
        ];
      }
      if (form.type === 'VOUCHER' && form.voucherCode.trim()) {
        payload.voucherCode = form.voucherCode.trim().toUpperCase();
      }
      await api.post('/admin/promotions', payload);
      toast.success('Đã tạo chương trình khuyến mãi mới!');
      setCreateOpen(false);
      setForm((prev) => ({ ...prev, name: '', description: '', voucherCode: '' }));
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (promotionId, status) => {
    try {
      await api.patch(`/admin/promotions/${promotionId}/status`, { status });
      toast.success(`Đã chuyển trạng thái chương trình sang "${getStatusMeta(status).label}".`);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
            Ưu đãi &amp; Khuyến mãi
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Quản lý Chương trình Khuyến mãi</h1>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Tạo chương trình KM
        </Button>
      </div>

      <div className="w-56">
        <Select aria-label="Lọc loại khuyến mãi" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">Tất cả chương trình</option>
          {Object.entries(PROMO_TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Chương trình</th>
                <th className="px-4 py-3">Loại</th>
                <th className="px-4 py-3">Mức ưu đãi</th>
                <th className="px-4 py-3">Thời gian áp dụng</th>
                <th className="px-4 py-3 text-right">Đã dùng</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Điều khiển</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {promos.map((p) => (
                <tr key={p.promotionId}>
                  <td className="px-4 py-3 font-medium text-ink">{p.name}</td>
                  <td className="px-4 py-3">{PROMO_TYPE_LABELS[p.type] || p.type}</td>
                  <td className="px-4 py-3">
                    {p.discountType === 'PERCENT'
                      ? `${p.discountValue}%`
                      : p.discountType === 'FIXED_AMOUNT'
                        ? formatVnd(p.discountValue)
                        : p.discountType === 'FREE_SHIP'
                          ? 'Miễn phí vận chuyển'
                          : p.discountType === 'GIFT'
                            ? 'Quà tặng kèm'
                            : p.discountType}
                    {p.minOrderValue && Number(p.minOrderValue) > 0 && (
                      <p className="text-[11px] text-muted-strong">Đơn từ {formatVnd(p.minOrderValue)}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-strong">
                    {formatDateTime(p.startAt)} → {formatDateTime(p.endAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {p.usageCount}
                    {p.usageLimit ? ` / ${p.usageLimit}` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={p.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1">
                      {p.status !== 'ACTIVE' && p.status !== 'ENDED' && (
                        <Button size="xs" variant="subtle" onClick={() => setStatus(p.promotionId, 'ACTIVE')}>
                          Bật
                        </Button>
                      )}
                      {p.status === 'ACTIVE' && (
                        <Button size="xs" variant="subtle" onClick={() => setStatus(p.promotionId, 'PAUSED')}>
                          Tạm dừng
                        </Button>
                      )}
                      {p.status !== 'ENDED' && (
                        <Button size="xs" variant="ghost" onClick={() => setStatus(p.promotionId, 'ENDED')}>
                          Kết thúc
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Tạo chương trình khuyến mãi" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Tên chương trình" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select label="Loại khuyến mãi" value={form.type} onChange={(e) => handleTypeChange(e.target.value)}>
              {Object.entries(PROMO_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>

          {form.type !== 'BUY_X_GET_Y' && form.type !== 'FREE_SHIPPING' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Select
                label="Kiểu giảm"
                value={form.discountType}
                onChange={(e) => setForm({ ...form, discountType: e.target.value })}
              >
                <option value="PERCENT">Phần trăm (%)</option>
                <option value="FIXED_AMOUNT">Số tiền cố định (VND)</option>
              </Select>
              <Input
                label="Giá trị giảm"
                required
                value={form.discountValue}
                onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
              />
              <Input
                label="Giảm tối đa (tuỳ chọn)"
                placeholder="300000.00"
                value={form.maxDiscount}
                onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })}
              />
            </div>
          )}

          {['PERCENTAGE', 'FLASH_SALE', 'BUY_X_GET_Y'].includes(form.type) && (
            <Input
              label="Tìm nhanh SKU áp dụng (tìm trong toàn bộ 765 SKU)"
              placeholder="Nhập mã SKU, Nike, Adidas, The North Face..."
              value={skuSearch}
              onChange={(e) => searchPromotionSkus(e.target.value)}
            />
          )}

          {['PERCENTAGE', 'FLASH_SALE'].includes(form.type) && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="SKU áp dụng"
                value={form.selectedVariantId}
                onChange={(e) => setForm({ ...form, selectedVariantId: e.target.value })}
              >
                {skus.map((s) => (
                  <option key={s.variantId} value={s.variantId}>
                    {s.label}
                  </option>
                ))}
              </Select>
              {form.type === 'FLASH_SALE' && (
                <Input
                  label="Giới hạn suất Flash Sale"
                  type="number"
                  min={1}
                  value={form.quantityLimit}
                  onChange={(e) => setForm({ ...form, quantityLimit: e.target.value })}
                />
              )}
            </div>
          )}

          {form.type === 'BUY_X_GET_Y' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="SKU điều kiện mua (X)"
                value={form.selectedVariantId}
                onChange={(e) => setForm({ ...form, selectedVariantId: e.target.value })}
              >
                {skus.map((s) => (
                  <option key={s.variantId} value={s.variantId}>
                    {s.label}
                  </option>
                ))}
              </Select>
              <Select
                label="SKU quà tặng (Y)"
                value={form.giftVariantId}
                onChange={(e) => setForm({ ...form, giftVariantId: e.target.value })}
              >
                {skus.map((s) => (
                  <option key={s.variantId} value={s.variantId}>
                    {s.label}
                  </option>
                ))}
              </Select>
              <Input label="Mua tối thiểu (SL)" type="number" min={1} value={form.buyQty} onChange={(e) => setForm({ ...form, buyQty: e.target.value })} />
              <Input label="Tặng kèm (SL)" type="number" min={1} value={form.giftQty} onChange={(e) => setForm({ ...form, giftQty: e.target.value })} />
            </div>
          )}

          {form.type === 'VOUCHER' && (
            <Input
              label="Mã Voucher khởi tạo kèm"
              required
              placeholder="VIP2026"
              value={form.voucherCode}
              onChange={(e) => setForm({ ...form, voucherCode: e.target.value.toUpperCase() })}
            />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Giá trị đơn tối thiểu (VND)"
              value={form.minOrderValue}
              onChange={(e) => setForm({ ...form, minOrderValue: e.target.value })}
            />
            <Input
              label="Giới hạn tổng lượt"
              type="number"
              min={1}
              value={form.usageLimit}
              onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
            />
            <Input
              label="Giới hạn mỗi khách"
              type="number"
              min={1}
              value={form.perUserLimit}
              onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Bắt đầu"
              type="datetime-local"
              required
              value={form.startAt}
              onChange={(e) => setForm({ ...form, startAt: e.target.value })}
            />
            <Input
              label="Kết thúc"
              type="datetime-local"
              required
              value={form.endAt}
              onChange={(e) => setForm({ ...form, endAt: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" loading={saving}>
              Lưu chương trình
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ==================== AD-14: VOUCHERS ====================
export function AdminVouchersPage() {
  const toast = useToast();
  const [vouchers, setVouchers] = useState([]);
  const [voucherPromos, setVoucherPromos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [promotionId, setPromotionId] = useState('');
  const [code, setCode] = useState('');
  const [usageLimit, setUsageLimit] = useState('100');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [vRes, pRes] = await Promise.all([
        api.get('/admin/vouchers'),
        api.get('/admin/promotions', { query: { type: 'VOUCHER', limit: 50 } }),
      ]);
      setVouchers(vRes?.data || []);
      const list = pRes?.data || [];
      setVoucherPromos(list);
      if (!promotionId && list[0]) setPromotionId(String(list[0].promotionId));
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
      await api.post('/admin/vouchers', {
        promotionId,
        code: code.trim().toUpperCase(),
        usageLimit: usageLimit ? Number(usageLimit) : null,
      });
      setCode('');
      toast.success('Đã phát hành mã voucher mới.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (v) => {
    const next = v.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    try {
      await api.patch(`/admin/vouchers/${v.voucherId}`, { status: next });
      toast.success(`Đã chuyển trạng thái voucher sang "${getStatusMeta(next).label}".`);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Quản lý Mã Voucher</h1>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 border border-border bg-canvas p-5 sm:grid-cols-4">
        <Select label="Chương trình Voucher" value={promotionId} onChange={(e) => setPromotionId(e.target.value)}>
          {voucherPromos.map((p) => (
            <option key={p.promotionId} value={p.promotionId}>
              {p.name}
            </option>
          ))}
        </Select>
        <Input
          label="Mã code"
          required
          placeholder="LUCID20"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <Input
          label="Giới hạn lượt dùng"
          type="number"
          min={1}
          value={usageLimit}
          onChange={(e) => setUsageLimit(e.target.value)}
        />
        <div className="flex items-end">
          <Button type="submit" loading={saving}>
            Phát hành mã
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
                <th className="px-4 py-3">Mã Voucher</th>
                <th className="px-4 py-3">Chương trình</th>
                <th className="px-4 py-3 text-right">Đã sử dụng</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {vouchers.map((v) => (
                <tr key={v.voucherId}>
                  <td className="px-4 py-3 font-mono font-semibold text-ink">{v.code}</td>
                  <td className="px-4 py-3">{v.promotionName}</td>
                  <td className="px-4 py-3 text-right">
                    {v.usageCount}
                    {v.usageLimit ? ` / ${v.usageLimit}` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={v.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="subtle" size="xs" onClick={() => toggleStatus(v)}>
                      {v.status === 'ACTIVE' ? 'Tạm dừng' : 'Kích hoạt'}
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

// ==================== AD-15: CUSTOMERS ====================
export function AdminCustomersPage() {
  const toast = useToast();
  const [customers, setCustomers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/customers', { query: { search, page, limit: 15 } });
      setCustomers(res?.data || []);
      setPagination(res?.pagination || null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleLock = async (u) => {
    const next = u.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    try {
      await api.patch(`/admin/users/${u.userId}/status`, { status: next });
      toast.success(next === 'LOCKED' ? 'Đã khóa tài khoản và đăng xuất các phiên hiện tại.' : 'Đã mở khóa tài khoản.');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Quản lý Khách hàng</h1>
        <div className="w-64">
          <Input
            aria-label="Tìm khách hàng"
            placeholder="Tên hoặc email khách..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Điện thoại</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {customers.map((u) => (
                <tr key={u.userId}>
                  <td className="px-4 py-3 font-medium">{u.fullName}</td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3 text-muted-strong">{u.phone || '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={u.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="subtle" size="xs" onClick={() => toggleLock(u)}>
                      {u.status === 'ACTIVE' ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                      {u.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa'}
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

// ==================== AD-16: STAFF & 5-ROLE RBAC ====================
export function AdminStaffPage() {
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [roleModalUser, setRoleModalUser] = useState(null);
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [saving, setSaving] = useState(false);

  const [newUser, setNewUser] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    roles: ['ORDER_STAFF'],
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/users', { query: { page, limit: 20 } });
      setUsers(res?.data || []);
      setPagination(res?.pagination || null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/admin/users', {
        fullName: newUser.fullName.trim(),
        email: newUser.email.trim(),
        phone: newUser.phone.trim() || null,
        password: newUser.password,
        roles: newUser.roles,
      });
      toast.success('Đã tạo tài khoản nhân sự mới.');
      setCreateOpen(false);
      setNewUser({ fullName: '', email: '', phone: '', password: '', roles: ['ORDER_STAFF'] });
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRoles = async (e) => {
    e.preventDefault();
    if (!roleModalUser || selectedRoles.length === 0) {
      toast.error('Cần chọn ít nhất 1 vai trò.');
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/admin/users/${roleModalUser.userId}/roles`, { roles: selectedRoles });
      toast.success('Đã cập nhật phân quyền thành công.');
      setRoleModalUser(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleLock = async (u) => {
    const next = u.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    try {
      await api.patch(`/admin/users/${u.userId}/status`, { status: next });
      toast.success(next === 'LOCKED' ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
            Nhân sự &amp; Phân quyền
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Quản lý Nhân sự &amp; Phân quyền</h1>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Tạo tài khoản nhân viên
        </Button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Tài khoản</th>
                <th className="px-4 py-3">Vai trò hiện tại</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((u) => (
                <tr key={u.userId}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{u.fullName}</p>
                    <p className="text-[11px] text-muted-strong">{u.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(u.roles || []).map((r) => (
                        <span key={r} className="border border-border bg-cream px-2 py-0.5 text-[10px] font-medium uppercase">
                          {ROLE_LABELS[r] || r}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={u.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button
                        variant="subtle"
                        size="xs"
                        onClick={() => {
                          setRoleModalUser(u);
                          setSelectedRoles(u.roles || []);
                        }}
                      >
                        <Shield className="h-3.5 w-3.5" />
                        Phân quyền
                      </Button>
                      <Button variant="ghost" size="xs" onClick={() => toggleLock(u)}>
                        {u.status === 'ACTIVE' ? 'Khóa' : 'Mở'}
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

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Tạo tài khoản nhân sự">
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <Input label="Họ tên" required value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} />
          <Input label="Email" type="email" required value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} />
          <Input label="Số điện thoại" value={newUser.phone} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} />
          <Input label="Mật khẩu khởi tạo" type="password" required value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase">Gán vai trò</p>
            <div className="grid grid-cols-2 gap-2">
              {ALL_ROLES.map((r) => (
                <label key={r} className="flex items-center gap-2 border border-border p-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={newUser.roles.includes(r)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...newUser.roles, r]
                        : newUser.roles.filter((x) => x !== r);
                      setNewUser({ ...newUser, roles: next });
                    }}
                    className="accent-ink"
                  />
                  {ROLE_LABELS[r]}
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" loading={saving}>
              Tạo tài khoản
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(roleModalUser)}
        onClose={() => setRoleModalUser(null)}
        title={`Phân quyền: ${roleModalUser?.fullName || ''}`}
      >
        <form onSubmit={handleSaveRoles} className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ALL_ROLES.map((r) => (
              <label key={r} className="flex items-center gap-2 border border-border p-3 text-xs">
                <input
                  type="checkbox"
                  checked={selectedRoles.includes(r)}
                  onChange={(e) =>
                    setSelectedRoles(e.target.checked ? [...selectedRoles, r] : selectedRoles.filter((x) => x !== r))
                  }
                  className="accent-ink"
                />
                {ROLE_LABELS[r]}
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRoleModalUser(null)}>
              Hủy
            </Button>
            <Button type="submit" loading={saving}>
              Lưu phân quyền
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
