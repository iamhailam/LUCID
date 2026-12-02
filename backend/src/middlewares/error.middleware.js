export function notFoundMiddleware(_req, res) {
  res.status(404).json({
    code: 'NOT_FOUND',
    message: 'Đường dẫn API không tồn tại.',
  });
}

export function errorMiddleware(err, _req, res, _next) {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      code: 'INVALID_JSON',
      message: 'Nội dung JSON gửi lên không hợp lệ.',
    });
  }

  const statusCode = err?.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500;
  const code = err?.code && statusCode < 500 ? err.code : 'INTERNAL_SERVER_ERROR';
  const message =
    statusCode < 500 && err?.message ? err.message : 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại.';

  return res.status(statusCode).json({ code, message });
}
