import { useCallback, useEffect, useState } from 'react';
import { Plus, CheckCircle2, Trash2 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  LoadingSkeleton,
  Modal,
  Pagination,
  Select,
  StatusBadge,
} from '../../components/ui/UIKit.jsx';
import { formatDateTime, formatVnd } from '../../utils/format.js';

const MOVEMENT_TYPE_LABELS = {
  RECEIPT: 'Nhập kho',
  RECEIPT_IN: 'Nhập kho',
  ORDER_RESERVE: 'Giữ hàng cho đơn',
  ORDER_ISSUE: 'Xuất bán đơn hàng',
  ORDER_RELEASE: 'Giải phóng giữ hàng',
  ORDER_CANCEL_RELEASE: 'Giải phóng giữ hàng',
  MANUAL_ISSUE: 'Xuất kho ngoài đơn',
  MANUAL_OUT: 'Xuất kho ngoài đơn',
  STOCK_ADJUST: 'Điều chỉnh kiểm kê',
  CHECK_ADJUST: 'Điều chỉnh kiểm kê',
  RETURN_RESTOCK: 'Nhập lại hàng trả',
  DELIVERY_FAILED_RESTOCK: 'Nhập hàng giao thất bại',
  FAILED_DELIVERY_RECONCILE: 'Nhập hàng giao thất bại',
};

const ISSUE_TYPE_LABELS = {
  ORDER_FULFILLMENT: 'Xuất theo đơn hàng',
  MANUAL_OUT: 'Xuất ngoài đơn',
};

