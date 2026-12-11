import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  BedDouble,
  Brush,
  CalendarCheck2,
  ClipboardList,
  Clock3,
  CreditCard,
  History,
  Layers3,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Shield,
  Users,
  UserRound,
  Undo2,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthContext';
import { useStaffNavCounts, type StaffNavCountKey } from '../../hooks/useStaffNavCounts';
import { NotificationBell } from '../../features/reservation-tracking/components/NotificationBell';
import { ErrorBox } from '../ui/common';
import { cn } from '@/lib/utils';
import { SignOutConfirm } from './SignOutConfirm';

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  /** Which actionable count to show beside this link. */
  count?: StaffNavCountKey;
  /** Query values that must also match for the link to show as active (admin desk links). */
  match?: Record<string, string>;
};

type NavSection = { label: string; items: NavItem[] };

function navFor(role: string): NavSection[] {
  const sections: NavSection[] = [];
  const admin = role === 'admin';
  if (admin) {
    sections.push({
      label: 'Administration',
      items: [{ to: '/admin', label: 'Admin dashboard', icon: Shield, end: true }],
    });
  }
  if (role === 'hotel_staff' || admin) {
    sections.push(
      {
        label: 'Front desk',
        items: [
          admin
            ? { to: '/overview?desk=hotel', label: 'Dashboard', icon: LayoutDashboard, end: true, match: { desk: 'hotel' } }
            : { to: '/overview', label: 'Dashboard', icon: LayoutDashboard, end: true },
          admin
            ? { to: '/overview/all-reservations?type=hotel', label: 'All reservations', icon: ClipboardList, count: 'hotel_pending', match: { type: 'hotel' } }
            : { to: '/overview/all-reservations', label: 'All reservations', icon: ClipboardList, count: 'hotel_pending' },
          { to: '/overview/all-rooms', label: 'Room operations', icon: Layers3 },
          { to: '/overview/arrivals', label: 'Booked today', icon: CalendarCheck2, count: 'arrivals' },
          { to: '/overview/occupied', label: 'Occupied', icon: Users },
          { to: '/overview/departures', label: 'Departing today', icon: Clock3, count: 'departures' },
          { to: '/overview/needs-cleaning', label: 'Cleaning', icon: Brush, count: 'needs_cleaning' },
        ],
      },
      {
        label: 'Reservations',
        items: [{ to: '/walk-in', label: 'New walk-in', icon: BedDouble }],
      },
      {
        label: 'Desk records',
        items: [
          { to: '/staff/transactions', label: 'Payments', icon: CreditCard },
          admin
            ? { to: '/staff/refunds?type=hotel', label: 'Refunds', icon: Undo2, count: 'hotel_refunds', match: { type: 'hotel' } }
            : { to: '/staff/refunds', label: 'Refunds', icon: Undo2, count: 'hotel_refunds' },
          { to: '/staff/activity', label: 'Activity log', icon: History },
        ],
      },
    );
  }
  if (role === 'restaurant_staff' || admin) {
    sections.push(
      {
        label: 'Restaurant desk',
        items: [
          admin
            ? { to: '/overview?desk=restaurant', label: 'Dashboard', icon: LayoutDashboard, end: true, match: { desk: 'restaurant' } }
            : { to: '/overview', label: 'Dashboard', icon: LayoutDashboard, end: true },
          admin
            ? { to: '/overview/all-reservations?type=restaurant', label: 'Reservations', icon: ClipboardList, count: 'restaurant_pending', match: { type: 'restaurant' } }
            : { to: '/reservations', label: 'Reservations', icon: ClipboardList, count: 'restaurant_pending' },
          { to: '/restaurant/arrivals', label: 'Expected guests', icon: CalendarCheck2, count: 'restaurant_arrivals' },
          { to: '/restaurant/seating', label: 'Ready to seat', icon: Users, count: 'restaurant_seating' },
          { to: '/restaurant/checkout', label: 'Checkout & payment', icon: CreditCard, count: 'restaurant_checkout' },
          { to: '/restaurant/completed', label: 'Completed visits', icon: History },
          { to: '/staff/tables', label: 'Tables', icon: LayoutGrid },
          { to: '/walk-in', label: 'New reservation', icon: CalendarCheck2 },
        ],
      },
      {
        label: 'Desk records',
        items: [
          { to: '/staff/transactions', label: 'Payments', icon: CreditCard },
          admin
            ? { to: '/staff/refunds?type=restaurant', label: 'Refunds', icon: Undo2, count: 'restaurant_refunds', match: { type: 'restaurant' } }
            : { to: '/staff/refunds', label: 'Refunds', icon: Undo2, count: 'restaurant_refunds' },
          { to: '/staff/activity', label: 'Activity log', icon: History },
        ],
      },
    );
  }
  return sections;
}

