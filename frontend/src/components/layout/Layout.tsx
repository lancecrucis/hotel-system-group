import { Button } from '@/components/ui/button';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  BedDouble,
  UtensilsCrossed,
  ClipboardList,
  LogOut,
  MessageSquareText,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthContext';
import { NotificationBell } from '../../features/reservation-tracking/components/NotificationBell';
import { useState } from 'react';
import { ErrorBox } from '../ui/common';
import { SignOutConfirm } from './SignOutConfirm';

export function Layout() {
  const { user, logout } = useAuth(),
    location = useLocation(),
    [error, setError] = useState(''),
    [signOutOpen, setSignOutOpen] = useState(false);
  const staff = user && user.role !== 'customer';
  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';

  if (isAuthPage) {
    return (
      <div className="min-h-screen bg-cream text-navy">
       <a className="skip-link" href="#main-content">Skip to main content</a>
       <header className="print:hidden bg-navy text-cream shadow-[0_8px_28px_rgba(18,26,44,0.12)] sticky top-0 z-20 border-b border-white/10 text-cream shadow-[0_4px_18px_rgba(30,45,74,.18)]">
          <div className="mx-auto flex h-full w-full items-center justify-between gap-4 px-[clamp(.75rem,5vw,14.5rem)] max-[800px]:gap-3 max-[800px]:px-4">
            <Link className="flex w-[clamp(8rem,14vw,14.6875rem)] min-w-0 shrink items-center justify-center no-underline max-[600px]:justify-start" to="/" aria-label="La Illustrada home">
              <img className="block w-[clamp(7.5rem,10.2vw,10.625rem)] max-[600px]:w-[clamp(7.25rem,34vw,9rem)]" src="/images/login%20elements/logo%20title%20white%20navbar.png" alt="La Illustrada Hotel" />
            </Link>
            <nav className="flex min-w-0 flex-1 items-center justify-center gap-[clamp(.75rem,3.25vw,3.4375rem)] max-[800px]:hidden" aria-label="Hotel navigation">
              <Link className="whitespace-nowrap text-[15px] font-medium text-cream/90 underline underline-offset-4" to="/rooms">Rooms</Link>
              <Link className="whitespace-nowrap text-[15px] font-medium text-cream/90" to="/dining">Restaurant</Link>
            </nav>
            <nav className="hidden items-center gap-3 text-sm font-medium max-[800px]:flex" aria-label="Mobile hotel navigation">
              <Link className="text-cream underline-offset-4 hover:underline" to="/rooms">Rooms</Link>
              <Link className="text-cream underline-offset-4 hover:underline" to="/dining">Restaurant</Link>
            </nav>
            <div className="flex items-center gap-3 max-[800px]:hidden">
              <Button asChild size="sm"><Link to="/rooms">Book now</Link></Button>
              <Button asChild size="sm" variant="inverse"><Link to="/login">Login</Link></Button>
              <Button asChild size="sm" variant="inverse"><Link to="/register">Sign up</Link></Button>
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className={`relative flex ${isAuthPage ? 'min-h-[calc(100svh-clamp(4.5rem,8vw,5.8125rem))] items-center py-3' : 'min-h-[calc(100vh-93px)] pt-[clamp(2.5rem,5.2vw,5.4375rem)] max-[600px]:min-h-[calc(100vh-76px)] max-[600px]:pt-10'} w-full justify-center overflow-x-hidden overflow-y-auto px-[clamp(1rem,4vw,4rem)] pb-4 max-[600px]:px-4`}>
          <img className="pointer-events-none absolute right-0 top-0 h-full w-[min(40vw,33.75rem)] object-cover object-left opacity-30 max-[600px]:w-[min(32vw,12rem)]" src="/images/login%20elements/subtle%20art%20right.png" alt="" aria-hidden="true" />
          <ErrorBox message={error} />
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <div className="min-w-0 w-full">
        <header className="print:hidden bg-navy text-cream shadow-[0_8px_28px_rgba(18,26,44,0.12)] sticky top-0 z-20 border-b border-white/10 text-cream shadow-[0_4px_18px_rgba(30,45,74,.18)]">
          <div className="mx-auto grid min-h-[76px] max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center gap-5 px-9 py-3 max-[1200px]:gap-4 max-[1200px]:px-7 max-[800px]:grid-cols-[1fr_auto] max-[800px]:gap-3 max-[800px]:px-5 max-[500px]:gap-x-2.5 max-[500px]:gap-y-2.5 max-[500px]:p-3">
            <div className="flex min-w-0 items-center gap-3 max-[1200px]:gap-2 max-[500px]:gap-1.5">
              <Link className="flex items-center gap-[11px] whitespace-nowrap text-[15px] font-semibold tracking-tight text-cream no-underline max-[1200px]:text-[14px] max-[500px]:gap-[7px] max-[500px]:text-xs" to={staff ? '/overview' : '/rooms'}>
                <img className="block w-[clamp(7.5rem,13vw,10.625rem)] max-[500px]:w-[7.25rem]" src="/images/login%20elements/logo%20title%20white%20navbar.png" alt="LA Illustrada Hotel" />
              </Link>
            </div>
            <nav className="flex gap-1 max-[800px]:col-span-full max-[800px]:row-start-2 max-[800px]:justify-self-center max-[500px]:w-full max-[500px]:max-w-[360px]" aria-label="Booking type">
              <NavLink className={({ isActive }) => `flex items-center justify-center gap-2 whitespace-nowrap border-b-2 px-4 py-2 text-[15px] font-medium text-gold-soft transition-colors hover:text-white max-[500px]:flex-1 max-[500px]:px-2.5 max-[500px]:text-[14px] ${isActive ? 'border-gold text-white' : 'border-transparent'}`} to="/rooms">
                <BedDouble size={18} aria-hidden="true" />
                Book a room
              </NavLink>
              <NavLink className={({ isActive }) => `flex items-center justify-center gap-2 whitespace-nowrap border-b-2 px-4 py-2 text-[15px] font-medium text-gold-soft transition-colors hover:text-white max-[500px]:flex-1 max-[500px]:px-2.5 max-[500px]:text-[14px] ${isActive ? 'border-gold text-white' : 'border-transparent'}`} to="/dining">
                <UtensilsCrossed size={18} aria-hidden="true" />
                Reserve a table
              </NavLink>
            </nav>
            <div className="flex min-w-0 items-center justify-end gap-4 max-[1200px]:gap-2.5 max-[800px]:col-start-2 max-[800px]:row-start-1 max-[500px]:gap-1.5">
              {!user && (
                <>
                  <Button asChild size="sm" className="shrink-0 max-[1000px]:hidden"><Link to="/rooms">Book now</Link></Button>
                  <Button asChild size="sm" variant="inverse" className="shrink-0 max-[500px]:px-2.5"><Link to="/login">Login</Link></Button>
                  <Button asChild size="sm" variant="inverse" className="shrink-0 max-[500px]:px-2.5"><Link to="/register">Sign up</Link></Button>
                </>
              )}
              {user && (
                <>
                  {!staff && (
                    <NavLink className="flex items-center gap-[7px] whitespace-nowrap text-xs text-cream hover:text-white max-[1200px]:[&>span]:sr-only" to="/support" title="Complaints and feedback" aria-label="Complaints and feedback">
                      <MessageSquareText size={18} aria-hidden="true" /><span>Support</span>
                    </NavLink>
                  )}
                  {!staff && (
                    <NavLink
                      className="flex items-center gap-[7px] whitespace-nowrap text-xs text-cream hover:text-white max-[1200px]:[&>span]:sr-only"
                      to="/reservations"
                      title="My reservations"
                    >
                      <ClipboardList size={18} />
                      <span>My reservations</span>
                    </NavLink>
                  )}
                  <NotificationBell />
                  <Link className="flex items-center gap-[7px] whitespace-nowrap text-xs text-cream hover:text-white max-[500px]:[&>span]:hidden" to="/profile" title="Your profile">
                    {user.profile_image ? (
                      <img
                        className="h-7 w-7 rounded-full border border-gold object-cover"
                        src={user.profile_image}
                        alt=""
                      />
                    ) : (
                      <div className="flex h-7 w-7 items-center justify-center rounded-full border border-gold text-xs">
                        {user.first_name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span>{user.first_name}</span>
                    {staff && (
                      <span className="hidden rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold-soft max-[800px]:hidden">
                        {user.role === 'admin' ? 'Admin' : user.role === 'restaurant_staff' ? 'Restaurant' : 'Front desk'}
                      </span>
                    )}
                  </Link>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-gold-soft hover:text-white"
                    title="Sign out"
                    aria-label="Sign out"
                    onClick={() => setSignOutOpen(true)}
                  >
                    <LogOut size={18} />
                  </Button>
                </>
              )}
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1280px] rounded-none px-9 pb-16 pt-10 font-sans text-navy max-[1200px]:p-7 max-[800px]:px-5 max-[800px]:py-[25px] max-[500px]:px-4 max-[500px]:py-[22px] print:mx-0 print:max-w-none print:p-0 [&_label:not(.flex-row)]:flex [&_label:not(.flex-row)]:flex-col [&_label:not(.flex-row)]:gap-1.5">
          <ErrorBox message={error} />
          <Outlet />
        </main>
        {signOutOpen && <SignOutConfirm onCancel={() => setSignOutOpen(false)} onConfirm={() => { setSignOutOpen(false); void logout().catch((e) => setError(e.message)); }} />}
      </div>
    </div>
  );
}
