import { lazy, Suspense } from 'react';
import { Toaster } from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { RoomCheckout } from './features/hotel-reservations/components/RoomDetailsModal';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, Link } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './app/providers/Auth';
import { useAuth } from './app/providers/AuthContext';
import { Layout } from './components/layout/Layout';
import { StaffLayout } from './components/layout/StaffLayout';
import { AdminLayout } from './components/layout/AdminLayout';
import { Loading, ErrorBox, Empty } from './components/ui/common';
import { AuthPage } from './features/account-management/pages/AuthPage';
import { ForgotPassword, ResetPassword, VerifyEmail } from './features/account-management/pages/PasswordReset';
import { Profile } from './features/account-management/pages/Profile';
import { SupportTickets } from './features/account-management/pages/SupportTickets';
import { Rooms } from './features/hotel-reservations/pages/Rooms';
import { PaymentResult } from './features/hotel-reservations/pages/PaymentResult';
import { Dining } from './features/restaurant-reservations/pages/Dining';
import { Reservations } from './features/reservation-tracking/pages/Reservations';
import { AllReservations } from './features/reservation-tracking/pages/AllReservations';
import { ReservationDetail } from './features/reservation-tracking/pages/ReservationDetail';
import { Dashboard } from './features/reservation-tracking/pages/Dashboard';
import { StaffTables } from './features/reservation-tracking/pages/StaffTables';
import { RestaurantQueue } from './features/reservation-tracking/pages/RestaurantQueue';
import { StaffTransactions } from './features/reservation-tracking/pages/StaffTransactions';
import { StaffActivity } from './features/reservation-tracking/pages/StaffActivity';
import { WalkInReservation } from './features/reservation-tracking/pages/WalkInReservation';
import { AdminReports } from './features/admin/pages/AdminReports';
import { AdminRooms } from './features/admin/pages/AdminRooms';
import { AdminMonitor } from './features/admin/pages/AdminMonitor';
import { AdminTeam } from './features/admin/pages/AdminTeam';
import { AdminComplaints } from './features/admin/pages/AdminComplaints';
import { AdminSettings } from './features/admin/pages/AdminSettings';
import { AdminActivity } from './features/admin/pages/AdminActivity';
import { Landing } from './features/landing/pages/Landing';

const AdminDashboard = lazy(() => import('./features/admin/pages/AdminDashboard').then((module) => ({ default: module.AdminDashboard })));

function Guard({ staff = false, admin = false }: { staff?: boolean; admin?: boolean }) {
  const { user } = useAuth(),
    location = useLocation();
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  if ((admin && user.role !== 'admin') || (staff && user.role === 'customer'))
    return (
      <Empty title="Access required">
        <Link to="/rooms">Return to booking</Link>
      </Empty>
    );
  return <Outlet />;
}

function Start() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/rooms" replace />;
  if (user.role === 'admin') return <Navigate to="/admin" replace />;
  if (user.role !== 'customer') return <Navigate to="/overview" replace />;
  return <Navigate to="/rooms" replace />;
}

/** Paths where admins intentionally use the full staff operations shell. */
function isStaffOpsPath(path: string) {
  return (
    path.startsWith('/overview') ||
    path.startsWith('/walk-in') ||
    path.startsWith('/staff/') ||
    path.startsWith('/manage/')
  );
}

/**
 * Public/customer chrome vs staff sidebar vs admin command panel.
 * Admins default to the AdminLayout everywhere except staff-ops override paths.
 */
function Shell() {
  const { user } = useAuth();
  const location = useLocation();
  const path = location.pathname;
  const alwaysCustomer =
    path === '/' ||
    path.startsWith('/login') ||
    path.startsWith('/register') ||
    path.startsWith('/support') ||
    path.startsWith('/rooms') ||
    path.startsWith('/dining') ||
    path.startsWith('/forgot-password') ||
    path.startsWith('/reset-password') ||
    path.startsWith('/verify-email') ||
    path.startsWith('/home');
  if (alwaysCustomer) return <Layout />;
  if (user?.role === 'admin') {
    return isStaffOpsPath(path) ? <StaffLayout /> : <AdminLayout />;
  }
  if (user && user.role !== 'customer') return <StaffLayout />;
  return <Layout />;
}

