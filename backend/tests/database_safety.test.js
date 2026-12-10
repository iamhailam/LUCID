import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import pg from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getMigrationDbConfig } from '../src/db/migrate.js';
import { assertSafeLocalTarget, assertOutsideRepository, classifyTables, buildResetPlan,
  auditDatabase, resetDatabase, quoteIdentifier } from '../src/db/safety.js';

describe('database reset safeguards', () => {
  test('requires exact expected database and local non-production identity', () => {
    expect(() => assertSafeLocalTarget({ database: 'lucid_dev', server_address: '127.0.0.1' }, 'lucid_dev')).not.toThrow();
    for (const [database, address, expected] of [['postgres', '127.0.0.1', 'postgres'], ['lucid_dev', '10.0.0.1', 'lucid_dev'], ['lucid_test', '::1', 'lucid_dev']]) {
      expect(() => assertSafeLocalTarget({ database, server_address: address }, expected)).toThrow('RESET_TARGET_REFUSED');
    }
    expect(() => assertSafeLocalTarget({ database: 'lucid_dev', server_address: '::1' })).toThrow('RESET_TARGET_REFUSED');
  });
  test('rejects repository backup locations and unclassified tables', () => {
    expect(() => assertOutsideRepository(path.resolve('private.dump'))).toThrow('PRIVATE_OUTPUT_REQUIRED');
    expect(assertOutsideRepository(path.join(os.tmpdir(), 'lucid-private.dump'))).toContain('lucid-private.dump');
    expect(() => buildResetPlan({ tables: classifyTables(['users', 'future_table']), foreign_keys: [] })).toThrow('UNCLASSIFIED_TABLES');
  });
  test('refuses reset references from preserved tables', () => {
    expect(() => buildResetPlan({ tables: classifyTables(['users', 'products']), foreign_keys: [{ parent: 'products', child: 'users' }] })).toThrow('PRESERVED_FOREIGN_KEY_DEPENDENCY');
  });
  test('rejects an outside junction resolving back into the repository', async () => {
    const link = path.join(os.tmpdir(), `lucid-output-${crypto.randomUUID()}`);
    await fs.symlink(process.cwd(), link, process.platform === 'win32' ? 'junction' : 'dir');
    try { expect(() => assertOutsideRepository(path.join(link, 'nested', 'backup.dump'))).toThrow('PRIVATE_OUTPUT_REQUIRED'); }
    finally { await fs.unlink(link); }
  });
});

describe('isolated real PostgreSQL reset transaction', () => {
  let client;
  let database;
  let proof;
  let proofPath;
  beforeAll(async () => {
    const config = getMigrationDbConfig('test');
    const admin = new pg.Client(config);
    await admin.connect();
    database = `lucid_restore_safety_${crypto.randomBytes(6).toString('hex')}`;
    await admin.query(`CREATE DATABASE ${quoteIdentifier(database)} TEMPLATE template0`);
    await admin.end();
    client = new pg.Client({ ...config, database });
    await client.connect();
    await client.query(`CREATE TABLE users (user_id bigint PRIMARY KEY, password_hash text, email text);
      CREATE TABLE roles (role_id bigint PRIMARY KEY);
      CREATE TABLE user_roles (user_id bigint REFERENCES users, role_id bigint REFERENCES roles);
      CREATE TABLE addresses (address_id bigint PRIMARY KEY, user_id bigint REFERENCES users);
      CREATE TABLE schema_migrations (version text, checksum text);
      CREATE TABLE products (product_id bigint PRIMARY KEY);
      INSERT INTO users VALUES (1, 'test-only-hash', 'test@example.invalid');
      INSERT INTO roles VALUES (1); INSERT INTO user_roles VALUES (1, 1); INSERT INTO addresses VALUES (1, 1);
      INSERT INTO schema_migrations VALUES ('test', 'test'); INSERT INTO products VALUES (1);`);
    proofPath = path.join(os.tmpdir(), `${database}.dump`);
    await fs.writeFile(proofPath, 'test backup checksum guard');
    proof = { restore_verified: true, source_database: database, backup_path: proofPath,
      backup_sha256: crypto.createHash('sha256').update('test backup checksum guard').digest('hex'), source: await auditDatabase(client) };
  });
  afterAll(async () => {
    if (client) await client.end();
    if (proofPath) await fs.unlink(proofPath);
    // Keep the unique isolated database for inspection; no DROP DATABASE in reset tooling.
  });
  test('dry-run reports exact deletion count without changing accounts or products', async () => {
    const before = await auditDatabase(client);
    const plan = await resetDatabase(client);
    expect(plan.dry_run).toBe(true);
    expect(plan.rows_to_remove).toBe('1');
    expect(plan.sql).not.toMatch(/CASCADE|RESTART IDENTITY/);
    const after = await auditDatabase(client);
    expect(after.tables).toEqual(before.tables);
    expect(after.account_fingerprints).toEqual(before.account_fingerprints);
  });
  test('missing proof and tampered backup fail with no partial reset', async () => {
    await expect(resetDatabase(client, { execute: true, expectedDatabase: database })).rejects.toThrow('VERIFIED_BACKUP_REQUIRED');
    await expect(resetDatabase(client, { execute: true, expectedDatabase: database, backupProof: { ...proof, backup_sha256: 'wrong' } })).rejects.toThrow('BACKUP_CHECKSUM_MISMATCH');
    expect((await client.query('SELECT count(*)::int AS n FROM products')).rows[0].n).toBe(1);
  });
  test('refuses a stale backup when account or business contents have changed', async () => {
    await client.query("UPDATE users SET email='changed@example.invalid' WHERE user_id=1");
    await expect(resetDatabase(client, { execute: true, expectedDatabase: database, backupProof: proof })).rejects.toThrow('STALE_BACKUP_REFUSED');
    await client.query("UPDATE users SET email='test@example.invalid' WHERE user_id=1");
    await client.query('UPDATE products SET product_id=2 WHERE product_id=1');
    await expect(resetDatabase(client, { execute: true, expectedDatabase: database, backupProof: proof })).rejects.toThrow('STALE_BACKUP_REFUSED');
    await client.query('UPDATE products SET product_id=1 WHERE product_id=2');
  });
  test('explicit isolated execution preserves full account contents and migration history', async () => {
    const report = await resetDatabase(client, { execute: true, expectedDatabase: database, backupProof: proof });
    expect(report.committed).toBe(true);
    expect(report.before).toEqual(report.after);
    expect((await client.query('SELECT count(*)::int AS n FROM products')).rows[0].n).toBe(0);
    expect((await client.query('SELECT count(*)::int AS n FROM schema_migrations')).rows[0].n).toBe(1);
  });
});