const deskLabel = (role: string) =>
  role === 'admin'
    ? 'Administrator'
    : role === 'restaurant_staff'
      ? 'Restaurant desk'
      : 'Hotel front desk';

export function StaffLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const role = user?.role ?? 'customer';
  const sections = navFor(role);
  const counts = useStaffNavCounts();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);
  const query = new URLSearchParams(location.search);
  const matchesQuery = (match?: Record<string, string>) =>
    !match || Object.entries(match).every(([key, value]) => query.get(key) === value);

  if (!user) return null;

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-deep text-cream">
      <div className="border-b border-white/10 px-5 py-5">
        <Link to="/overview" className="inline-flex min-w-0 items-center rounded-md no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-soft">
          <img
            className="block w-[132px] max-w-full"
            src="/images/login%20elements/logo%20title%20white%20navbar.png"
            alt="La Illustrada"
          />
        </Link>
        <p className="mb-0 mt-3 text-xs font-medium text-cream/70">{deskLabel(role)}</p>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Staff navigation">
        <div className="space-y-6">
          {sections.map((section) => (
            <section key={section.label} aria-label={section.label}>
              <p className="mb-2 px-3 text-xs font-medium text-cream/65">
                {section.label}
              </p>
              <ul className="m-0 list-none space-y-1 p-0">
                {section.items.map((item) => {
                  const count = item.count ? counts[item.count] ?? 0 : 0;
                  return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        cn(
                          'flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2.5 text-sm no-underline transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-soft',
                          isActive && matchesQuery(item.match)
                            ? 'border-white/20 bg-white/10 font-semibold text-white'
                            : 'border-transparent font-medium text-cream/80 hover:bg-white/5 hover:text-white',
                        )
                      }
                    >
                      <item.icon size={18} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {count > 0 && (
                        <>
                          <span
                            aria-hidden="true"
                            className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-danger px-1.5 text-[10px] font-bold leading-none text-white"
                          >
                            {count > 99 ? '99+' : count}
                          </span>
                          <span className="sr-only">, {count} need attention</span>
                        </>
                      )}
                    </NavLink>
                  </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </nav>
      <div className="border-t border-white/10 px-4 py-4">
        <Button
          type="button"
          size="sm"
          variant="inverse"
          className="min-h-11 w-full justify-start px-3"
          onClick={() => {
            setSignOutOpen(true);
          }}
        >
          <LogOut size={15} aria-hidden="true" />
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cream text-navy">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      {/* Desktop sidebar */}
      <aside className="print:hidden fixed inset-y-0 left-0 z-30 hidden w-[248px] lg:block">{sidebar}</aside>

      {/* Mobile drawer */}
      {open && (
        <div className="print:hidden fixed inset-0 z-40 lg:hidden">
          <Button
            type="button"
            className="absolute inset-0 bg-navy-deep/50"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-[260px] shadow-2xl">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="print:hidden sticky top-0 z-20 border-b border-border-soft bg-white/95 backdrop-blur">
          <div className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="lg:hidden"
                aria-label={open ? 'Close menu' : 'Open menu'}
                onClick={() => setOpen(!open)}
              >
                {open ? <X size={18} /> : <Menu size={18} />}
              </Button>
              <div className="min-w-0">
                <p className="m-0 truncate text-sm font-semibold text-navy">{deskLabel(role)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2"><NotificationBell /><Button asChild size="sm" variant="outline"><Link to="/profile"><UserRound size={16} /><span className="hidden sm:inline">Profile</span></Link></Button></div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:mx-0 print:max-w-none print:p-0 [&_label:not(.flex-row)]:flex [&_label:not(.flex-row)]:flex-col [&_label:not(.flex-row)]:gap-1.5">
          <ErrorBox message={error} />
          <Outlet />
        </main>
        {signOutOpen && <SignOutConfirm onCancel={() => setSignOutOpen(false)} onConfirm={() => { setSignOutOpen(false); void logout().catch((e) => setError(e.message)); }} />}
      </div>
    </div>
  );
}
