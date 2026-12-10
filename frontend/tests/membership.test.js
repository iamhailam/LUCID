import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { MembershipSummary } from '../src/components/MembershipSummary.jsx';

const member = {
  tier: { name: 'Bạc', cartSkuLimit: 40, orderValueLimit: '40000000', pendingOrderLimit: 5 },
  spending: '10000000', pendingCount: 4,
  nextTier: { name: 'Vàng', minimumSpend: '30000000', remainingSpend: '20000000' },
};
const render = (props) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(MembershipSummary, props)));

describe('Membership customer limits', () => {
  it('shows server policy values and the distinct SKU count independently of quantity', () => {
    const html = render({ membership: member, skuCount: 40 });
    expect(html).toContain('40/40');
    expect(html).toContain('40.000.000');
    expect(html).toContain('4/5');
    expect(html).not.toContain('role="alert"');
  });

  it('explains a downgraded cart and a full pending queue without removing cart content', () => {
    const html = render({ membership: { ...member, pendingCount: 5 }, skuCount: 41 });
    expect(html).toContain('Giỏ hàng vượt giới hạn');
    expect(html).toContain('Sản phẩm của bạn được giữ nguyên');
    expect(html).toContain('Vui lòng chờ nhân viên xác nhận');
  });

  it('shows remaining qualified spending and the next tier using accessible progress', () => {
    const html = render({ membership: member, detailed: true });
    expect(html).toContain('20.000.000');
    expect(html).toContain('Vàng');
    expect(html).toContain('<progress');
    expect(html).toContain('không gồm phí vận chuyển');
  });

  it('shows the highest-tier state and never invents a policy when data is unavailable', () => {
    expect(render({ membership: { ...member, nextTier: null }, detailed: true })).toContain('Bạn đang ở hạng cao nhất');
    expect(render({ membership: null })).toBe('');
  });
});
