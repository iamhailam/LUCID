import crypto from 'node:crypto';

/** Escape SQL LIKE/ILIKE wildcard characters using backslash escape. */
export function escapeLike(value) {
  return String(value ?? '').replace(/[\\%_]/g, '\\$&');
}

/** Exact BIGINT string comparator (ascending) without JS Number precision loss. */
export function compareBigIntAsc(a, b) {
  const ba = BigInt(a);
  const bb = BigInt(b);
  return ba < bb ? -1 : ba > bb ? 1 : 0;
}

/** Format YYYYMMDD in Asia/Ho_Chi_Minh timezone. */
export function getHoChiMinhYmd(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}${m}${d}`;
}

/** Cryptographically random document code using Asia/Ho_Chi_Minh date. */
export function generateDocCode(prefix) {
  const ymd = getHoChiMinhYmd();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${ymd}-${rand}`;
}