// ==================== AD-06: INVENTORY & MOVEMENTS ====================
export function AdminInventoryPage() {
  const toast = useToast();
  const [tab, setTab] = useState('stock');
  const [items, setItems] = useState([]);
  const [movements, setMovements] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [thresholdDrafts, setThresholdDrafts] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'stock') {
        const res = await api.get('/admin/inventory', {
          query: { search, lowStockOnly: lowStockOnly ? 'true' : '', page, limit: 20 },
        });
        setItems(res?.data || []);
        setPagination(res?.pagination || null);
      } else {
        const res = await api.get('/admin/inventory/movements', { query: { page, limit: 25 } });
        setMovements(res?.data || []);
        setPagination(res?.pagination || null);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [tab, search, lowStockOnly, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const saveThreshold = async (variantId, currentVal) => {
    const val = Number(thresholdDrafts[variantId] ?? currentVal);
    try {
      await api.patch(`/admin/inventory/${variantId}/threshold`, { lowStockThreshold: val });
      toast.success('Đã cập nhật ngưỡng cảnh báo tồn kho.');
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
            Quản lý kho hàng
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Tồn kho SKU &amp; Lịch sử Biến động</h1>
        </div>
        <div className="flex gap-2">
          <Button variant={tab === 'stock' ? 'primary' : 'secondary'} size="sm" onClick={() => { setTab('stock'); setPage(1); }}>
            Bảng tồn kho
          </Button>
          <Button variant={tab === 'movements' ? 'primary' : 'secondary'} size="sm" onClick={() => { setTab('movements'); setPage(1); }}>
            Lịch sử biến động
          </Button>
        </div>
      </div>

      {tab === 'stock' && (
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-64">
            <Input
              aria-label="Tìm SKU hoặc tên sản phẩm"
              placeholder="Tìm SKU hoặc tên SP..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => {
                setLowStockOnly(e.target.checked);
                setPage(1);
              }}
              className="accent-ink"
            />
            Chỉ hiển thị SKU sắp hết hàng
          </label>
        </div>
      )}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : tab === 'stock' ? (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[840px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Sản phẩm</th>
                <th className="px-4 py-3 text-right">Tồn thực</th>
                <th className="px-4 py-3 text-right">Đang giữ</th>
                <th className="px-4 py-3 text-right">Khả dụng</th>
                <th className="px-4 py-3 text-right">Giá vốn BQ</th>
                <th className="px-4 py-3">Ngưỡng cảnh báo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {items.map((it) => (
                <tr key={it.variantId} className={it.isLowStock ? 'bg-amber-50/40' : ''}>
                  <td className="px-4 py-3 font-mono font-medium">{it.sku}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{it.productName}</p>
                    <p className="text-[11px] text-muted-strong">
                      {it.colorName} / {it.sizeCode}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right">{it.quantityOnHand}</td>
                  <td className="px-4 py-3 text-right text-amber-800">{it.quantityReserved}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${it.isLowStock ? 'text-red-700' : 'text-emerald-800'}`}>
                    {it.quantityAvailable}
                  </td>
                  <td className="px-4 py-3 text-right">{formatVnd(it.averageCost)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Ngưỡng cảnh báo ${it.sku}`}
                        value={thresholdDrafts[it.variantId] ?? it.lowStockThreshold}
                        onChange={(e) =>
                          setThresholdDrafts({ ...thresholdDrafts, [it.variantId]: e.target.value })
                        }
                        className="w-16 border border-border px-2 py-1 text-center text-xs"
                      />
                      <Button variant="subtle" size="xs" onClick={() => saveThreshold(it.variantId, it.lowStockThreshold)}>
                        Lưu
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Loại biến động</th>
                <th className="px-4 py-3 text-right">Δ Tồn thực</th>
                <th className="px-4 py-3 text-right">Δ Đang giữ</th>
                <th className="px-4 py-3 text-right">Sau GD (Thực/Giữ)</th>
                <th className="px-4 py-3 text-right">Giá vốn</th>
                <th className="px-4 py-3">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {movements.map((m) => (
                <tr key={m.movementId}>
                  <td className="px-4 py-3 text-muted-strong">{formatDateTime(m.createdAt)}</td>
                  <td className="px-4 py-3 font-mono font-medium">{m.sku}</td>
                  <td className="px-4 py-3 text-[11px] font-medium">{MOVEMENT_TYPE_LABELS[m.movementType] || m.movementType}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${m.deltaOnHand > 0 ? 'text-emerald-700' : m.deltaOnHand < 0 ? 'text-red-700' : ''}`}>
                    {m.deltaOnHand > 0 ? `+${m.deltaOnHand}` : m.deltaOnHand}
                  </td>
                  <td className="px-4 py-3 text-right">{m.deltaReserved > 0 ? `+${m.deltaReserved}` : m.deltaReserved}</td>
                  <td className="px-4 py-3 text-right">
                    {m.balanceOnHandAfter} / {m.balanceReservedAfter}
                  </td>
                  <td className="px-4 py-3 text-right">{formatVnd(m.unitCost)}</td>
                  <td className="px-4 py-3 text-muted-strong">{m.note || '—'}</td>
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

// ==================== AD-07: STOCK RECEIPTS ====================
export function AdminStockReceiptsPage() {
  const toast = useToast();
  const [receipts, setReceipts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [skus, setSkus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [postingId, setPostingId] = useState(null);
  const [confirmPostId, setConfirmPostId] = useState(null);

  const [skuSearch, setSkuSearch] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState([{ variantId: '', quantity: 10, unitCost: '250000.0000' }]);
  const [saving, setSaving] = useState(false);

  const searchSkus = async (keyword) => {
    setSkuSearch(keyword);
    try {
      const res = await api.get('/admin/variants/search', { query: { q: keyword, limit: 80 } });
      setSkus(res?.data || []);
    } catch {
      // ignore transient search error
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const [rRes, sRes, invRes] = await Promise.all([
        api.get('/admin/stock-receipts', { query: { limit: 30 } }),
        api.get('/admin/suppliers'),
        api.get('/admin/variants/search', { query: { limit: 80 } }),
      ]);
      setReceipts(rRes?.data || []);
      setSuppliers(sRes?.data || []);
      setSkus(invRes?.data || []);
      if (!supplierId && sRes?.data?.[0]) setSupplierId(String(sRes.data[0].supplierId));
      if (!lines[0].variantId && invRes?.data?.[0]) {
        setLines([{ variantId: String(invRes.data[0].variantId), quantity: 10, unitCost: '250000.0000' }]);
      }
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
      await api.post('/admin/stock-receipts', {
        supplierId,
        note: note.trim() || null,
        items: lines.map((l) => ({
          variantId: l.variantId,
          quantity: Number(l.quantity),
          unitCost: l.unitCost,
        })),
      });
      toast.success('Đã tạo phiếu nhập kho ở trạng thái nháp.');
      setCreateOpen(false);
      setNote('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handlePost = async () => {
    if (!confirmPostId) return;
    setPostingId(confirmPostId);
    try {
      await api.post(`/admin/stock-receipts/${confirmPostId}/post`, {});
      toast.success('Đã chốt phiếu nhập kho và cập nhật tồn kho, giá vốn bình quân.');
      setConfirmPostId(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPostingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Phiếu nhập kho</h1>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Tạo phiếu nhập kho
        </Button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : receipts.length === 0 ? (
        <EmptyState title="Chưa có phiếu nhập kho nào" />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Mã phiếu</th>
                <th className="px-4 py-3">Nhà cung cấp</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Ghi chú</th>
                <th className="px-4 py-3">Ngày chốt</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {receipts.map((r) => (
                <tr key={r.receiptId}>
                  <td className="px-4 py-3 font-mono font-semibold">{r.receiptCode}</td>
                  <td className="px-4 py-3">{r.supplierName}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-4 py-3 text-muted-strong">{r.note || '—'}</td>
                  <td className="px-4 py-3 text-muted-strong">{formatDateTime(r.postedAt || r.createdAt)}</td>
                  <td className="px-4 py-3 text-right">
                    {r.status === 'DRAFT' ? (
                      <Button size="xs" onClick={() => setConfirmPostId(r.receiptId)}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Chốt phiếu
                      </Button>
                    ) : (
                      <span className="text-[11px] text-muted">Đã chốt</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Tạo phiếu nhập kho" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select label="Nhà cung cấp" required value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              {suppliers.map((s) => (
                <option key={s.supplierId} value={s.supplierId}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Input label="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Lô nhập mới..." />
          </div>

          <div className="space-y-3 border border-border bg-cream/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase">Danh sách SKU nhập</p>
              <div className="flex items-center gap-2">
                <Input
                  aria-label="Tìm SKU nhập kho"
                  placeholder="Tìm mã SKU / tên SP..."
                  value={skuSearch}
                  onChange={(e) => searchSkus(e.target.value)}
                />
                <Button
                  variant="subtle"
                  size="xs"
                  onClick={() =>
                    setLines([...lines, { variantId: String(skus[0]?.variantId || ''), quantity: 5, unitCost: '200000.0000' }])
                  }
                >
                  + Thêm dòng
                </Button>
              </div>
            </div>
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <Select
                    aria-label="SKU"
                    value={line.variantId}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].variantId = e.target.value;
                      setLines(next);
                    }}
                  >
                    {skus.map((s) => (
                      <option key={s.variantId} value={s.variantId}>
                        {s.sku} — {s.productName} ({s.colorName}/{s.sizeCode})
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Input
                    aria-label="Số lượng"
                    type="number"
                    min={1}
                    value={line.quantity}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].quantity = e.target.value;
                      setLines(next);
                    }}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    aria-label="Đơn giá nhập"
                    value={line.unitCost}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].unitCost = e.target.value;
                      setLines(next);
                    }}
                  />
                </div>
                <div className="sm:col-span-1 flex items-center justify-end">
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                      aria-label="Xóa dòng"
                      className="text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" loading={saving}>
              Lưu phiếu nháp
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmPostId)}
        onClose={() => setConfirmPostId(null)}
        onConfirm={handlePost}
        title="Xác nhận chốt phiếu nhập kho"
        description="Sau khi chốt, hệ thống sẽ cộng tồn thực tế và tính lại giá vốn bình quân gia quyền di động. Phiếu đã chốt không thể chỉnh sửa."
        confirmLabel="Chốt phiếu nhập"
        loading={Boolean(postingId)}
      />
    </div>
  );
}

// ==================== AD-08: STOCK ISSUES (MANUAL_OUT + ORDER_FULFILLMENT LIST) ====================
export function AdminStockIssuesPage() {
  const toast = useToast();
  const [issues, setIssues] = useState([]);
  const [skus, setSkus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [skuSearch, setSkuSearch] = useState('');
  const [reason, setReason] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [saving, setSaving] = useState(false);
  const [confirmPostId, setConfirmPostId] = useState(null);

  const searchSkus = async (keyword) => {
    setSkuSearch(keyword);
    try {
      const res = await api.get('/admin/variants/search', { query: { q: keyword, limit: 80 } });
      const list = res?.data || [];
      setSkus(list);
      if (list[0]) setVariantId(String(list[0].variantId));
    } catch {
      // ignore transient error
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const [iRes, invRes] = await Promise.all([
        api.get('/admin/stock-issues', { query: { limit: 30 } }),
        api.get('/admin/variants/search', { query: { limit: 80 } }),
      ]);
      setIssues(iRes?.data || []);
      setSkus(invRes?.data || []);
      if (!variantId && invRes?.data?.[0]) setVariantId(String(invRes.data[0].variantId));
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
      await api.post('/admin/stock-issues', {
        reason: reason.trim(),
        items: [{ variantId, quantity: Number(quantity) }],
      });
      toast.success('Đã tạo phiếu xuất kho ở trạng thái nháp.');
      setCreateOpen(false);
      setReason('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handlePost = async () => {
    try {
      await api.post(`/admin/stock-issues/${confirmPostId}/post`, {});
      toast.success('Đã chốt phiếu xuất kho.');
      setConfirmPostId(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Phiếu xuất kho</h1>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Tạo phiếu xuất ngoài đơn
        </Button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Mã phiếu</th>
                <th className="px-4 py-3">Loại xuất</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Lý do</th>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {issues.map((iss) => (
                <tr key={iss.issueId}>
                  <td className="px-4 py-3 font-mono font-semibold">{iss.issueCode}</td>
                  <td className="px-4 py-3">{ISSUE_TYPE_LABELS[iss.issueType] || iss.issueType}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={iss.status} />
                  </td>
                  <td className="px-4 py-3 text-muted-strong">{iss.reason || '—'}</td>
                  <td className="px-4 py-3 text-muted-strong">{formatDateTime(iss.postedAt || iss.createdAt)}</td>
                  <td className="px-4 py-3 text-right">
                    {iss.status === 'DRAFT' && (
                      <Button size="xs" onClick={() => setConfirmPostId(iss.issueId)}>
                        Chốt phiếu
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Tạo phiếu xuất kho ngoài đơn">
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Tìm nhanh SKU / Sản phẩm (765 SKU)"
            placeholder="Nhập LUC-0119, Nike, Adidas..."
            value={skuSearch}
            onChange={(e) => searchSkus(e.target.value)}
          />
          <Select label="Chọn SKU" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
            {skus.map((s) => (
              <option key={s.variantId} value={s.variantId}>
                {s.sku} — Khả dụng: {s.quantityAvailable} ({s.productName})
              </option>
            ))}
          </Select>
          <Input label="Số lượng xuất" type="number" min={1} required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          <Input
            label="Lý do xuất kho"
            required
            placeholder="Hàng mẫu showroom / hỏng hủy..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" loading={saving}>
              Lưu phiếu nháp
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmPostId)}
        onClose={() => setConfirmPostId(null)}
        onConfirm={handlePost}
        title="Xác nhận chốt phiếu xuất kho"
        description="Xuất kho ngoài đơn chỉ trừ tồn khả dụng và không ảnh hưởng số lượng đang giữ cho đơn hàng."
        confirmLabel="Chốt xuất kho"
      />
    </div>
  );
}

// ==================== AD-09: STOCK CHECKS ====================
export function AdminStockChecksPage() {
  const toast = useToast();
  const [checks, setChecks] = useState([]);
  const [skus, setSkus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [skuSearch, setSkuSearch] = useState('');
  const [reason, setReason] = useState('');
  const [variantId, setVariantId] = useState('');
  const [countedQty, setCountedQty] = useState(0);
  const [saving, setSaving] = useState(false);
  const [confirmApproveId, setConfirmApproveId] = useState(null);

  const searchSkus = async (keyword) => {
    setSkuSearch(keyword);
    try {
      const res = await api.get('/admin/variants/search', { query: { q: keyword, limit: 80 } });
      const list = res?.data || [];
      setSkus(list);
      if (list[0]) {
        setVariantId(String(list[0].variantId));
        setCountedQty(list[0].quantityOnHand);
      }
    } catch {
      // ignore transient error
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const [cRes, invRes] = await Promise.all([
        api.get('/admin/stock-checks', { query: { limit: 30 } }),
        api.get('/admin/variants/search', { query: { limit: 80 } }),
      ]);
      setChecks(cRes?.data || []);
      setSkus(invRes?.data || []);
      if (!variantId && invRes?.data?.[0]) {
        setVariantId(String(invRes.data[0].variantId));
        setCountedQty(invRes.data[0].quantityOnHand);
      }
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
      await api.post('/admin/stock-checks', {
        reason: reason.trim(),
        items: [{ variantId, countedQty: Number(countedQty) }],
      });
      toast.success('Đã tạo phiếu kiểm kê ở trạng thái nháp.');
      setCreateOpen(false);
      setReason('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    try {
      await api.post(`/admin/stock-checks/${confirmApproveId}/approve`, {});
      toast.success('Đã duyệt phiếu kiểm kê và điều chỉnh tồn kho an toàn.');
      setConfirmApproveId(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Kiểm kê &amp; Điều chỉnh tồn kho</h1>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Tạo phiếu kiểm kê
        </Button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-border bg-cream/60 uppercase">
              <tr>
                <th className="px-4 py-3">Mã phiếu</th>
                <th className="px-4 py-3">Lý do kiểm kê</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {checks.map((c) => (
                <tr key={c.checkId}>
                  <td className="px-4 py-3 font-mono font-semibold">{c.checkCode}</td>
                  <td className="px-4 py-3">{c.reason}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={c.status} />
                  </td>
                  <td className="px-4 py-3 text-muted-strong">{formatDateTime(c.approvedAt || c.createdAt)}</td>
                  <td className="px-4 py-3 text-right">
                    {c.status === 'DRAFT' && (
                      <Button size="xs" onClick={() => setConfirmApproveId(c.checkId)}>
                        Duyệt kiểm kê
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Tạo phiếu kiểm kê kho">
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Tìm nhanh SKU / Sản phẩm (765 SKU)"
            placeholder="Nhập mã SKU hoặc tên sản phẩm..."
            value={skuSearch}
            onChange={(e) => searchSkus(e.target.value)}
          />
          <Select
            label="Chọn SKU kiểm đếm"
            value={variantId}
            onChange={(e) => {
              setVariantId(e.target.value);
              const found = skus.find((s) => String(s.variantId) === e.target.value);
              if (found) setCountedQty(found.quantityOnHand);
            }}
          >
            {skus.map((s) => (
              <option key={s.variantId} value={s.variantId}>
                {s.sku} — Hệ thống: {s.quantityOnHand} (Đang giữ: {s.quantityReserved})
              </option>
            ))}
          </Select>
          <Input
            label="Số lượng thực đếm"
            type="number"
            min={0}
            required
            value={countedQty}
            onChange={(e) => setCountedQty(e.target.value)}
          />
          <Input
            label="Lý do kiểm kê"
            required
            placeholder="Kiểm kê định kỳ cuối tháng..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" loading={saving}>
              Lưu phiếu nháp
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmApproveId)}
        onClose={() => setConfirmApproveId(null)}
        onConfirm={handleApprove}
        title="Xác nhận duyệt kiểm kê tồn kho"
        description="Hệ thống tự động đối chiếu tồn kho mới nhất và không cho phép điều chỉnh thấp hơn số lượng đang giữ cho đơn hàng."
        confirmLabel="Duyệt kiểm kê"
      />
    </div>
  );
}

// ==================== AD-10: SUPPLIERS ====================
export function AdminSuppliersPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '' });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/suppliers');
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
      await api.post('/admin/suppliers', {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
      });
      setForm({ name: '', phone: '', email: '', address: '' });
      toast.success('Đã thêm nhà cung cấp.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (s) => {
    try {
      await api.patch(`/admin/suppliers/${s.supplierId}`, {
        status: s.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      toast.success('Đã cập nhật trạng thái nhà cung cấp.');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="font-serif text-3xl font-semibold text-ink">Quản lý Nhà cung cấp</h1>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 border border-border bg-canvas p-5 sm:grid-cols-5">
        <Input label="Tên nhà cung cấp" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input label="Điện thoại" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Input label="Địa chỉ" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        <div className="flex items-end">
          <Button type="submit" loading={saving}>
            Thêm NCC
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
                <th className="px-4 py-3">Nhà cung cấp</th>
                <th className="px-4 py-3">Liên hệ</th>
                <th className="px-4 py-3">Địa chỉ</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((s) => (
                <tr key={s.supplierId}>
                  <td className="px-4 py-3 font-medium">{s.name}</td>
                  <td className="px-4 py-3">
                    {s.phone || '—'}
                    <p className="text-[11px] text-muted-strong">{s.email || ''}</p>
                  </td>
                  <td className="px-4 py-3 text-muted-strong">{s.address || '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={s.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="subtle" size="xs" onClick={() => toggleStatus(s)}>
                      {s.status === 'ACTIVE' ? 'Ngừng hợp tác' : 'Kích hoạt'}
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
