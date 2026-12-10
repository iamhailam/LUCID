import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { getMigrationDbConfig } from './migrate.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const TABLE_POLICY = Object.freeze({
  PRESERVE_ACCOUNT_DATA: ['users', 'roles', 'user_roles', 'addresses'],
  PRESERVE_SYSTEM_DATA: ['schema_migrations', 'storage_cleanup_jobs'],
  RESEED_REFERENCE_DATA: ['brands', 'categories', 'colors', 'sizes', 'suppliers'],
  NEW_MEMBERSHIP_DATA: ['membership_tiers', 'customer_memberships', 'membership_history'],
  RESET_BUSINESS_DATA: ['products', 'product_variants', 'product_images', 'wishlists', 'inventory',
    'promotions', 'promotion_products', 'vouchers', 'promotion_gifts', 'user_saved_vouchers',
    'carts', 'cart_items', 'orders', 'order_items', 'order_status_history', 'payments',
    'promotion_usages', 'returns', 'return_items', 'refunds', 'reviews', 'return_status_history',
    'stock_receipts', 'stock_receipt_items', 'stock_issues', 'stock_issue_items', 'stock_checks',
    'stock_check_items', 'stock_movements', 'catalog_sources', 'product_provenance', 'image_provenance'],
});

export function quoteIdentifier(name) {
  return `"${String(name).replaceAll('"', '""')}"`;
}

export function classifyTables(tables) {
  return tables.map((table) => ({ table, classification:
    Object.entries(TABLE_POLICY).find(([, names]) => names.includes(table))?.[0] || 'UNCLASSIFIED' }));
}

export function assertSafeLocalTarget(identity, expectedDatabase) {
  if (!expectedDatabase || identity.database !== expectedDatabase ||
      !/^lucid_(?:test|dev|staging|restore_[a-z0-9_]+)$/.test(expectedDatabase) ||
      !['127.0.0.1', '::1'].includes(identity.server_address) || process.env.VERCEL ||
      process.env.NODE_ENV === 'production') {
    throw new Error('RESET_TARGET_REFUSED: execution requires an explicit matching isolated local LUCID database. Production reset is not supported by this command.');
  }
}

export function assertOutsideRepository(outputPath) {
  const absolute = path.resolve(outputPath);
  // Resolve the nearest existing ancestor to catch Windows junctions and symlinks,
  // including a non-existing output nested below a redirected parent.
  let ancestor = absolute;
  const tail = [];
  while (!existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) throw new Error('PRIVATE_OUTPUT_REQUIRED: cannot resolve output parent.');
    tail.unshift(path.basename(ancestor));
    ancestor = parent;
  }
  const canonical = path.join(realpathSync(ancestor), ...tail);
  const relative = path.relative(realpathSync(repoRoot), canonical);
  if (!relative || (!relative.startsWith(`..${path.sep}`) && relative !== '..') && !path.isAbsolute(relative)) {
    throw new Error('PRIVATE_OUTPUT_REQUIRED: backups and audit reports must be outside the repository.');
  }
  return absolute;
}

async function identity(client) {
  return (await client.query(`SELECT current_database() AS database,
    host(inet_server_addr()) AS server_address, current_setting('server_version') AS server_version`)).rows[0];
}

async function accountFingerprints(client, tables) {
  const result = {};
  for (const table of TABLE_POLICY.PRESERVE_ACCOUNT_DATA.filter((t) => tables.includes(t))) {
    // Hash ordered rows inside the process; never include PII or password hashes in output.
    const rows = (await client.query(`SELECT row_to_json(t)::text AS row FROM public.${quoteIdentifier(table)} t ORDER BY row_to_json(t)::text`)).rows;
    const hash = crypto.createHash('sha256');
    for (const row of rows) hash.update(row.row).update('\n');
    result[table] = { count: rows.length, sha256: hash.digest('hex') };
  }
  return result;
}

async function tableFingerprint(client, table) {
  const hash = crypto.createHash('sha256');
  const rows = (await client.query(`SELECT row_to_json(t)::text AS row FROM public.${quoteIdentifier(table)} t ORDER BY row_to_json(t)::text`)).rows;
  for (const row of rows) hash.update(row.row).update('\n');
  return hash.digest('hex');
}

