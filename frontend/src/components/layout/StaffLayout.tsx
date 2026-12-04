import { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  Activity,
  BedDouble,
  ClipboardList,
  CreditCard,
  History,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  UserRound,
  Users,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthContext';
import { NotificationBell } from '../../features/reservation-tracking/components/NotificationBell';
import { ErrorBox } from '../ui/common';
import { cn } from '@/lib/utils';

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
};

function navFor(role: string): NavItem[] {
  const items: NavItem[] = [
    { to: '/overview', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/reservations', label: 'Reservations', icon: ClipboardList },
    { to: '/walk-in', label: 'Walk-in', icon: UserPlus },
  ];
  if (role === 'hotel_staff' || role === 'admin') {
    items.splice(1, 0, { to: '/staff/rooms', label: 'Hotel rooms', icon: BedDouble });
  }
  if (role === 'restaurant_staff' || role === 'admin') {
    items.splice(role === 'admin' ? 2 : 1, 0, {
      to: '/staff/tables',
      label: 'Restaurant tables',
      icon: LayoutGrid,
    });
  }
  items.push(
    { to: '/staff/customers', label: 'Customers', icon: Users },
    { to: '/staff/transactions', label: 'Transactions', icon: CreditCard },
    { to: '/staff/activity', label: 'Activity', icon: History },
  );
  if (role === 'admin') items.push({ to: '/manage/users', label: 'Team', icon: UserRound });
  items.push({ to: '/profile', label: 'Profile', icon: Activity });
  return items;
}

const deskLabel = (role: string) =>
  role === 'admin'
    ? 'Administration'
    : role === 'restaurant_staff'
      ? 'Restaurant desk'
      : 'Hotel front desk';

export function StaffLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const role = user?.role ?? 'customer';
  const items = navFor(role);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  if (!user) return null;

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-deep text-cream">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
        <Link to="/overview" className="flex min-w-0 items-center gap-2 no-underline">
          <img
            className="block w-[132px] max-w-full"
            src="/images/login%20elements/logo%20title%20white%20navbar.png"
            alt="La Illustrada"
          />
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Staff">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-gold-soft">
          {deskLabel(role)}
        </p>
        <ul className="m-0 list-none space-y-1 p-0">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium no-underline transition-colors',
                    isActive
                      ? 'bg-navy-mid text-white shadow-[inset_3px_0_0_0_var(--color-gold)]'
                      : 'text-cream/75 hover:bg-white/5 hover:text-white',
                  )
                }
              >
                <item.icon size={17} aria-hidden="true" />
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="border-t border-white/10 px-4 py-4">
        <Link
          to="/profile"
          className="mb-3 flex items-center gap-3 rounded-lg px-2 py-2 no-underline text-cream hover:bg-white/5"
        >
          {user.profile_image ? (
            <img
              className="h-9 w-9 shrink-0 rounded-full border border-gold object-cover"
              src={user.profile_image}
              alt=""
            />
          ) : (
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-gold bg-navy-mid text-xs font-semibold text-gold-soft">
              {user.first_name.charAt(0)}
              {user.last_name.charAt(0)}
            </span>
          )}
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-white">
              {user.first_name} {user.last_name}
            </span>
            <span className="block truncate text-[11px] text-cream/60">{user.email}</span>
          </span>
        </Link>
        <button
          type="button"
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm font-semibold text-cream transition hover:bg-white/10"
          onClick={() => {
            void logout().catch((e) => setError(e.message));
          }}
        >
          <LogOut size={15} aria-hidden="true" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cream text-navy">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] lg:block">{sidebar}</aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-navy-deep/50"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-[260px] shadow-2xl">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 border-b border-border-soft bg-white/95 backdrop-blur">
          <div className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-white text-navy lg:hidden"
                aria-label={open ? 'Close menu' : 'Open menu'}
                onClick={() => setOpen(!open)}
              >
                {open ? <X size={18} /> : <Menu size={18} />}
              </button>
              <div className="min-w-0">
                <p className="m-0 truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-gold">
                  Staff panel
                </p>
                <p className="m-0 truncate text-sm font-semibold text-navy">{deskLabel(role)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <NotificationBell />
              <Link
                to="/profile"
                className="hidden items-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-xs font-semibold text-navy no-underline hover:bg-surface sm:inline-flex"
              >
                Profile
              </Link>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8 [&_label:not([class*'flex-row'])]:flex [&_label:not([class*'flex-row'])]:flex-col [&_label:not([class*'flex-row'])]:gap-1.5">
          <ErrorBox message={error} />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
