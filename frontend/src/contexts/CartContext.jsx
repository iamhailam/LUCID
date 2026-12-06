import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/apiClient.js';
import { useAuth } from './AuthContext.jsx';

const CartContext = createContext(null);
const EMPTY_CART = { items: [], totalItems: 0 };

export function CartProvider({ children }) {
  const { user, isAuthenticated, isCustomer } = useAuth();
  const userId = user?.userId || user?.user_id || null;
  const [cart, setCart] = useState(EMPTY_CART);
  const [wishlistIds, setWishlistIds] = useState(new Set());
  const [loadingCart, setLoadingCart] = useState(false);
  const [cartError, setCartError] = useState(null);
  const cartSeqRef = useRef(0);
  const wishlistSeqRef = useRef(0);

  const refreshCart = useCallback(async () => {
    const seq = ++cartSeqRef.current;
    if (!isAuthenticated || !isCustomer || !userId) {
      setCart(EMPTY_CART);
      setCartError(null);
      setLoadingCart(false);
      return null;
    }
    setLoadingCart(true);
    setCartError(null);
    try {
      const data = await api.get('/cart');
      if (seq !== cartSeqRef.current) return null;
      const items = data?.items || [];
      const totalItems = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
      const next = { ...data, items, totalItems };
      setCart(next);
      return next;
    } catch (err) {
      if (seq !== cartSeqRef.current) return null;
      setCart(EMPTY_CART);
      setCartError(err?.message || 'Không thể tải giỏ hàng.');
      return null;
    } finally {
      if (seq === cartSeqRef.current) setLoadingCart(false);
    }
  }, [isAuthenticated, isCustomer, userId]);

  const refreshWishlist = useCallback(async () => {
    const seq = ++wishlistSeqRef.current;
    if (!isAuthenticated || !isCustomer || !userId) {
      setWishlistIds(new Set());
      return;
    }
    try {
      const res = await api.get('/wishlists');
      if (seq !== wishlistSeqRef.current) return;
      const ids = new Set((res?.data || []).map((w) => String(w.productId || w.product_id)));
      setWishlistIds(ids);
    } catch {
      if (seq !== wishlistSeqRef.current) return;
      setWishlistIds(new Set());
    }
  }, [isAuthenticated, isCustomer, userId]);

  useEffect(() => {
    // Immediately clear previous user's cart/wishlist on user change or logout (H-15)
    setCart(EMPTY_CART);
    setWishlistIds(new Set());
    setCartError(null);
    refreshCart();
    refreshWishlist();
  }, [userId, refreshCart, refreshWishlist]);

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
      cartError,
      refreshCart,
      refreshWishlist,
      addToCart,
      toggleWishlist,
    }),
    [cart, wishlistIds, loadingCart, cartError, refreshCart, refreshWishlist, addToCart, toggleWishlist]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
