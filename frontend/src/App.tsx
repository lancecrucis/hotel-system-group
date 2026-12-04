import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, Link } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './app/providers/Auth';
import { useAuth } from './app/providers/AuthContext';
import { Layout } from './components/layout/Layout';
import { StaffLayout } from './components/layout/StaffLayout';
import { Loading, ErrorBox, Empty } from './components/ui/common';
import { AuthPage } from './features/account-management/pages/AuthPage';
import { ForgotPassword, ResetPassword, VerifyEmail } from './features/account-management/pages/PasswordReset';
import { Profile } from './features/account-management/pages/Profile';
import { Users } from './features/account-management/pages/Users';
import { Rooms } from './features/hotel-reservations/pages/Rooms';
import { PaymentResult } from './features/hotel-reservations/pages/PaymentResult';
import { Dining } from './features/restaurant-reservations/pages/Dining';
import { Reservations } from './features/reservation-tracking/pages/Reservations';
import { ReservationDetail } from './features/reservation-tracking/pages/ReservationDetail';
import { Dashboard } from './features/reservation-tracking/pages/Dashboard';
import { StaffRooms } from './features/reservation-tracking/pages/StaffRooms';
import { StaffTables } from './features/reservation-tracking/pages/StaffTables';
import { StaffCustomers } from './features/reservation-tracking/pages/StaffCustomers';
import { StaffTransactions } from './features/reservation-tracking/pages/StaffTransactions';
import { StaffActivity } from './features/reservation-tracking/pages/StaffActivity';
import { WalkInReservation } from './features/reservation-tracking/pages/WalkInReservation';
import { Landing } from './features/landing/pages/Landing';

function Guard({ staff = false, admin = false }: { staff?: boolean; admin?: boolean }) {
  const { user } = useAuth(),
    location = useLocation();
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if ((admin && user.role !== 'admin') || (staff && user.role === 'customer'))
    return (
      <Empty title="Staff access required">
        <Link to="/rooms">Return to booking</Link>
      </Empty>
    );
  return <Outlet />;
}

function Start() {
  const { user } = useAuth();
  return <Navigate to={user && user.role !== 'customer' ? '/overview' : '/rooms'} replace />;
}

/**
 * Once the SPA has left `/` in this document load, block client-side returns
 * to the landing page (links, browser back). Full page loads (fresh URL
 * entry, reload) reset this module state.
 */
let hasLeftLanding = false;

function LandingGate() {
  if (hasLeftLanding) return <Navigate to="/rooms" replace />;
  return <Landing />;
}

/** Customer/public chrome vs staff sidebar shell. */
function Shell() {
  const { user } = useAuth();
  const location = useLocation();
  const path = location.pathname;
  const alwaysCustomer =
    path === '/' ||
    path.startsWith('/login') ||
    path.startsWith('/register') ||
    path.startsWith('/rooms') ||
    path.startsWith('/dining') ||
    path.startsWith('/forgot-password') ||
    path.startsWith('/reset-password') ||
    path.startsWith('/verify-email') ||
    path.startsWith('/home');
  if (alwaysCustomer) return <Layout />;
  if (user && user.role !== 'customer') return <StaffLayout />;
  return <Layout />;
}

function AppRoutes() {
  const { loading, error } = useAuth();
  const location = useLocation();
  useEffect(() => {
    if (location.pathname !== '/') hasLeftLanding = true;
  }, [location.pathname]);
  if (loading)
    return (
      <div className="mx-auto my-[100px] max-w-[600px] p-6">
        <Loading />
      </div>
    );
  if (error)
    return (
      <div className="mx-auto my-[100px] max-w-[600px] p-6">
        <ErrorBox message="API unavailable. Start npm run dev and retry." />
        <button onClick={() => window.location.reload()}>Retry connection</button>
      </div>
    );
  return (
    <Routes>
      <Route path="/" element={<LandingGate />} />
      <Route element={<Shell />}>
        <Route path="home" element={<Start />} />
        <Route path="rooms" element={<Rooms />} />
        <Route path="dining" element={<Dining />} />
        <Route path="login" element={<AuthPage />} />
        <Route path="register" element={<AuthPage register />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route path="verify-email" element={<VerifyEmail />} />

        {/* Shared signed-in pages (staff get sidebar, customers get header) */}
        <Route element={<Guard />}>
          <Route path="reservations" element={<Reservations />} />
          <Route path="reservations/:id" element={<ReservationDetail />} />
          <Route path="payment/result" element={<PaymentResult />} />
          <Route path="profile" element={<Profile />} />
        </Route>

        {/* Staff operations */}
        <Route element={<Guard staff />}>
          <Route path="overview" element={<Dashboard />} />
          <Route path="overview/:board" element={<Dashboard />} />
          <Route path="walk-in" element={<WalkInReservation />} />
          <Route path="staff/rooms" element={<StaffRooms />} />
          <Route path="staff/tables" element={<StaffTables />} />
          <Route path="staff/customers" element={<StaffCustomers />} />
          <Route path="staff/transactions" element={<StaffTransactions />} />
          <Route path="staff/activity" element={<StaffActivity />} />
          <Route path="manage/tables" element={<Navigate to="/staff/tables" replace />} />
        </Route>

        {/* Admin-only */}
        <Route element={<Guard admin />}>
          <Route path="manage/users" element={<Users />} />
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
    </MotionConfig>
  );
}
