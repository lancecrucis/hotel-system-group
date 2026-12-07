import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BadgeCheck,
  BedDouble,
  CalendarRange,
  Coffee,
  KeyRound,
  Search,
  UsersRound,
  Wifi,
} from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import type { Room } from '../../../types/models';
import { ErrorBox, Empty, Loading } from '../../../components/ui/common';

import { ChatWidget } from '../../landing/components/ChatWidget';
import { day, money } from '../../../utils/format';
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

export function roomImage(room: Pick<Room, 'room_number' | 'room_type' | 'bed_count' | 'image_url'>) {
  const roomSpecificImages: Record<string, string> = {
    '101': '/images/rooms/deluxe-king.webp',
    '102': '/images/rooms/deluxe-twin.webp',
    '103': '/images/rooms/deluxe-king-view.png',
    '201': '/images/rooms/executive-suite-view.png',
    '202': '/images/rooms/deluxe-twin-view.png',
    '301': '/images/rooms/family-suite-view.png',
    '302': '/images/rooms/family-suite.webp',
    '401': '/images/rooms/executive-suite.webp',
    '402': '/images/rooms/family-room-402.png',
    '403': '/images/rooms/blue-triple-suite-403.png',
    '404': '/images/rooms/navy-family-room-404.png',
  };
  if (roomSpecificImages[room.room_number]) return roomSpecificImages[room.room_number];
  const type = room.room_type.toLowerCase();
  if (type.includes('executive')) return '/images/rooms/executive-suite-view.png';
  if (type.includes('blue triple')) return '/images/rooms/blue-triple-suite-403.png';
  if (type.includes('navy family')) return '/images/rooms/navy-family-room-404.png';
  if (type.includes('family room')) return '/images/rooms/family-room-402.png';
  if (type.includes('family')) return '/images/rooms/family-suite-view.png';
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
      </div>
      <CardContent className="flex flex-1 flex-col p-5">
        <h3 className="flex items-center gap-2 truncate text-lg font-semibold text-navy">
          {room.room_type}
        </h3>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><UsersRound size={12} /> {room.capacity}</span>
          <span className="inline-flex items-center gap-1"><BedDouble size={12} /> {room.bed_count} {room.bed_type}</span>
          {room.has_wifi && <span className="inline-flex items-center gap-1"><Wifi size={12} /> Wi-Fi</span>}
          {room.breakfast_included && <span className="inline-flex items-center gap-1"><Coffee size={12} /> Breakfast</span>}
        </p>
        <CardFooter className="mt-5 flex items-end justify-between gap-3 border-t border-border-soft p-0 pt-4">
          <div>
            <p className="text-lg font-semibold text-navy">{money(room.quote?.total ?? room.price_per_night)}</p>
            <p className="text-[11px] text-muted">{room.quote ? 'total for your stay' : 'per night'}</p>
          </div>
          <Button
            size="sm"
            variant={room.available ? 'default' : 'secondary'}
            disabled={!room.available}
            aria-label={!room.available ? `${fullyBooked ? 'Fully booked' : 'Unavailable'}: ${room.room_type}, room ${room.room_number}` : undefined}
            onClick={() => onSelect(room)}
          >
            {room.available ? 'Select room' : fullyBooked ? 'Sold out for these dates' : 'Unavailable'}
          </Button>
        </CardFooter>
      </CardContent>
    </Card>
  );
}