function AppRoutes() {
  const { loading, error } = useAuth();

  if (loading)
    return (
      <div className="mx-auto my-[100px] max-w-[600px] p-6">
        <Loading />
      </div>
    );
  if (error)
    return (
      <div className="mx-auto my-[100px] max-w-[600px] p-6">
        <ErrorBox message="We couldn’t connect to reservations. Please try again." />
        <Button onClick={() => window.location.reload()}>Retry connection</Button>
      </div>
    );
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route element={<Shell />}>
        <Route path="home" element={<Start />} />
        <Route path="rooms" element={<Rooms />} />
        <Route path="rooms/:id/checkout" element={<RoomCheckout />} />
        <Route path="dining" element={<Dining />} />
        <Route path="login" element={<AuthPage />} />
        <Route path="register" element={<AuthPage register />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route path="verify-email" element={<VerifyEmail />} />

        {/* Shared signed-in pages */}
        <Route element={<Guard />}>
          <Route path="reservations" element={<Reservations />} />
          <Route path="reservations/:id" element={<ReservationDetail />} />
          <Route path="payment/result" element={<PaymentResult />} />
          <Route path="profile" element={<Profile />} />
          <Route path="support" element={<SupportTickets />} />
        </Route>

        {/* Staff day-to-day operations (admin may open for override) */}
        <Route element={<Guard staff />}>
          <Route path="overview" element={<Dashboard />} />
          <Route path="overview/all-reservations" element={<AllReservations />} />
          <Route path="overview/:board" element={<Dashboard />} />
          <Route path="walk-in" element={<WalkInReservation />} />
          <Route path="staff/rooms" element={<Navigate to="/reservations" replace />} />
          <Route path="staff/tables" element={<StaffTables />} />
          <Route path="restaurant/:queue" element={<RestaurantQueue />} />
          {/* Keep old customer-page links working by forwarding to guest-aware reservation search. */}
          <Route path="staff/customers" element={<Navigate to="/reservations" replace />} />
          <Route path="staff/transactions" element={<StaffTransactions />} />
          <Route path="staff/refunds" element={<StaffTransactions refundsOnly />} />
          <Route path="staff/activity" element={<StaffActivity />} />
          <Route path="manage/tables" element={<Navigate to="/staff/tables" replace />} />
          <Route path="manage/users" element={<Navigate to="/admin/team" replace />} />
        </Route>

        {/* Admin business oversight */}
        <Route element={<Guard admin />}>
          <Route path="admin" element={<Suspense fallback={<Loading />}><AdminDashboard /></Suspense>} />
          <Route path="admin/business" element={<Navigate to="/admin" replace />} />
          <Route path="admin/reports" element={<AdminReports />} />
          <Route path="admin/rooms" element={<AdminRooms />} />
          <Route path="admin/monitor" element={<AdminMonitor />} />
          <Route path="admin/team" element={<AdminTeam />} />
          <Route path="admin/announcements" element={<Navigate to="/admin" replace />} />
          <Route path="admin/complaints" element={<AdminComplaints />} />
          <Route path="admin/activity" element={<AdminActivity />} />
          <Route path="admin/settings" element={<AdminSettings />} />
        </Route>

        <Route
          path="*"
          element={
            <Empty title="Page not found">
              <Link to="/rooms">Go to rooms</Link>
            </Empty>
          }
        />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}

function AppShell() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-cream font-sans text-sm leading-[1.55] text-navy antialiased">
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </div>
      {/* Single global toast host — branded to match the inline Success/ErrorBox banners. */}
      <Toaster
        position="bottom-right"
        toastOptions={{
          className:
            'font-sans text-sm !rounded-xl !border !border-border !bg-white !px-4 !py-3 !text-navy !shadow-[0_16px_40px_rgba(30,45,74,0.18)]',
          success: { iconTheme: { primary: '#2f6b4f', secondary: '#e8f5ee' } },
          error: { iconTheme: { primary: '#a4372c', secondary: '#fbeceb' } },
          loading: { iconTheme: { primary: '#b08d57', secondary: '#f4f1ec' } },
        }}
      />
    </MotionConfig>
  );
}
