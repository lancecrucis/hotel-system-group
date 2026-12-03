import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  BedDouble,
  UtensilsCrossed,
  LayoutDashboard,
  ClipboardList,
  Users,
  LogOut,
  UserPlus,
  LayoutGrid,
  Activity,
  CheckCircle2,
  Ban,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthContext';
import { NotificationBell } from '../../features/reservation-tracking/components/NotificationBell';
import { useState } from 'react';
import { ErrorBox } from '../ui/common';

const deskLabel = (role: string) =>
  role === 'admin'
    ? 'Hotel administration'
    : role === 'restaurant_staff'
      ? 'Restaurant desk'
      : 'Hotel front desk';

/** Staff navbar board links open Today with `?board=` filters. */
function boardIsActive(pathname: string, search: string, board: string) {
  if (pathname !== '/overview') return false;
  return (new URLSearchParams(search).get('board') ?? 'all') === board;
}

function boardLinkClass(active: boolean) {
  return `flex items-center gap-[7px] whitespace-nowrap px-3 py-2 text-xs text-gold-soft hover:text-white ${
    active ? 'bg-navy-mid text-white' : ''
  }`;
}

export function Layout() {
  const { user, logout } = useAuth(),
    location = useLocation(),
    [error, setError] = useState('');
  const staff = user && user.role !== 'customer';
  const admin = user?.role === 'admin';
  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';

  if (isAuthPage) {
    return (
      <div className="min-h-screen bg-cream text-navy">
       <header className="site-nav sticky top-0 z-20 border-b border-white/10 text-cream shadow-[0_4px_18px_rgba(30,45,74,.18)]">
          <div className="mx-auto flex h-full w-full items-center justify-between gap-4 px-[clamp(.75rem,5vw,14.5rem)] max-[800px]:gap-3 max-[800px]:px-4">
            <Link className="flex w-[clamp(8rem,14vw,14.6875rem)] min-w-0 shrink items-center justify-center no-underline max-[600px]:justify-start" to="/" aria-label="La Illustrada Hotel home">
              <img className="block w-[clamp(7.5rem,10.2vw,10.625rem)] max-[600px]:w-[clamp(7.25rem,34vw,9rem)]" src="/images/login%20elements/logo%20title%20white%20navbar.png" alt="La Illustrada Hotel" />
            </Link>
            <nav className="flex min-w-0 flex-1 items-center justify-center gap-[clamp(.75rem,3.25vw,3.4375rem)] max-[800px]:hidden" aria-label="Hotel navigation">
              <Link className="whitespace-nowrap text-[15px] font-medium text-cream/90 underline underline-offset-4" to="/">Home</Link>
              <Link className="whitespace-nowrap text-[15px] font-medium text-cream/90" to="/#rooms">Rooms</Link>
              <Link className="whitespace-nowrap text-[15px] font-medium text-cream/90" to="/#restaurant">Restaurant</Link>
              <Link className="whitespace-nowrap text-[15px] font-medium text-cream/90" to="/#contact">Contact Us</Link>
            </nav>
            <div className="flex items-center gap-3 max-[800px]:hidden">
              <Link className="shrink-0 whitespace-nowrap rounded-lg bg-gold px-4 py-2.5 text-[15px] font-semibold text-white no-underline hover:bg-gold-hover" to="/rooms">Book Now</Link>
              <Link className="shrink-0 whitespace-nowrap rounded-lg border border-white/25 px-3.5 py-2.5 text-[15px] font-medium text-cream no-underline hover:bg-white/10" to="/login">Login</Link>
              <Link className="shrink-0 whitespace-nowrap rounded-lg border border-white/25 px-3.5 py-2.5 text-[15px] font-medium text-cream no-underline hover:bg-white/10" to="/register">Sign Up</Link>
            </div>
          </div>
        </header>
        <main className={`relative flex ${isAuthPage ? 'min-h-[calc(100svh-clamp(4.5rem,8vw,5.8125rem))] items-center py-3' : 'min-h-[calc(100vh-93px)] pt-[clamp(2.5rem,5.2vw,5.4375rem)] max-[600px]:min-h-[calc(100vh-76px)] max-[600px]:pt-10'} w-full justify-center overflow-x-hidden overflow-y-auto px-[clamp(1rem,4vw,4rem)] pb-4 max-[600px]:px-4`}>
          <img className="pointer-events-none absolute right-0 top-0 h-full w-[min(40vw,33.75rem)] object-cover object-left opacity-30 max-[600px]:w-[min(32vw,12rem)]" src="/images/login%20elements/subtle%20art%20right.png" alt="" aria-hidden="true" />
          <ErrorBox message={error} />
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <div className="min-w-0 w-full">
        <header className="site-nav sticky top-0 z-20 border-b border-white/10 text-cream shadow-[0_4px_18px_rgba(30,45,74,.18)]">
          <div className="mx-auto grid min-h-[76px] max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center gap-5 px-9 py-3 max-[1200px]:gap-4 max-[1200px]:px-7 max-[800px]:grid-cols-[1fr_auto] max-[800px]:gap-3 max-[800px]:px-5 max-[500px]:gap-x-2.5 max-[500px]:gap-y-2.5 max-[500px]:p-3">
            <div className="flex min-w-0 items-center gap-3 max-[1200px]:gap-2 max-[500px]:gap-1.5">
              <Link className="flex items-center gap-[11px] whitespace-nowrap text-[15px] font-semibold tracking-tight text-cream no-underline max-[1200px]:text-[14px] max-[500px]:gap-[7px] max-[500px]:text-xs" to={staff ? '/overview' : '/rooms'}>
                <img className="block w-[clamp(7.5rem,13vw,10.625rem)] max-[500px]:w-[7.25rem]" src="/images/login%20elements/logo%20title%20white%20navbar.png" alt="LA Illustrada Hotel" />
              </Link>
            </div>
            {staff ? (
              <span className="justify-self-center text-sm font-medium text-gold-soft max-[800px]:hidden">{deskLabel(user!.role)}</span>
            ) : (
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
            )}
            <div className="flex min-w-0 items-center justify-end gap-4 max-[1200px]:gap-2.5 max-[800px]:col-start-2 max-[800px]:row-start-1 max-[500px]:gap-1.5">
              {!user && (
                <>
                  <Link className="inline-flex min-h-[36px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-gold bg-gold px-4 py-2 text-[15px] font-semibold leading-[1.35] text-white no-underline transition hover:bg-gold-hover max-[1000px]:hidden" to="/rooms">
                    Book Now
                  </Link>
                  <Link className="inline-flex min-h-[36px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-white/25 bg-transparent px-4 py-2 text-[15px] font-medium leading-[1.35] text-cream no-underline transition hover:bg-white/10 max-[1000px]:hidden" to="/login">
                    Login
                  </Link>
                  <Link className="inline-flex min-h-[36px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-white/25 bg-transparent px-4 py-2 text-[15px] font-medium leading-[1.35] text-cream no-underline transition hover:bg-white/10 max-[1000px]:hidden" to="/register">
                    Sign Up
                  </Link>
                </>
              )}
              {user && (
                <>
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
                        {admin ? 'Admin' : user.role === 'restaurant_staff' ? 'Restaurant' : 'Front desk'}
                      </span>
                    )}
                  </Link>
                  <button
                    className="min-h-9 border-0 bg-transparent p-2 text-gold-soft hover:text-white"
                    title="Sign out"
                    aria-label="Sign out"
                    onClick={() => {
                      void logout().catch((e) => setError(e.message));
                    }}
                  >
                    <LogOut size={18} />
                  </button>
                </>
              )}
            </div>
          </div>
          {staff && (
            <nav
              className="flex flex-wrap items-center justify-center gap-1 border-t border-white/15 px-4 pb-3.5 pt-2 max-[800px]:justify-start max-[800px]:flex-nowrap max-[800px]:gap-1 max-[800px]:overflow-auto max-[800px]:px-4"
              aria-label="Staff navigation"
            >
              <NavLink
                className={() => boardLinkClass(boardIsActive(location.pathname, location.search, 'all'))}
                to="/overview"
                title="All boards"
              >
                <LayoutDashboard size={15} />
                Today
              </NavLink>
              <NavLink
                className={() => boardLinkClass(boardIsActive(location.pathname, location.search, 'active'))}
                to="/overview?board=active"
                title="Active reservations and ongoing stays"
              >
                <Activity size={15} />
                Active
              </NavLink>
              <NavLink
                className={() => boardLinkClass(boardIsActive(location.pathname, location.search, 'done'))}
                to="/overview?board=done"
                title="Completed stays and visits"
              >
                <CheckCircle2 size={15} />
                Completed
              </NavLink>
              <NavLink
                className={() => boardLinkClass(boardIsActive(location.pathname, location.search, 'cancelled'))}
                to="/overview?board=cancelled"
                title="Cancelled and no-show"
              >
                <Ban size={15} />
                Cancelled
              </NavLink>
              {(user.role === 'hotel_staff' || admin) && (
                <NavLink
                  className={() => boardLinkClass(boardIsActive(location.pathname, location.search, 'cleaning'))}
                  to="/overview?board=cleaning"
                  title="Rooms needing cleaning"
                >
                  <Sparkles size={15} />
                  Cleaning
                </NavLink>
              )}
              <span className="mx-1 hidden h-4 w-px bg-white/20 sm:block" aria-hidden="true" />
              <NavLink
                className={() => {
                  const active = location.pathname.startsWith('/reservations');
                  return `flex items-center gap-[7px] whitespace-nowrap px-3 py-2 text-xs text-gold-soft hover:text-white ${
                    active ? 'bg-navy-mid text-white' : ''
                  }`;
                }}
                to="/reservations"
              >
                <ClipboardList size={15} />
                Reservations
              </NavLink>
              <NavLink
                className={({ isActive }) =>
                  `flex items-center gap-[7px] whitespace-nowrap px-3 py-2 text-xs text-gold-soft hover:text-white ${
                    isActive ? 'bg-navy-mid text-white' : ''
                  }`
                }
                to="/walk-in"
              >
                <UserPlus size={15} />
                Walk-in
              </NavLink>
              {(user.role === 'restaurant_staff' || admin) && (
                <NavLink
                  className={({ isActive }) =>
                    `flex items-center gap-[7px] whitespace-nowrap px-3 py-2 text-xs text-gold-soft hover:text-white ${
                      isActive ? 'bg-navy-mid text-white' : ''
                    }`
                  }
                  to="/manage/tables"
                >
                  <LayoutGrid size={15} />
                  Tables
                </NavLink>
              )}
              {admin && (
                <NavLink
                  className={({ isActive }) =>
                    `flex items-center gap-[7px] whitespace-nowrap px-3 py-2 text-xs text-gold-soft hover:text-white ${
                      isActive ? 'bg-navy-mid text-white' : ''
                    }`
                  }
                  to="/manage/users"
                >
                  <Users size={15} />
                  Team
                </NavLink>
              )}
            </nav>
          )}
        </header>
        <main className="mx-auto w-full max-w-[1280px] rounded-none px-9 pb-16 pt-10 font-sans text-navy max-[1200px]:p-7 max-[800px]:px-5 max-[800px]:py-[25px] max-[500px]:px-4 max-[500px]:py-[22px] [&_label:not([class*'flex-row'])]:flex [&_label:not([class*'flex-row'])]:flex-col [&_label:not([class*'flex-row'])]:gap-1.5">
          <ErrorBox message={error} />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