function RoomSection({ id, title, subtitle, rooms, onSelect }: { id: string; title: string; subtitle: string; rooms: Room[]; onSelect: (room: Room) => void }) {
  if (!rooms.length) return null;
  return (
    <section id={id} className="mt-10 scroll-mt-28" aria-label={title}>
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
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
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

  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkOutOpen, setCheckOutOpen] = useState(false);

  const query = useQuery<{ rooms: Room[]; room_types: string[] }>(`/hotel/rooms?${new URLSearchParams(search)}`);
  const filtersReady = Boolean(filters.check_in && filters.check_out && filters.check_out > filters.check_in);
  const availableRooms = query.data?.rooms.filter((room) => room.available) ?? [];
  const fullyBookedRooms = query.data?.rooms.filter((room) => room.availability_reason === 'fully_booked') ?? [];
  const unavailableRooms = query.data?.rooms.filter((room) => room.availability_reason === 'unavailable') ?? [];
  const roomSections = [
    { id: 'for-two', title: 'For two', subtitle: 'Comfortable rooms for one or two guests.', rooms: availableRooms.filter((room) => room.capacity <= 2) },
    { id: 'small-groups', title: 'Friends & small families', subtitle: 'More room for three or four guests.', rooms: availableRooms.filter((room) => room.capacity >= 3 && room.capacity <= 4) },
    { id: 'families', title: 'Families & groups', subtitle: 'Shared stays with space for five or six guests.', rooms: availableRooms.filter((room) => room.capacity >= 5) },
    { id: 'fully-booked', title: 'Fully booked', subtitle: 'Available rooms are all reserved for your selected dates.', rooms: fullyBookedRooms },
    { id: 'unavailable', title: 'Unavailable', subtitle: 'These room categories are currently unavailable for booking.', rooms: unavailableRooms },
  ];

  function searchRooms(e: FormEvent) {
    e.preventDefault();
    if (!filtersReady) return;
    setSearchParams(new URLSearchParams(filters));
    setSearch({ ...filters });
    query.reload();
  }

  const checkInDate = toDate(filters.check_in);
  const checkOutDate = toDate(filters.check_out);

  return (
    <div className="min-h-[calc(100vh-160px)] bg-cream">
      <Card className="mx-auto max-w-[1100px] border-white/10 bg-navy p-2.5 text-cream shadow-xl">
        <form
          className="grid grid-cols-[1.2fr_1fr_1fr_.7fr_auto] gap-2 max-[900px]:grid-cols-2 max-[520px]:grid-cols-1"
          onSubmit={searchRooms}
          aria-label="Search rooms"
        >
          <div className="flex min-h-[76px] flex-col items-start justify-center gap-1.5 rounded-xl border-2 border-white/20 bg-white px-5 text-left shadow-sm">
            <Label className="flex flex-row w-full items-center justify-start gap-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-muted">
              <KeyRound size={13} /> Room type
            </Label>
            <Select value={filters.room_type || 'all'} onValueChange={(value) => setFilters({ ...filters, room_type: value === 'all' ? '' : value })}>
              <SelectTrigger className="h-auto min-h-0 w-full justify-start border-0 bg-transparent px-0 py-0 text-left shadow-none focus:ring-0 [&>span:first-child]:!text-left">
                <SelectValue className="flex-1 !text-left" placeholder="All room types" />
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
              <Button
                type="button"
                size="choice"
                variant="outline"
                className="w-full flex-col items-start justify-center gap-1.5 text-left shadow-sm"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <CalendarRange size={13} /> Check-in
                </span>
                <span className="text-sm font-semibold text-navy">{checkInDate ? format(checkInDate, 'EEE, MMM d') : 'Pick a date'}</span>
              </Button>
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
              <Button
                type="button"
                size="choice"
                variant="outline"
                className="w-full flex-col items-start justify-center gap-1.5 text-left shadow-sm"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <CalendarRange size={13} /> Check-out
                </span>
                <span className="text-sm font-semibold text-navy">{checkOutDate ? format(checkOutDate, 'EEE, MMM d') : 'Pick a date'}</span>
              </Button>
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

          <div className="flex min-h-[76px] flex-col items-start justify-center gap-1.5 rounded-xl border-2 border-white/20 bg-white px-5 text-left shadow-sm">
            <Label htmlFor="room-guest-count" className="flex flex-row w-full items-center justify-start gap-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-muted">
              <UsersRound size={13} /> Guests
            </Label>
            <Select value={filters.guests} onValueChange={(value) => setFilters({ ...filters, guests: value })}>
              <SelectTrigger id="room-guest-count" className="h-auto min-h-0 w-full justify-start border-0 bg-transparent px-0 py-0 text-left shadow-none focus:ring-0 [&>span:first-child]:!text-left">
                <SelectValue className="flex-1 !text-left" placeholder="Select guests" />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 6 }, (_, index) => String(index + 1)).map((count) => (
                  <SelectItem key={count} value={count}>
                    {count} {count === '1' ? 'guest' : 'guests'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button type="submit" size="choice" className="w-full max-[900px]:col-span-2 max-[520px]:col-span-1" disabled={query.loading || !filtersReady}>
            <Search size={18} />
            Find a room
          </Button>
        </form>
      </Card>

      <div className="mx-auto max-w-[1100px] px-0">
        <ErrorBox message={query.error} />
        {!query.loading && availableRooms.length > 0 && <nav className="mt-6 flex flex-wrap gap-2" aria-label="Room categories">
          {roomSections.filter((section) => section.rooms.length > 0 && !['fully-booked', 'unavailable'].includes(section.id)).map((section) => <a key={section.id} href={`#${section.id}`} className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-navy transition hover:border-gold hover:bg-surface">{section.title} <span className="ml-1 text-muted">{section.rooms.length}</span></a>)}
        </nav>}
        {query.loading ? (
          <Loading />
        ) : (
          <div>
            {roomSections.map((section) => (
              <RoomSection key={section.title} {...section} onSelect={room => navigate('/rooms/'+room.id+'/checkout?'+new URLSearchParams(search))} />
            ))}
          </div>
        )}
        {!query.loading && !query.error && (query.data?.rooms.length ?? 0) === 0 && (
          <Empty title="No rooms available" />
        )}
      </div>

      <ChatWidget />
    </div>
  );
}
