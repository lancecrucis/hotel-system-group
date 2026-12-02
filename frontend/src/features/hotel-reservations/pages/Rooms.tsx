import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  BadgeCheck,
  BedDouble,
  CalendarRange,
  Coffee,
  Crown,
  Eye,
  KeyRound,
  Search,
  Sparkles,
  UsersRound,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthContext';
import { useQuery } from '../../../hooks/useQuery';
import type { Reservation, Room } from '../../../types/models';
import { ErrorBox, Empty, Loading } from '../../../components/ui/common';
import { RoomDetailsModal } from '../components/RoomDetailsModal';
import { ChatWidget } from '../../landing/components/ChatWidget';
import { day, dateLabel, label, money } from '../../../utils/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

function roomImage(room: Pick<Room, 'room_number' | 'room_type' | 'bed_count' | 'image_url'>) {
  const roomSpecificImages: Record<string, string> = {
    '101': '/images/rooms/deluxe-king.webp',
    '102': '/images/rooms/deluxe-twin.webp',
    '103': '/images/rooms/deluxe-king-view.png',
    '201': '/images/rooms/executive-suite-view.png',
    '202': '/images/rooms/deluxe-twin-view.png',
    '301': '/images/rooms/family-suite-view.png',
    '302': '/images/rooms/family-suite.webp',
    '401': '/images/rooms/executive-suite.webp',
    '104': '/images/rooms/garden-queen-104.png',
    '203': '/images/rooms/balcony-king-203.png',
    '303': '/images/rooms/junior-suite-303.png',
    '402': '/images/rooms/family-room-402.png',
    '403': '/images/rooms/blue-triple-suite-403.png',
    '404': '/images/rooms/navy-family-room-404.png',
  };
  if (roomSpecificImages[room.room_number]) return roomSpecificImages[room.room_number];
  const type = room.room_type.toLowerCase();
  if (type.includes('executive')) return '/images/rooms/executive-suite.webp';
  if (type.includes('family')) return '/images/rooms/family-suite.webp';
  if (type.includes('twin') || room.bed_count > 1) return '/images/rooms/deluxe-twin.webp';
  return '/images/rooms/deluxe-king.webp';
}

function toDate(value: string) {
  return value ? new Date(`${value}T12:00:00`) : undefined;
}

function toISO(date: Date | undefined) {
  return date ? format(date, 'yyyy-MM-dd') : '';
}

function RoomCard({ room, onSelect }: { room: Room; onSelect: (room: Room) => void }) {
  const fullyBooked = room.availability_reason === 'fully_booked';
  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="relative aspect-[4/3] overflow-hidden bg-surface">
        <img
          className={cn(
            'h-full w-full object-cover transition duration-500',
            room.available ? 'group-hover:scale-[1.03]' : fullyBooked ? 'saturate-[.6]' : 'grayscale opacity-55',
          )}
          src={room.image_url || roomImage(room)}
          alt={`${room.room_type}, room ${room.room_number}`}
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = roomImage(room);
          }}
        />
        {!room.available && (
          <>
            <span className={cn('absolute inset-0', fullyBooked ? 'bg-navy-deep/40' : 'bg-navy/30')} aria-hidden="true" />
            <Badge
              className={cn(
                'absolute bottom-3 left-3 gap-1.5 px-3 py-1.5',
                fullyBooked ? 'border-red-700 bg-red-700 text-white' : 'border-border bg-white text-navy',
              )}
            >
              {fullyBooked ? <KeyRound size={12} /> : <BadgeCheck size={12} />}
              {fullyBooked ? 'Fully booked' : 'Unavailable'}
            </Badge>
          </>
        )}
        <Badge className="absolute right-3 top-3 bg-white text-navy shadow-sm">
          {room.rating_count ? (
            <>
              <Sparkles size={12} className="fill-gold text-gold" /> {room.rating.toFixed(1)} ({room.rating_count})
            </>
          ) : (
            'New'
          )}
        </Badge>
      </div>
      <CardContent className="flex flex-1 flex-col p-5">
        <h3 className="flex items-center gap-2 truncate text-lg font-semibold text-navy">
          {room.room_type}
          {room.rating >= 4.9 && <Crown size={14} className="shrink-0 text-gold" />}
        </h3>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><UsersRound size={12} /> {room.capacity}</span>
          <span className="inline-flex items-center gap-1"><BedDouble size={12} /> {room.bed_count} {room.bed_type}</span>
          {room.has_wifi && <span className="inline-flex items-center gap-1"><Wifi size={12} /> Wi-Fi</span>}
          {room.breakfast_included && <span className="inline-flex items-center gap-1"><Coffee size={12} /> Breakfast</span>}
        </p>
        <CardFooter className="mt-5 flex items-end justify-between gap-3 border-t border-border-soft p-0 pt-4">
          <div>
            <p className="text-lg font-semibold text-navy">{money(room.price_per_night)}</p>
            <p className="text-[11px] text-muted">per night</p>
          </div>
          <Button
            variant={room.available ? 'default' : 'secondary'}
            className="min-h-10 bg-gold px-4 text-white hover:bg-gold-hover"
            disabled={!room.available}
            aria-label={!room.available ? `${fullyBooked ? 'Fully booked' : 'Unavailable'}: ${room.room_type}, room ${room.room_number}` : undefined}
            onClick={() => onSelect(room)}
          >
            <Eye size={15} />
            {room.available ? 'View room' : fullyBooked ? 'Full' : 'N/A'}
          </Button>
        </CardFooter>
      </CardContent>
    </Card>
  );
}

