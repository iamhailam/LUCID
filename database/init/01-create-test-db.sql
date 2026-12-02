-- Tạo cơ sở dữ liệu kiểm thử tách biệt (lucid_test) khi khởi tạo container Docker lần đầu.
-- Tuyệt đối không chạy automated tests vào lucid_dev hoặc production.
SELECT 'CREATE DATABASE lucid_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lucid_test')\gexec
