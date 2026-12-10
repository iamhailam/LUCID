import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { getMigrationDbConfig } from './migrate.js';
import { auditDatabase, resetDatabase, connectSafetyClient, writePrivateJson, assertOutsideRepository,
  assertSafeLocalTarget, quoteIdentifier, runPgTool, protectPrivateFile } from './safety.js';

const command = process.argv[2] || 'audit';
const args = Object.fromEntries(process.argv.slice(3).filter((v) => v.startsWith('--')).map((v) => {
  const index = v.indexOf('=');
  return index < 0 ? [v.slice(2), true] : [v.slice(2, index), v.slice(index + 1)];
}));
const target = args.target || 'dev';
const tool = (name) => path.join(args['pg-bin'] || '', process.platform === 'win32' ? `${name}.exe` : name);

async function main() {
  if (!['audit', 'reset', 'backup', 'rehearse'].includes(command)) throw new Error('Use audit, reset, backup, or rehearse.');
  const client = await connectSafetyClient(target);
  try {
    if (command === 'reset') {
      const backupProof = args.proof ? JSON.parse(await fs.readFile(args.proof, 'utf8')) : undefined;
      const report = await resetDatabase(client, { execute: args.execute === true, expectedDatabase: args['expected-database'], backupProof });
      if (args.out) await writePrivateJson(args.out, report);
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    if (command === 'audit') {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const report = await auditDatabase(client);
      await client.query('ROLLBACK');
      if (args.out) await writePrivateJson(args.out, report);
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    if (!args.out) throw new Error('--out outside repository is required.');
    const out = assertOutsideRepository(args.out);
    if (command === 'backup') {
      await fs.mkdir(path.dirname(out), { recursive: true });
      assertOutsideRepository(out);
      const handle = await fs.open(out, 'wx', 0o600);
      await handle.close();
      await protectPrivateFile(out);
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      try {
        const source = await auditDatabase(client);
        const snapshot = (await client.query('SELECT pg_export_snapshot() AS snapshot')).rows[0].snapshot;
        await runPgTool(tool('pg_dump'), ['--format=custom', '--no-owner', '--no-acl', `--snapshot=${snapshot}`, `--file=${out}`], getMigrationDbConfig(target));
        await client.query('COMMIT');
        const backup_sha256 = crypto.createHash('sha256').update(await fs.readFile(out)).digest('hex');
        const reportPath = await writePrivateJson(`${out}.json`, { backup_path: out, backup_sha256, source_database: source.target.database,
          restore_verified: false, source });
        console.log(JSON.stringify({ backup_path: out, report_path: reportPath, restore_verified: false }));
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      return;
    }
    if (!args.backup) throw new Error('--backup=<backup.dump.json> required.');
    const proof = JSON.parse(await fs.readFile(args.backup, 'utf8'));
    assertOutsideRepository(proof.backup_path);
    const sha256 = crypto.createHash('sha256').update(await fs.readFile(proof.backup_path)).digest('hex');
    if (sha256 !== proof.backup_sha256) throw new Error('BACKUP_CHECKSUM_MISMATCH');
    const config = getMigrationDbConfig(target);
    if (config.connectionString || !['localhost', '127.0.0.1', '::1'].includes(config.host)) throw new Error('RESTORE_REQUIRES_LOCAL_ADMIN_CONNECTION');
    const database = `lucid_restore_${crypto.randomBytes(8).toString('hex')}`;
    await client.query(`CREATE DATABASE ${quoteIdentifier(database)} TEMPLATE template0`);
    const restoreConfig = { ...config, database };
    await runPgTool(tool('pg_restore'), ['--exit-on-error', '--no-owner', '--no-acl', `--dbname=${database}`, proof.backup_path], restoreConfig);
    const restoredClient = new pg.Client(restoreConfig);
    await restoredClient.connect();
    try {
      await restoredClient.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const restored = await auditDatabase(restoredClient);
      assertSafeLocalTarget(restored.target, database);
      const counts = (audit) => audit.tables.map(({ table, count, sha256 }) => ({ table, count, sha256 }));
      if (JSON.stringify(counts(proof.source)) !== JSON.stringify(counts(restored)) ||
          JSON.stringify(proof.source.account_fingerprints) !== JSON.stringify(restored.account_fingerprints) ||
          JSON.stringify(proof.source.migrations) !== JSON.stringify(restored.migrations) ||
          JSON.stringify(proof.source.objects) !== JSON.stringify(restored.objects) || restored.invalid_constraints.length || restored.inventory_violations) {
        throw new Error('RESTORE_VERIFICATION_FAILED');
      }
      await restoredClient.query('ROLLBACK');
      await writePrivateJson(out, { ...proof, restore_verified: true, restored_database: database,
        verified_at: new Date().toISOString(), restored });
      console.log(JSON.stringify({ restore_verified: true, restored_database: database, report_path: out }));
      // Keep the independent database for inspection; cleanup must be explicit.
    } finally { await restoredClient.end(); }
  } finally { await client.end(); }
}

main().catch((error) => {
  // pg error details can contain SQL or credentials. Only emit controlled errors and codes.
  const safe = /^[A-Z_]+(?::|$)/.test(error.message) || error.message.startsWith('--') || error.message.startsWith('Use ');
  console.error(safe ? error.message : `DB_SAFETY_FAILED: ${error.code || 'check configuration and permissions'}`);
  process.exitCode = 1;
});