export async function auditDatabase(client) {
  const target = await identity(client);
  const tables = (await client.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`)).rows.map((r) => r.tablename);
  const classified = classifyTables(tables);
  for (const entry of classified) {
    entry.count = (await client.query(`SELECT count(*)::text AS count FROM public.${quoteIdentifier(entry.table)}`)).rows[0].count;
    entry.sha256 = await tableFingerprint(client, entry.table);
  }
  const foreignKeys = (await client.query(`SELECT conname AS name, conrelid::regclass::text AS child,
    confrelid::regclass::text AS parent, convalidated AS validated, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace ORDER BY conname`)).rows;
  const objects = (await client.query(`SELECT
    (SELECT count(*) FROM pg_tables WHERE schemaname='public')::int AS tables,
    (SELECT count(*) FROM pg_views WHERE schemaname='public')::int AS views,
    (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f')::int AS functions,
    (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='p')::int AS procedures,
    (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace))::int AS triggers,
    (SELECT count(*) FROM pg_indexes WHERE schemaname='public')::int AS indexes,
    (SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace)::int AS constraints`)).rows[0];
  const invalidConstraints = (await client.query(`SELECT conname FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated`)).rows;
  const inventoryViolations = tables.includes('inventory') ? (await client.query(`SELECT count(*)::int AS count FROM inventory WHERE quantity_on_hand < 0 OR quantity_reserved < 0 OR quantity_reserved > quantity_on_hand`)).rows[0].count : null;
  const activeOrders = tables.includes('orders') ? (await client.query(`SELECT status, count(*)::text AS count FROM orders GROUP BY status ORDER BY status`)).rows : [];
  return { generated_at: new Date().toISOString(), target, objects, tables: classified, foreign_keys: foreignKeys,
    account_fingerprints: await accountFingerprints(client, tables), invalid_constraints: invalidConstraints,
    inventory_violations: inventoryViolations, order_status_counts: activeOrders,
    migrations: tables.includes('schema_migrations') ? (await client.query('SELECT version, checksum FROM schema_migrations ORDER BY version')).rows : [],
    roles: (await client.query('SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin FROM pg_roles WHERE rolname LIKE \'lucid%\' ORDER BY rolname')).rows };
}

export function buildResetPlan(audit) {
  const unknown = audit.tables.filter((t) => t.classification === 'UNCLASSIFIED');
  if (unknown.length) throw new Error(`UNCLASSIFIED_TABLES: ${unknown.map((t) => t.table).join(', ')}`);
  const preserved = audit.tables.filter((t) => t.classification.startsWith('PRESERVE_') || t.table === 'membership_tiers');
  const reset = audit.tables.filter((t) => !preserved.includes(t));
  const resetNames = new Set(reset.map((t) => t.table));
  const unsafeDependencies = audit.foreign_keys.filter((fk) => resetNames.has(fk.parent.replace(/^public\./, '')) && !resetNames.has(fk.child.replace(/^public\./, '')));
  if (unsafeDependencies.length) throw new Error('PRESERVED_FOREIGN_KEY_DEPENDENCY: reset would affect preserved data.');
  return { target: audit.target, dry_run: true, preserved, reset, rows_to_remove: reset.reduce((n, t) => n + BigInt(t.count), 0n).toString(),
    sql: reset.length ? `TRUNCATE TABLE ${reset.map((t) => `public.${quoteIdentifier(t.table)}`).join(', ')} CONTINUE IDENTITY RESTRICT` : null,
    production_supported: false, rollback: 'ROLLBACK before commit; restore the independently verified backup after commit. Retain old image storage for rollback.' };
}

export async function resetDatabase(client, { execute = false, expectedDatabase, backupProof } = {}) {
  await client.query(execute ? 'BEGIN ISOLATION LEVEL SERIALIZABLE' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='60s'");
    const before = await auditDatabase(client);
    const plan = buildResetPlan(before);
    if (!execute) { await client.query('ROLLBACK'); return plan; }
    assertSafeLocalTarget(before.target, expectedDatabase);
    if (!backupProof?.restore_verified ||
        ![backupProof.source_database, backupProof.restored_database].includes(before.target.database)) {
      throw new Error('VERIFIED_BACKUP_REQUIRED: supply a successful matching independent restore rehearsal report.');
    }
    const backupState = backupProof.source;
    if (!backupState || JSON.stringify(backupState.account_fingerprints) !== JSON.stringify(before.account_fingerprints) ||
        JSON.stringify(backupState.migrations) !== JSON.stringify(before.migrations) ||
        JSON.stringify(backupState.tables.map(({ table, count, sha256 }) => ({ table, count, sha256 }))) !==
          JSON.stringify(before.tables.map(({ table, count, sha256 }) => ({ table, count, sha256 })))) {
      throw new Error('STALE_BACKUP_REFUSED: database contents changed after the verified backup; take a fresh backup and restore proof.');
    }
    assertOutsideRepository(backupProof.backup_path);
    const backupBytes = await fs.readFile(backupProof.backup_path);
    if (crypto.createHash('sha256').update(backupBytes).digest('hex') !== backupProof.backup_sha256) {
      throw new Error('BACKUP_CHECKSUM_MISMATCH');
    }
    // Lock accounts too: the before/after comparison must not race profile writes.
    for (const table of plan.preserved) await client.query(`LOCK TABLE public.${quoteIdentifier(table.table)} IN SHARE MODE`);
    const lockedFingerprints = await accountFingerprints(client, before.tables.map((t) => t.table));
    if (plan.sql) await client.query(plan.sql);
    if (before.tables.some((t) => t.table === 'customer_memberships')) {
      await client.query(`SELECT fn_refresh_membership(ur.user_id, 'BUSINESS_RESET')
        FROM user_roles ur JOIN roles r ON r.role_id=ur.role_id WHERE r.role_code='CUSTOMER' ORDER BY ur.user_id`);
    }
    const after = await auditDatabase(client);
    if (JSON.stringify(lockedFingerprints) !== JSON.stringify(after.account_fingerprints)) throw new Error('ACCOUNT_PRESERVATION_FAILED');
    if (after.invalid_constraints.length || after.inventory_violations) throw new Error('POST_RESET_INTEGRITY_FAILED');
    await client.query('COMMIT');
    return { ...plan, dry_run: false, committed: true, account_preservation: true, before: before.account_fingerprints, after: after.account_fingerprints };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}

export async function connectSafetyClient(target = 'dev') {
  if (!['dev', 'test'].includes(target)) throw new Error('Invalid target; use dev or test.');
  const client = new pg.Client(getMigrationDbConfig(target));
  await client.connect();
  return client;
}

export async function writePrivateJson(outputPath, data) {
  const absolute = assertOutsideRepository(outputPath);
  await fs.mkdir(path.dirname(absolute), { recursive: true });
  assertOutsideRepository(absolute);
  await fs.writeFile(absolute, JSON.stringify(data, null, 2), { mode: 0o600, flag: 'wx' });
  await protectPrivateFile(absolute);
  return absolute;
}

export async function protectPrivateFile(filePath) {
  if (process.platform !== 'win32') { await fs.chmod(filePath, 0o600); return; }
  // Unix mode bits do not restrict NTFS ACLs. Give only the current Windows user access.
  await new Promise((resolve, reject) => {
    const script = "$ErrorActionPreference='Stop'; $taskAcl=Get-Acl -LiteralPath $env:LUCID_PRIVATE_FILE; $taskAcl.SetAccessRuleProtection($true,$false); $taskSid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User; $taskRule=New-Object System.Security.AccessControl.FileSystemAccessRule($taskSid,'FullControl','Allow'); $taskAcl.SetAccessRule($taskRule); Set-Acl -LiteralPath $env:LUCID_PRIVATE_FILE -AclObject $taskAcl";
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      env: { ...process.env, LUCID_PRIVATE_FILE: path.resolve(filePath) }, windowsHide: true, shell: false, stdio: 'ignore',
    });
    child.on('error', () => reject(new Error('PRIVATE_FILE_ACL_FAILED')));
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error('PRIVATE_FILE_ACL_FAILED')));
  });
}

export async function runPgTool(executable, args, config) {
  // No shell or credential-bearing argv. Restrict caller to trusted PostgreSQL executables.
  const connection = config.connectionString ? new URL(config.connectionString) : null;
  const childEnv = { ...process.env,
    PGHOST: connection?.hostname || config.host,
    PGPORT: String(connection?.port || config.port || 5432),
    PGDATABASE: connection ? decodeURIComponent(connection.pathname.slice(1)) : config.database,
    PGUSER: connection ? decodeURIComponent(connection.username) : config.user,
    PGPASSWORD: connection ? decodeURIComponent(connection.password) : config.password,
    PGSSLMODE: config.ssl ? 'verify-full' : 'disable' };
  if (config.ssl?.ca) {
    if (!process.env.PGSSLROOTCERT) throw new Error('PGSSLROOTCERT_REQUIRED: PostgreSQL tools require a protected CA file for TLS verification.');
    childEnv.PGSSLROOTCERT = process.env.PGSSLROOTCERT;
  }
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { env: childEnv, shell: false, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    // Never forward raw tool errors: they can contain private connection details.
    child.stderr.resume();
    child.on('error', () => reject(new Error('PG_TOOL_START_FAILED: check --pg-bin installation.')));
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`PG_TOOL_FAILED: exit ${code}; inspect the protected database locally.`)));
  });
}
