import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, restoreSession, setCsrfToken } from '../src/services/apiClient.js';

const json = (data, status=200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type':'application/json' } });
afterEach(() => { vi.unstubAllGlobals(); setCsrfToken(null); });
describe('T32 session restoration', () => {
  it('restores an expired session without exposing a guest state', async () => {
    setCsrfToken('csrf'); const user={ userId:'1', roles:['ADMIN'] };
    const f=vi.fn().mockResolvedValueOnce(json({authenticated:false})).mockResolvedValueOnce(json({csrfToken:'new'})).mockResolvedValueOnce(json({authenticated:true,user}));
    vi.stubGlobal('fetch', f);
    expect(await restoreSession()).toEqual(user);
    expect(f.mock.calls[1][1].headers['X-CSRF-Token']).toBe('csrf');
  });
  it('does not refresh visitors or an active session', async () => {
    const f=vi.fn().mockResolvedValue(json({authenticated:false})); vi.stubGlobal('fetch', f);
    expect(await restoreSession()).toBe(null); expect(f).toHaveBeenCalledTimes(1);
  });
  it('coalesces concurrent 401 responses and retries each request once', async () => {
    setCsrfToken('csrf'); let refreshed=false; let refreshes=0;
    vi.stubGlobal('fetch',vi.fn(async url => {
      if(url.endsWith('/auth/refresh')) { refreshes++; await new Promise(resolve => setTimeout(resolve,10)); refreshed=true; return json({csrfToken:'new'}); }
      return refreshed ? json({ok:true}) : json({code:'INVALID_TOKEN'},401);
    }));
    expect(await Promise.all([api.get('/users/me'),api.get('/cart'),api.get('/orders')])).toEqual([{ok:true},{ok:true},{ok:true}]);
    expect(refreshes).toBe(1);
  });
  it('stops after failed refresh when both tokens expire', async () => {
    setCsrfToken('csrf'); const f=vi.fn().mockResolvedValueOnce(json({authenticated:false})).mockResolvedValueOnce(json({},401));vi.stubGlobal('fetch',f);
    expect(await restoreSession()).toBe(null);expect(f).toHaveBeenCalledTimes(2);
  });
});
