import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  BarChart3,
  BedDouble,
  ConciergeBell,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Monitor,
  Settings,
  Users,
  UserRound,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthContext';
import { NotificationBell } from '../../features/reservation-tracking/components/NotificationBell';
import { ErrorBox } from '../ui/common';
import { cn } from '@/lib/utils';
import { SignOutConfirm } from './SignOutConfirm';

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
};

const NAV: { label: string; items: NavItem[] }[] = [
  { label: 'Overview', items: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
    { to: '/admin/monitor', label: 'Monitor', icon: Monitor },
  ] },
  // Opens the staff operations shell scoped to one desk (same pages and permissions as staff).
  { label: 'Operations desks', items: [
    { to: '/overview?desk=hotel', label: 'Hotel Front Desk', icon: ConciergeBell },
    { to: '/overview?desk=restaurant', label: 'Restaurant Desk', icon: UtensilsCrossed },
  ] },
  { label: 'Management', items: [
    { to: '/admin/rooms', label: 'Rooms', icon: BedDouble },
    { to: '/admin/team', label: 'Team accounts', icon: Users },
    { to: '/admin/complaints', label: 'Guest tickets', icon: MessageSquareText },
  ] },
  { label: 'Records & settings', items: [
    { to: '/admin/activity', label: 'Staff activity', icon: History },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ] },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  if (!user) return null;

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-deep text-cream">
      <div className="border-b border-white/10 px-5 py-5">
        <Link to="/admin" className="inline-flex min-w-0 items-center rounded-md no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-soft">
          <img
            className="block w-[132px] max-w-full"
            src="/images/login%20elements/logo%20title%20white%20navbar.png"
            alt="La Illustrada"
          />
        </Link>
        <p className="mb-0 mt-3 text-xs font-medium text-cream/70">Administrator</p>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Admin navigation">
        <div className="space-y-6">
          {NAV.map((section) => <section key={section.label} aria-label={section.label}>
            <p className="mb-2 px-3 text-xs font-medium text-cream/65">{section.label}</p>
            <ul className="m-0 list-none space-y-1 p-0">{section.items.map((item) => <li key={item.to}>
              <NavLink to={item.to} end={item.end} className={({ isActive }) => cn(
                'flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2.5 text-sm no-underline transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-soft',
                isActive ? 'border-white/20 bg-white/10 font-semibold text-white' : 'border-transparent font-medium text-cream/80 hover:bg-white/5 hover:text-white',
              )}><item.icon size={18} aria-hidden="true" />{item.label}</NavLink>
            </li>)}</ul>
          </section>)}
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
      <aside className="print:hidden fixed inset-y-0 left-0 z-30 hidden w-[248px] lg:block">{sidebar}</aside>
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
                <p className="m-0 truncate text-sm font-semibold text-navy">Administrator</p>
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
