import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../services/apiClient.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { Button, EmptyState, ErrorState, Input, LoadingSkeleton, Modal, Pagination, Select } from '../../components/ui/UIKit.jsx';
import { formatDateTime, formatVnd } from '../../utils/format.js';

export function AdminMembershipPage() {
  const toast = useToast();
  const [tiers, setTiers] = useState([]);
  const [statistics, setStatistics] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [search, setSearch] = useState('');
  const [tier, setTier] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerMembership, setCustomerMembership] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(null);
  const sequence = useRef(0);
  const historySequence = useRef(0);

  const showHistory = async (customer) => {
    const current = ++historySequence.current;
    setSelectedCustomer(customer);
    setCustomerMembership(null);
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const result = await api.get(`/admin/membership/customers/${customer.userId}/history`);
      if (current === historySequence.current) setCustomerMembership(result);
    } catch (err) {
      if (current === historySequence.current) setHistoryError(err.message);
    } finally {
      if (current === historySequence.current) setHistoryLoading(false);
    }
  };

  const load = useCallback(async () => {
    const current = ++sequence.current;
    setLoading(true);
    setError(null);
    try {
      const [policy, counts, list] = await Promise.all([
        api.get('/admin/membership/tiers'),
        api.get('/admin/membership/statistics'),
        api.get('/admin/membership/customers', { query: { search, tier, page, limit: 20 } }),
      ]);
      if (current !== sequence.current) return;
      setTiers((previous) => previous.length ? previous : policy.data || []);
      setStatistics(counts.data || []);
      setCustomers(list.data || []);
      setPagination(list.pagination);
    } catch (err) {
      if (current === sequence.current) setError(err.message);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [search, tier, page]);
  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => { clearTimeout(timer); sequence.current += 1; };
  }, [load]);

  const updateTier = (id, key, value) => setTiers((previous) => previous.map((item) => item.tierId === id ? { ...item, [key]: value } : item));
  const save = async (event) => {
    event.preventDefault();
    const policies = tiers.map((item) => ({
      tierId: item.tierId,
      minimumSpend: String(item.minimumSpend),
      cartSkuLimit: Number(item.cartSkuLimit),
      orderValueLimit: String(item.orderValueLimit),
    }));
    if (policies.some((item, index) =>
      !Number.isFinite(Number(item.minimumSpend)) || Number(item.minimumSpend) < 0 ||
      (index === 0 ? Number(item.minimumSpend) !== 0 : Number(item.minimumSpend) <= Number(policies[index - 1].minimumSpend)) ||
      !Number.isInteger(item.cartSkuLimit) || item.cartSkuLimit < 30 || item.cartSkuLimit > 60 ||
      !Number.isFinite(Number(item.orderValueLimit)) || Number(item.orderValueLimit) < 30000000 || Number(item.orderValueLimit) > 70000000
    )) {
      toast.error('Ngưỡng chi tiêu phải tăng dần, bắt đầu từ 0; giới hạn 30–60 SKU và 30–70 triệu đồng mỗi đơn.');
      return;
    }
    setSaving(true);
    try {
      await api.put('/admin/membership/tiers', { tiers: policies });
      toast.success('Đã lưu chính sách và đồng bộ hạng khách hàng.');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-3xl font-semibold">Hạng thành viên</h1>
      {error ? <ErrorState message={error} onRetry={load} /> : loading && !tiers.length ? <LoadingSkeleton rows={5} /> : <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {statistics.map((item) => <div key={item.code} className="border border-border bg-cream/40 p-4"><p className="text-xs text-muted-strong">{item.name}</p><p className="mt-2 font-serif text-2xl">{item.customerCount} khách hàng</p></div>)}
        </div>
        <form onSubmit={save} className="space-y-4 border border-border bg-canvas p-5">
          <h2 className="font-serif text-2xl font-semibold">Chính sách hạng</h2>
          <p className="text-xs leading-relaxed text-muted-strong">Thay đổi chính sách sẽ tính lại hạng của khách hàng. Các đơn đã đặt hợp lệ được giữ nguyên; giỏ vượt giới hạn cần điều chỉnh trước thanh toán.</p>
          <div className="space-y-5">
            {tiers.map((item, index) => <fieldset key={item.tierId} className="grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
              <legend className="px-1 text-sm font-medium">{item.name}</legend>
              <Input label="Chi tiêu tối thiểu (đ)" type="number" min="0" step="1" required disabled={saving || index === 0} value={item.minimumSpend} onChange={(event) => updateTier(item.tierId, 'minimumSpend', event.target.value)} />
              <Input label="Giới hạn SKU" type="number" min="30" max="60" step="1" required disabled={saving} value={item.cartSkuLimit} onChange={(event) => updateTier(item.tierId, 'cartSkuLimit', event.target.value)} />
              <Input label="Tối đa mỗi đơn (đ)" type="number" min="30000000" max="70000000" step="1" required disabled={saving} value={item.orderValueLimit} onChange={(event) => updateTier(item.tierId, 'orderValueLimit', event.target.value)} />
            </fieldset>)}
          </div>
          <Button type="submit" loading={saving} disabled={loading}>Lưu chính sách &amp; đồng bộ hạng</Button>
        </form>
        <section className="space-y-4">
          <h2 className="font-serif text-2xl font-semibold">Khách hàng theo hạng</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Tìm khách hàng" placeholder="Tên hoặc email" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            <Select label="Hạng thành viên" value={tier} onChange={(event) => { setTier(event.target.value); setPage(1); }}>
              <option value="">Tất cả hạng</option>
              {tiers.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
            </Select>
          </div>
          {loading ? <LoadingSkeleton rows={3} /> : customers.length ? <div className="overflow-x-auto border border-border">
            <table className="w-full min-w-[560px] text-left text-sm"><thead className="border-b border-border bg-cream/60"><tr><th className="p-3">Khách hàng</th><th className="p-3">Email</th><th className="p-3">Hạng</th><th className="p-3 text-right">Chi tiêu tích lũy</th><th className="p-3">Lịch sử</th></tr></thead>
              <tbody className="divide-y divide-border">{customers.map((customer) => <tr key={customer.userId}><td className="p-3">{customer.fullName}</td><td className="p-3">{customer.email}</td><td className="p-3">{customer.tierName}</td><td className="p-3 text-right tabular-nums">{formatVnd(customer.spending)}</td><td className="p-3"><Button size="xs" variant="subtle" onClick={() => showHistory(customer)}>Xem lịch sử</Button></td></tr>)}</tbody>
            </table>
          </div> : <EmptyState title="Không tìm thấy khách hàng phù hợp" />}
          <Pagination pagination={pagination} onPageChange={setPage} />
        </section>
      </>}
      <Modal open={Boolean(selectedCustomer)} onClose={() => { historySequence.current += 1; setSelectedCustomer(null); }} title={`Lịch sử hạng — ${selectedCustomer?.fullName || ''}`}>
        {historyLoading ? <LoadingSkeleton rows={3} /> : historyError ? <ErrorState message={historyError} onRetry={() => showHistory(selectedCustomer)} /> : customerMembership?.history?.length ? <ul className="divide-y divide-border">
          {customerMembership.history.map((item) => <li key={item.historyId} className="py-3 text-sm"><p>{item.oldTierName || 'Khởi tạo'} → {item.newTierName}</p><p className="mt-1 text-xs text-muted-strong">{formatDateTime(item.createdAt)} · {formatVnd(item.spending)}</p></li>)}
        </ul> : <p className="text-sm text-muted-strong">Chưa có thay đổi hạng.</p>}
      </Modal>
    </div>
  );
}
