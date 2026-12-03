export function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function dateRangeError(from, to) {
  if ((from && !isCalendarDate(from)) || (to && !isCalendarDate(to))) {
    return 'Ngày phải tồn tại thực tế và có định dạng YYYY-MM-DD.';
  }
  if (from && to && from > to) return 'Ngày bắt đầu không được lớn hơn ngày kết thúc.';
  return null;
}
