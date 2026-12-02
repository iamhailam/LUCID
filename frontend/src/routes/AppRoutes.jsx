import { Navigate, Route, Routes } from 'react-router-dom';
import { StorefrontLayout } from '../layouts/StorefrontLayout.jsx';
import { AdminLayout } from '../layouts/AdminLayout.jsx';
import { ProtectedRoute } from '../components/ProtectedRoute.jsx';

import { HomePage } from '../pages/storefront/HomePage.jsx';
import { CatalogPage } from '../pages/storefront/CatalogPage.jsx';
import { ProductDetailPage } from '../pages/storefront/ProductDetailPage.jsx';
import { BrandsPage, FlashSalePage } from '../pages/storefront/BrandsAndFlashSalePages.jsx';
import { WishlistPage, CartPage } from '../pages/storefront/WishlistAndCartPages.jsx';
import { CheckoutPage, OrderSuccessPage } from '../pages/storefront/CheckoutAndSuccessPages.jsx';
import { LoginPage, RegisterPage } from '../pages/storefront/AuthPages.jsx';
import {
  AccountLayout,
  AccountProfilePage,
  AccountAddressesPage,
  AccountOrdersPage,
  AccountOrderDetailPage,
  AccountReturnsPage,
  AccountReviewsPage,
} from '../pages/storefront/AccountPages.jsx';

import { AdminDashboardPage, AdminReportsPage } from '../pages/admin/AdminDashboardAndReportsPages.jsx';
import {
  AdminProductsPage,
  AdminVariantsPage,
  AdminCategoriesPage,
  AdminBrandsPage,
  AdminReviewsPage,
} from '../pages/admin/AdminCatalogPages.jsx';
import {
  AdminInventoryPage,
  AdminStockReceiptsPage,
  AdminStockIssuesPage,
  AdminStockChecksPage,
  AdminSuppliersPage,
} from '../pages/admin/AdminInventoryPages.jsx';
import { AdminOrdersPage, AdminReturnsPage } from '../pages/admin/AdminOrdersAndReturnsPages.jsx';
import {
  AdminPromotionsPage,
  AdminVouchersPage,
  AdminCustomersPage,
  AdminStaffPage,
} from '../pages/admin/AdminPromotionsAndUsersPages.jsx';
import { SystemStatusPage } from '../pages/SystemStatusPage.jsx';

const STAFF_ROLES = ['ADMIN', 'WAREHOUSE_STAFF', 'ORDER_STAFF', 'PROMOTION_STAFF'];

export function AppRoutes() {
  return (
    <Routes>
      {/* Storefront (SF-01 → SF-17) */}
      <Route element={<StorefrontLayout />}>
        <Route index element={<HomePage />} />
        <Route path="products" element={<CatalogPage />} />
        <Route path="products/:slug" element={<ProductDetailPage />} />
        <Route path="brands" element={<BrandsPage />} />
        <Route path="flash-sale" element={<FlashSalePage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="system-status" element={<SystemStatusPage />} />

        {/* Customer Protected Storefront Routes */}
        <Route
          path="wishlist"
          element={
            <ProtectedRoute allowedRoles={['CUSTOMER']}>
              <WishlistPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="cart"
          element={
            <ProtectedRoute allowedRoles={['CUSTOMER']}>
              <CartPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="checkout"
          element={
            <ProtectedRoute allowedRoles={['CUSTOMER']}>
              <CheckoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="order-success/:orderId"
          element={
            <ProtectedRoute allowedRoles={['CUSTOMER']}>
              <OrderSuccessPage />
            </ProtectedRoute>
          }
        />

        {/* Customer Account Hub (SF-12 → SF-17) */}
        <Route
          path="account"
          element={
            <ProtectedRoute allowedRoles={['CUSTOMER']}>
              <AccountLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<AccountProfilePage />} />
          <Route path="addresses" element={<AccountAddressesPage />} />
          <Route path="orders" element={<AccountOrdersPage />} />
          <Route path="orders/:orderId" element={<AccountOrderDetailPage />} />
          <Route path="returns" element={<AccountReturnsPage />} />
          <Route path="reviews" element={<AccountReviewsPage />} />
        </Route>
      </Route>

      {/* Admin Backoffice (AD-01 → AD-17) */}
      <Route
        path="admin"
        element={
          <ProtectedRoute allowedRoles={STAFF_ROLES}>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route path="reports" element={<AdminReportsPage />} />

        <Route
          path="orders"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'ORDER_STAFF', 'WAREHOUSE_STAFF']}>
              <AdminOrdersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="returns"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'ORDER_STAFF', 'WAREHOUSE_STAFF']}>
              <AdminReturnsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="inventory"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'WAREHOUSE_STAFF']}>
              <AdminInventoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="stock-receipts"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'WAREHOUSE_STAFF']}>
              <AdminStockReceiptsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="stock-issues"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'WAREHOUSE_STAFF']}>
              <AdminStockIssuesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="stock-checks"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'WAREHOUSE_STAFF']}>
              <AdminStockChecksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="suppliers"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'WAREHOUSE_STAFF']}>
              <AdminSuppliersPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="promotions"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'PROMOTION_STAFF']}>
              <AdminPromotionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="vouchers"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'PROMOTION_STAFF']}>
              <AdminVouchersPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="products"
          element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminProductsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="variants"
          element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminVariantsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="categories"
          element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminCategoriesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="brands"
          element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminBrandsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reviews"
          element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminReviewsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="customers"
          element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminCustomersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="staff"
          element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminStaffPage />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
