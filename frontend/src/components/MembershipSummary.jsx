import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award } from 'lucide-react';
import { api } from '../services/apiClient.js';
import { formatDateTime, formatVnd } from '../utils/format.js';
import { ErrorState, LoadingSkeleton } from './ui/UIKit.jsx';

// eslint-disable-next-line react-refresh/only-export-components
export function useMembership(enabled = true) {
  const [membership, setMembership] = useState(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++sequence.current;
    if (!enabled) {
      setMembership(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await api.get('/membership/me');
      if (sequence.current === current) setMembership(result);
    } catch (err) {
      if (sequence.current === current) {
        setMembership(null);
        setError(err.message);
      }
    } finally {
      if (sequence.current === current) setLoading(false);
    }
  }, [enabled]);
  useEffect(() => {
    refresh();
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      sequence.current += 1;
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);
  return { membership, loading, error, refresh };
}

export function MembershipSummary({ membership, skuCount, detailed = false }) {
  if (!membership?.tier) return null;
  const { tier, nextTier, spending, pendingCount } = membership;
  const overSkuLimit = skuCount != null && skuCount > tier.cartSkuLimit;
  const pendingFull = pendingCount >= tier.pendingOrderLimit;
  const progress = nextTier
    ? Math.max(0, Math.min(100, (Number(spending) / Number(nextTier.minimumSpend)) * 100))
    : 100;
  return (
    <section aria-label="Quyền lợi thành viên" className="border border-border bg-cream/40 p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 font-serif text-xl font-semibold text-ink">
          <Award className="h-5 w-5 text-bronze-text" aria-hidden="true" />
          Hạng {tier.name}
        </h2>
        {!detailed && <Link to="/account/membership" className="text-xs text-bronze-text hover:underline">Quyền lợi &amp; lịch sử →</Link>}
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <div><dt className="text-xs text-muted-strong">Giới hạn giỏ hàng</dt><dd className="mt-1 font-medium">{skuCount == null ? tier.cartSkuLimit : `${skuCount}/${tier.cartSkuLimit}`} SKU</dd></div>
        <div><dt className="text-xs text-muted-strong">Tối đa mỗi đơn (gồm phí giao hàng)</dt><dd className="mt-1 font-medium">{formatVnd(tier.orderValueLimit)}</dd></div>
        <div><dt className="text-xs text-muted-strong">Chi tiêu hàng hóa tích lũy</dt><dd className="mt-1 font-medium">{formatVnd(spending)}</dd></div>
        <div><dt className="text-xs text-muted-strong">Đơn hàng chờ xác nhận</dt><dd className="mt-1 font-medium">{pendingCount}/{tier.pendingOrderLimit}</dd></div>
      </dl>
      {overSkuLimit && <p role="alert" className="mt-4 text-xs text-red-700">Giỏ hàng vượt giới hạn hạng hiện tại. Vui lòng xóa bớt SKU trước khi thanh toán. Sản phẩm của bạn được giữ nguyên.</p>}
      {pendingFull && <p role="alert" className="mt-4 text-xs text-red-700">Bạn đang có {pendingCount} đơn hàng chờ xác nhận. Vui lòng chờ nhân viên xác nhận đơn hàng hiện tại trước khi đặt thêm.</p>}
      {detailed && (
        <div className="mt-5 border-t border-border pt-4">
          {nextTier ? <>
            <label htmlFor="membership-progress" className="text-xs">Còn {formatVnd(nextTier.remainingSpend)} để đạt hạng {nextTier.name}</label>
            <progress id="membership-progress" max="100" value={progress} className="mt-2 h-2 w-full accent-ink" />
          </> : <p className="text-xs text-bronze-text">Bạn đang ở hạng cao nhất.</p>}
          <p className="mt-3 text-xs leading-relaxed text-muted-strong">Chi tiêu tính từ tiền hàng của đơn hoàn thành và đã thu COD, sau khi trừ hoàn tiền hàng hóa; không gồm phí vận chuyển. Hạng có thể giảm sau hoàn tiền.</p>
        </div>
      )}
    </section>
  );
}

export function AccountMembershipPage() {
  const { membership, loading, error, refresh } = useMembership();
  if (loading && !membership) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={refresh} />;
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-3xl font-semibold">Thành viên LUCID</h1>
      <MembershipSummary membership={membership} detailed />
      <section className="border border-border p-5">
        <h2 className="font-serif text-xl font-semibold">Lịch sử thay đổi hạng</h2>
        {membership?.history?.length ? <ul className="mt-4 divide-y divide-border">
          {membership.history.map((item) => <li key={item.historyId} className="py-3 text-sm">
            <p className="font-medium">{item.oldTierName || 'Khởi tạo'} → {item.newTierName}</p>
            <p className="mt-1 text-xs text-muted-strong">{formatDateTime(item.createdAt)} · Chi tiêu {formatVnd(item.spending)}</p>
          </li>)}
        </ul> : <p className="mt-4 text-sm text-muted-strong">Chưa có thay đổi hạng.</p>}
      </section>
    </div>
  );
}
