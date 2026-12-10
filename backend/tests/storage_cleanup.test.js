import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn(), connect: vi.fn(), remove: vi.fn() }));
vi.mock('../src/config/db.js', () => ({ pool: { connect: mocks.connect } }));
vi.mock('../src/services/storage.service.js', () => ({ removeLocalImageIfOwned: mocks.remove }));
import { queueStorageCleanup, runStorageCleanup } from '../src/services/storageCleanup.service.js';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.connect.mockResolvedValue({ query: mocks.query, release: mocks.release });
  mocks.query.mockResolvedValue({ rows: [], rowCount: 0 });
  mocks.remove.mockResolvedValue(true);
});

describe('storage cleanup durable journal', () => {
  it('reopens a previously completed intent when the final gallery reference is removed', async () => {
    const url = 'https://images.example.test/products/owned.webp';
    await queueStorageCleanup({ query: mocks.query }, url);
    expect(mocks.query).toHaveBeenCalledWith(expect.stringMatching(/ON CONFLICT.*completed_at=NULL.*attempts=0/), [url]);
  });

  it('does not delete an object that another gallery still references, and retires the candidate', async () => {
    mocks.query.mockImplementation(async (sql) => {
      if (sql.startsWith('SELECT * FROM storage_cleanup_jobs')) return { rows: [{ cleanup_id: '1', image_url: 'shared' }] };
      if (sql.startsWith('SELECT 1 FROM product_images')) return { rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    expect(await runStorageCleanup()).toEqual({ completed: 0, failed: 0 });
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.query).toHaveBeenCalledWith(expect.stringMatching(/SET completed_at=NOW\(\)/), ['1']);
    expect(mocks.query).toHaveBeenCalledWith('COMMIT');
    expect(mocks.release).toHaveBeenCalledOnce();
  });

  it('keeps failed or unowned objects retriable while continuing to another job in the same batch', async () => {
    mocks.query.mockImplementation(async (sql) => sql.startsWith('SELECT * FROM storage_cleanup_jobs')
      ? { rows: [{ cleanup_id: '1', image_url: 'unowned' }, { cleanup_id: '2', image_url: 'owned' }] }
      : { rows: [], rowCount: 0 });
    mocks.remove.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await runStorageCleanup()).toEqual({ completed: 1, failed: 1 });
    expect(mocks.remove.mock.calls).toEqual([['unowned'], ['owned']]);
    expect(mocks.query).toHaveBeenCalledWith(expect.stringMatching(/SET attempts=attempts\+1/), ['1']);
    expect(mocks.query).toHaveBeenCalledWith(expect.stringMatching(/SET completed_at=NOW\(\), attempts=attempts\+1/), ['2']);
    expect(mocks.query).toHaveBeenCalledWith('COMMIT');
  });

  it('rolls back a failed journal transaction and always releases its database connection', async () => {
    mocks.query.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(runStorageCleanup()).rejects.toThrow('database unavailable');
    expect(mocks.query).toHaveBeenCalledWith('ROLLBACK');
    expect(mocks.release).toHaveBeenCalledOnce();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('rejects unbounded cleanup batch sizes before opening a database connection', async () => {
    for (const limit of [0, -1, 501, 1.5]) await expect(runStorageCleanup({ limit })).rejects.toThrow('Invalid cleanup batch size');
    expect(mocks.connect).not.toHaveBeenCalled();
  });
});
