import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/apiClient.js';
import { useAuth } from './AuthContext.jsx';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { isAuthenticated, isCustomer } = useAuth();
  const [cart, setCart] = useState({ items: [], totalItems: 0 });
  const [wishlistIds, setWishlistIds] = useState(new Set());
  const [loadingCart, setLoadingCart] = useState(false);

  const refreshCart = useCallback(async () => {
    if (!isAuthenticated || !isCustomer) {
      setCart({ items: [], totalItems: 0 });
      return null;
    }
    setLoadingCart(true);
    try {
      const data = await api.get('/cart');
      const items = data?.items || [];
      const totalItems = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
      const next = { ...data, items, totalItems };
      setCart(next);
      return next;
    } catch {
      setCart({ items: [], totalItems: 0 });
      return null;
    } finally {
      setLoadingCart(false);
    }
  }, [isAuthenticated, isCustomer]);

  const refreshWishlist = useCallback(async () => {
    if (!isAuthenticated || !isCustomer) {
      setWishlistIds(new Set());
      return;
    }
    try {
      const res = await api.get('/wishlists');
      const ids = new Set((res?.data || []).map((w) => String(w.productId || w.product_id)));
      setWishlistIds(ids);
    } catch {
      setWishlistIds(new Set());
    }
  }, [isAuthenticated, isCustomer]);

  useEffect(() => {
    refreshCart();
    refreshWishlist();
  }, [refreshCart, refreshWishlist]);

  const addToCart = useCallback(
    async (variantId, quantity = 1) => {
      await api.post('/cart/items', { variantId: String(variantId), quantity: Number(quantity) });
      await refreshCart();
    },
    [refreshCart]
  );

  const toggleWishlist = useCallback(
    async (productId) => {
      const key = String(productId);
      if (wishlistIds.has(key)) {
        await api.delete(`/wishlists/${key}`);
        setWishlistIds((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
        return false;
      }
      await api.post('/wishlists', { productId: key });
      setWishlistIds((prev) => new Set(prev).add(key));
      return true;
    },
    [wishlistIds]
  );

  const value = useMemo(
    () => ({
      cart,
      cartCount: cart.totalItems || 0,
      wishlistIds,
      wishlistCount: wishlistIds.size,
      loadingCart,
      refreshCart,
      refreshWishlist,
      addToCart,
      toggleWishlist,
    }),
    [cart, wishlistIds, loadingCart, refreshCart, refreshWishlist, addToCart, toggleWishlist]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
