import Decimal from 'decimal.js';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export { Decimal };

/** Làm tròn số tiền VND về hàng đơn vị nguyên (ROUND_HALF_UP), xuất chuỗi NUMERIC(15,2) */
export function roundVnd(value) {
  return new Decimal(value || 0).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
}

export function toVndString(value) {
  return roundVnd(value).toFixed(2);
}

/** Giá vốn giữ 4 chữ số thập phân NUMERIC(15,4) */
export function toCostString(value) {
  return new Decimal(value || 0).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
}

/**
 * Phân bổ voucher_discount xuống từng dòng đủ điều kiện theo phương pháp Largest Remainder (DEC-13).
 * Bảo đảm tổng phân bổ === voucherDiscount chính xác 100% (0 đồng sai lệch).
 * @param {Array<{ key: string, eligibleAmount: Decimal }>} lines
 * @param {Decimal} voucherDiscount
 * @returns {Map<string, Decimal>}
 */
export function allocateVoucherLargestRemainder(lines, voucherDiscount) {
  const result = new Map();
  const totalDiscount = roundVnd(voucherDiscount);
  if (totalDiscount.lte(0) || lines.length === 0) {
    for (const line of lines) result.set(line.key, new Decimal(0));
    return result;
  }

  const eligibleLines = lines.filter((l) => l.eligibleAmount.gt(0));
  const sumEligible = eligibleLines.reduce((acc, l) => acc.plus(l.eligibleAmount), new Decimal(0));
  if (sumEligible.lte(0)) {
    for (const line of lines) result.set(line.key, new Decimal(0));
    return result;
  }

  const cappedDiscount = Decimal.min(totalDiscount, sumEligible);
  const shares = eligibleLines.map((line) => {
    const exact = cappedDiscount.times(line.eligibleAmount).div(sumEligible);
    const floored = exact.floor();
    const remainder = exact.minus(floored);
    return { key: line.key, floored, remainder };
  });

  let allocatedSum = shares.reduce((acc, s) => acc.plus(s.floored), new Decimal(0));
  let leftover = cappedDiscount.minus(allocatedSum).toNumber();

  // Sắp xếp theo phần thập phân dư giảm dần, tie-break theo key tăng dần (tất định)
  const ordered = [...shares].sort((a, b) => {
    const cmp = b.remainder.comparedTo(a.remainder);
    if (cmp !== 0) return cmp;
    return String(a.key).localeCompare(String(b.key), undefined, { numeric: true });
  });

  for (let i = 0; i < leftover && i < ordered.length; i++) {
    ordered[i].floored = ordered[i].floored.plus(1);
  }

  for (const line of lines) result.set(line.key, new Decimal(0));
  for (const s of shares) result.set(s.key, s.floored);
  return result;
}
