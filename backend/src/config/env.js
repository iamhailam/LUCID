import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(backendRoot, '.env'), quiet: true });

function parseIntOrDefault(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

const isTest = process.env.NODE_ENV === 'test';

export const env = {
  backendRoot,
  nodeEnv: process.env.NODE_ENV || 'development',
  isTest,
  isProduction: process.env.NODE_ENV === 'production',
  port: parseIntOrDefault(process.env.PORT, 4000),
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  db: {
    host: isTest ? process.env.TEST_DB_HOST || 'localhost' : process.env.DB_HOST || 'localhost',
    port: parseIntOrDefault(isTest ? process.env.TEST_DB_PORT : process.env.DB_PORT, 5432),
    database: isTest
      ? process.env.TEST_DB_NAME || 'lucid_test'
      : process.env.DB_NAME || 'lucid_dev',
    user: isTest
      ? process.env.TEST_DB_APP_USER || process.env.TEST_DB_USER || 'postgres'
      : process.env.DB_APP_USER || process.env.DB_USER || 'postgres',
    password: isTest
      ? process.env.TEST_DB_APP_PASSWORD || process.env.TEST_DB_PASSWORD || ''
      : process.env.DB_APP_PASSWORD || process.env.DB_PASSWORD || '',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    max: parseIntOrDefault(process.env.DB_POOL_MAX, 15),
    idleTimeoutMillis: parseIntOrDefault(process.env.DB_IDLE_TIMEOUT_MS, 30000),
    connectionTimeoutMillis: parseIntOrDefault(process.env.DB_CONNECTION_TIMEOUT_MS, 5000),
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'dev_fallback_access_secret_replace_in_env_32chars',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_fallback_refresh_secret_replace_in_env_32chars',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '30m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  storage: {
    driver: process.env.STORAGE_DRIVER || 'local',
    maxSizeBytes: parseIntOrDefault(process.env.UPLOAD_MAX_SIZE_MB, 5) * 1024 * 1024,
    uploadDir: path.join(backendRoot, 'uploads'),
  },
};