function RoomSection({ title, subtitle, rooms, onSelect }: { title: string; subtitle: string; rooms: Room[]; onSelect: (room: Room) => void }) {
  if (!rooms.length) return null;
  return (
    <section className="mt-10" aria-label={title}>
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-navy">{title}</h2>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
        </div>
        <Badge variant="outline">{rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}</Badge>
      </div>
      <div className="grid grid-cols-3 gap-6 max-[1200px]:grid-cols-2 max-[500px]:grid-cols-1">
        {rooms.map((room) => (
          <RoomCard key={room.id} room={room} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
}

export function Rooms() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const paramsCheckIn = searchParams.get('check_in') || '';
  const paramsCheckOut = searchParams.get('check_out') || '';
  const paramsGuests = searchParams.get('guests') || '';
  const initial = {
    room_type: searchParams.get('room_type') || '',
    check_in: /^\d{4}-\d{2}-\d{2}$/.test(paramsCheckIn) ? paramsCheckIn : day(1),
    check_out: /^\d{4}-\d{2}-\d{2}$/.test(paramsCheckOut) ? paramsCheckOut : day(2),
    guests: /^\d+$/.test(paramsGuests) && Number(paramsGuests) >= 1 ? String(Math.min(6, Number(paramsGuests))) : '2',
  };
  const [filters, setFilters] = useState(initial);
  const [search, setSearch] = useState(initial);
  const [selected, setSelected] = useState<Room | null>(null);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkOutOpen, setCheckOutOpen] = useState(false);

  const query = useQuery<{ rooms: Room[]; room_types: string[] }>(`/hotel/rooms?${new URLSearchParams({ ...search, include_unavailable: 'true' })}`);
  const bookings = useQuery<{ reservations: Reservation[] }>('/reservations?type=hotel', 30000);
  const today = day();
  const filtersReady = Boolean(filters.check_in && filters.check_out && filters.check_out > filters.check_in);
  const currentBookings = user?.role === 'customer'
    ? bookings.data?.reservations.filter((reservation) =>
        reservation.hotel &&
        ['pending', 'confirmed', 'checked_in'].includes(reservation.status) &&
        reservation.hotel.check_out >= today,
      ) ?? []
    : [];
  const availableRooms = query.data?.rooms.filter((room) => room.available) ?? [];
  const fullyBookedRooms = query.data?.rooms.filter((room) => room.availability_reason === 'fully_booked') ?? [];
  const unavailableRooms = query.data?.rooms.filter((room) => room.availability_reason === 'unavailable') ?? [];
  const popularRooms = [...availableRooms]
    .filter((room) => room.rating_count > 0)
    .sort((a, b) => b.rating - a.rating || b.rating_count - a.rating_count)
    .slice(0, 3);
  const suites = availableRooms.filter((room) => room.room_type.toLowerCase().includes('suite'));
  const nonSuites = availableRooms.filter((room) => !room.room_type.toLowerCase().includes('suite'));
  const roomSections = [
    { title: 'Most popular by guest rating', subtitle: 'Top rated available rooms, based on guest reviews', rooms: popularRooms },
    { title: 'Great for two', subtitle: 'Comfortable stays for couples and solo travelers', rooms: nonSuites.filter((room) => room.capacity === 2) },
    { title: 'Room to share', subtitle: 'Extra beds and space for family or friends', rooms: nonSuites.filter((room) => room.capacity >= 3) },
    { title: 'Suites with extra space', subtitle: 'Roomier layouts for a longer stay', rooms: suites },
    { title: 'Fully booked', subtitle: 'Available rooms are all reserved for your selected dates', rooms: fullyBookedRooms },
    { title: 'Unavailable', subtitle: 'These rooms are currently unavailable for booking', rooms: unavailableRooms },
  ];

  function searchRooms(e: FormEvent) {
    e.preventDefault();
    if (!filtersReady) return;
    setSearch({ ...filters });
    query.reload();
  }

  const checkInDate = toDate(filters.check_in);
  const checkOutDate = toDate(filters.check_out);

  return (
    <div className="min-h-[calc(100vh-160px)] bg-cream">
      <Card className="mx-auto max-w-[1100px] border-white/10 bg-navy p-2.5 text-cream shadow-xl">
        <form
          className="grid grid-cols-[1.2fr_1.2fr_.8fr_auto] gap-2 max-[900px]:grid-cols-2 max-[520px]:grid-cols-1"
          onSubmit={searchRooms}
          aria-label="Search rooms"
        >
          <div className="flex min-h-[76px] flex-col justify-center gap-1.5 rounded-xl border-2 border-white/20 bg-white px-5 shadow-sm">
            <Label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
              <KeyRound size={13} /> Room type
            </Label>
            <Select value={filters.room_type || 'all'} onValueChange={(value) => setFilters({ ...filters, room_type: value === 'all' ? '' : value })}>
              <SelectTrigger className="h-auto min-h-0 border-0 bg-transparent px-0 py-0 shadow-none focus:ring-0">
                <SelectValue placeholder="All room types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All room types</SelectItem>
                {(query.data?.room_types ?? []).map((type) => (
                  <SelectItem key={type} value={type}>{type}</SelectItem>
                ))}
                {filters.room_type && !(query.data?.room_types ?? []).includes(filters.room_type) && (
                  <SelectItem value={filters.room_type}>{filters.room_type}</SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          <Popover open={checkInOpen} onOpenChange={setCheckInOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex min-h-[76px] flex-col items-start justify-center gap-1.5 rounded-xl border-2 border-white/20 bg-white px-5 text-left shadow-sm"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <CalendarRange size={13} /> Check-in
                </span>
                <span className="text-sm font-semibold text-navy">{checkInDate ? format(checkInDate, 'EEE, MMM d') : 'Pick a date'}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={checkInDate}
                onSelect={(date) => {
                  if (!date) return;
                  const iso = toISO(date);
                  setFilters((c) => ({ ...c, check_in: iso }));
                  setCheckInOpen(false);
                }}
                disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
              />
            </PopoverContent>
          </Popover>

          <Popover open={checkOutOpen} onOpenChange={setCheckOutOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex min-h-[76px] flex-col items-start justify-center gap-1.5 rounded-xl border-2 border-white/20 bg-white px-5 text-left shadow-sm"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <CalendarRange size={13} /> Check-out
                </span>
                <span className="text-sm font-semibold text-navy">{checkOutDate ? format(checkOutDate, 'EEE, MMM d') : 'Pick a date'}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={checkOutDate}
                onSelect={(date) => {
                  if (!date) return;
                  setFilters((c) => ({ ...c, check_out: toISO(date) }));
                  setCheckOutOpen(false);
                }}
                disabled={(date) => !checkInDate || date <= checkInDate}
              />
            </PopoverContent>
          </Popover>

          <Button type="submit" size="lg" className="min-h-[76px] rounded-xl bg-gold px-7 text-base text-white hover:bg-gold-hover" disabled={query.loading || !filtersReady}>
            <Search size={18} />
            Find a room
          </Button>
        </form>
      </Card>

      <div className="mx-auto my-8 flex max-w-[1100px] flex-wrap items-end justify-between gap-4">
        <div>
          <p className="section-label">Stay</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">
            {currentBookings.length ? 'Your current bookings' : 'Find your stay'}
          </h1>
          {!currentBookings.length && <p className="mt-1 text-sm text-muted">Choose a room that suits your trip</p>}
        </div>
        <Badge variant="outline">{availableRooms.length} available</Badge>
      </div>

      <div className="mx-auto max-w-[1100px] px-0">
        {currentBookings.length > 0 && (
          <section className="mb-8" aria-label="Current hotel bookings">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {currentBookings.map((booking) => (
                <Card key={booking.id} className="flex min-w-0 gap-3 p-3">
                  <img
                    className="h-24 w-24 shrink-0 rounded-lg object-cover"
                    src={booking.hotel!.image_url || roomImage({ ...booking.hotel!, bed_count: 1 })}
                    alt={`${booking.hotel!.room_type}, room ${booking.hotel!.room_number}`}
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = roomImage({ ...booking.hotel!, bed_count: 1 });
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <Badge className="bg-navy text-white">Current stay</Badge>
                      <Badge variant="gold">{label(booking.status)}</Badge>
                    </div>
                    <h2 className="truncate text-sm font-semibold text-navy">{booking.hotel!.room_type} · {booking.hotel!.room_number}</h2>
                    <p className="mt-1 text-xs text-muted">{dateLabel(booking.hotel!.check_in)} – {dateLabel(booking.hotel!.check_out)}</p>
                    <Link className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-navy underline-offset-2 hover:underline" to={`/reservations/${booking.id}`}>
                      {booking.reservation_reference} <ArrowUpRight size={12} />
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        )}

        <ErrorBox message={query.error} />
        {query.loading ? (
          <Loading />
        ) : (
          <div>
            {roomSections.map((section) => (
              <RoomSection key={section.title} {...section} onSelect={setSelected} />
            ))}
          </div>
        )}
        {!query.loading && !query.error && (query.data?.rooms.length ?? 0) === 0 && (
          <Empty title="No rooms available" />
        )}
      </div>

      {selected && (
        <RoomDetailsModal
          key={selected.id}
          room={selected}
          initialStay={{ checkIn: search.check_in, checkOut: search.check_out }}
          initialGuests={Number(search.guests)}
          onClose={() => setSelected(null)}
        />
      )}
      <ChatWidget />
    </div>
  );
}
