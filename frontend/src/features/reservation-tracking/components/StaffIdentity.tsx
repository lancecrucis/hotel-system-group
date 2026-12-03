import { Link } from 'react-router-dom';
import { BadgeCheck, IdCard, LayoutDashboard, UserPlus, ClipboardList } from 'lucide-react';
import type { User } from '../../../types/models';

const ROLE_LABELS: Record<User['role'], string> = {
  admin: 'Administrator',
  hotel_staff: 'Hotel front desk',
  restaurant_staff: 'Restaurant desk',
  customer: 'Guest',
};

const ROLE_BLURB: Record<User['role'], string> = {
  admin: 'Full access to hotel operations, dining, and team settings.',
  hotel_staff: 'Arrivals, departures, room assignment, and housekeeping.',
  restaurant_staff: 'Dining arrivals, seating, and table management.',
  customer: 'Personal bookings only.',
};

const deskLabel = (role: User['role']) =>
  role === 'admin'
    ? 'Hotel administration'
    : role === 'restaurant_staff'
      ? 'Restaurant desk'
      : 'Hotel front desk';

const shortId = (id: string) => id.replace(/-/g, '').slice(0, 8).toUpperCase();

/** Staff identity card: who is on duty, their desk, and the actions they own. */
export function StaffIdentity({ user }: { user: User }) {
  const name = `${user.first_name} ${user.last_name}`.trim();
  const quickLinks = [
    { to: '/overview', label: 'Today board', icon: LayoutDashboard },
    { to: '/reservations', label: 'All reservations', icon: ClipboardList },
    { to: '/walk-in', label: 'New walk-in', icon: UserPlus },
    ...(user.role === 'hotel_staff' || user.role === 'admin'
      ? [{ to: '/overview#rooms', label: 'Rooms & housekeeping', icon: BadgeCheck }]
      : []),
    ...(user.role === 'restaurant_staff' || user.role === 'admin'
      ? [{ to: '/manage/tables', label: 'Table management', icon: BadgeCheck }]
      : []),
    ...(user.role === 'admin' ? [{ to: '/manage/users', label: 'Team access', icon: BadgeCheck }] : []),
  ];

  return (
    <section
      aria-label="Signed-in staff"
      className="rounded-xl border border-[#d4c4b0] bg-[#faf9f7] p-5 shadow-[0_8px_24px_rgba(84,34,14,.055)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {user.profile_image ? (
            <img
              className="h-14 w-14 shrink-0 rounded-full border-2 border-[#b08d57] object-cover"
              src={user.profile_image}
              alt=""
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-[#b08d57] bg-[#f4f1ec] font-sans text-xl font-semibold text-[#1e2d4a]">
              {user.first_name.charAt(0).toUpperCase()}
              {user.last_name.charAt(0)?.toUpperCase() ?? ''}
            </div>
          )}
          <div className="min-w-0">
            <p className="m-0 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[.12em] text-[#b08d57]">
              <IdCard size={14} aria-hidden="true" />
              On duty
            </p>
            <h2 className="m-0 truncate font-sans text-xl font-semibold tracking-[-.02em] text-[#1e2d4a]">
              {name}
            </h2>
            <p className="mb-0 mt-1 flex flex-wrap items-center gap-2 text-sm text-[#5a6578]">
              <span className="rounded-full border border-[#d4c4b0] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#1e2d4a]">
                {ROLE_LABELS[user.role]}
              </span>
              <span>{deskLabel(user.role)}</span>
              <span className="font-mono text-[11px] tracking-wide text-[#5a6578]" title={user.id}>
                ID {shortId(user.id)}
              </span>
            </p>
            <p className="mb-0 mt-1 text-xs text-[#5a6578]">{ROLE_BLURB[user.role]}</p>
          </div>
        </div>
        <Link
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#d4c4b0] bg-white px-4 py-2 text-xs font-semibold text-[#1e2d4a] no-underline transition hover:border-[#b08d57] hover:bg-[#f4f1ec]"
          to="/profile"
        >
          Edit profile
        </Link>
      </div>

      <div className="mt-4 border-t border-[#e8edf5] pt-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[.1em] text-[#5a6578]">Desk shortcuts</p>
        <div className="flex flex-wrap gap-2">
          {quickLinks.map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.to + link.label}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4c4b0] bg-white px-3 py-2 text-xs font-semibold text-[#1e2d4a] no-underline transition hover:border-[#1e2d4a] hover:bg-[#f4f1ec]"
                to={link.to}
              >
                <Icon size={14} aria-hidden="true" />
                {link.label}
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
