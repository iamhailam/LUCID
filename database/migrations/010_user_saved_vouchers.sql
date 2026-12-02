-- ==============================================================================
-- LUCID Migration 010: Kho Voucher đã lưu của Khách hàng (user_saved_vouchers)
-- Cho phép khách hàng lưu mã voucher vào tài khoản và chọn trực tiếp từ combobox
-- khi thanh toán (Checkout).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS user_saved_vouchers (
  user_id    BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  voucher_id BIGINT NOT NULL REFERENCES vouchers(voucher_id) ON DELETE CASCADE,
  saved_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, voucher_id)
);

CREATE INDEX IF NOT EXISTS idx_user_saved_vouchers_voucher_id
  ON user_saved_vouchers (voucher_id);
