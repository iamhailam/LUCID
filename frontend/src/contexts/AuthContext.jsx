import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setCsrfToken, restoreSession } from '../services/apiClient.js';

const AuthContext = createContext(null);
const STAFF_ROLES = ['ADMIN', 'WAREHOUSE_STAFF', 'ORDER_STAFF', 'PROMOTION_STAFF'];

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const me = await restoreSession();
      setUser(me);
      return me;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email, password) => {
    const data = await api.post('/auth/login', { email, password });
    if (data?.csrfToken) setCsrfToken(data.csrfToken);
    setUser(data.user || data);
    return data.user || data;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await api.post('/auth/register', payload);
    if (data?.csrfToken) setCsrfToken(data.csrfToken);
    setUser(data.user || data);
    return data.user || data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // Clear local session state even if server tokens already expired
    } finally {
      setCsrfToken(null);
      setUser(null);
    }
  }, []);

  const roles = useMemo(() => user?.roles || [], [user]);
  const hasRole = useCallback((...allowed) => roles.some((r) => allowed.includes(r)), [roles]);
  const isStaff = useMemo(() => roles.some((r) => STAFF_ROLES.includes(r)), [roles]);
  const isCustomer = useMemo(() => roles.includes('CUSTOMER'), [roles]);

  const value = useMemo(
    () => ({
      user,
      roles,
      loading,
      isAuthenticated: Boolean(user),
      isStaff,
      isCustomer,
      hasRole,
      login,
      register,
      logout,
      refreshUser,
    }),
    [user, roles, loading, isStaff, isCustomer, hasRole, login, register, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
