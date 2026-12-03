import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  MapPin,
  Star,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { useQuery } from '../../../hooks/useQuery';
import { useAuth } from '../../../app/providers/AuthContext';
import type { Room, Settings } from '../../../types/models';
import { day, money } from '../../../utils/format';
import { LandingNav } from '../components/LandingNav';
import { ChatWidget } from '../components/ChatWidget';
import { Button } from '@/components/ui/button';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ImageExpansionSlider } from '@/components/ui/image-expansion';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { Reveal } from '../components/motion';

const HOTEL_NAME = 'La Illustrada';

const fallbackRooms = [
  {
    room_type: 'Deluxe King',
    description: 'King bed, quiet layout, and a calm corner for slow mornings.',
    price_per_night: '4500',
    capacity: 2,
    bed_count: 1,
    bed_type: 'King',
    image: '/images/rooms/deluxe-king.webp',
    rating: 4.9,
    rating_count: 24,
  },
  {
    room_type: 'Family Suite',
    description: 'Separate lounge space for families who want room to spread out.',
    price_per_night: '6500',
    capacity: 4,
    bed_count: 2,
    bed_type: 'Queen',
    image: '/images/rooms/family-suite.webp',
    rating: 4.8,
    rating_count: 18,
  },
  {
    room_type: 'Executive Suite',
    description: 'Our largest stay with a private lounge and terrace over the garden.',
    price_per_night: '8500',
    capacity: 2,
    bed_count: 1,
    bed_type: 'King',
    image: '/images/rooms/executive-suite.webp',
    rating: 5.0,
    rating_count: 12,
  },
  {
    room_type: 'Deluxe Twin',
    description: 'Two comfortable beds and a bright layout for easy shared stays.',
    price_per_night: '5200',
    capacity: 3,
    bed_count: 2,
    bed_type: 'Twin',
    image: '/images/rooms/deluxe-twin.webp',
    rating: 4.7,
    rating_count: 16,
  },
  {
    room_type: 'Garden Queen',
    description: 'A quiet queen room with a soft garden outlook and morning light.',
    price_per_night: '4800',
    capacity: 2,
    bed_count: 1,
    bed_type: 'Queen',
    image: '/images/rooms/garden-queen-104.png',
    rating: 4.6,
    rating_count: 11,
  },
];

type RoomCard = {
  type: string;
  description: string;
  price: string;
  capacity: number;
  bedCount: number;
  bedType: string;
  image: string;
  rating: number;
  ratingCount: number;
};

function roomImage(room: Room) {
  const type = room.room_type.toLowerCase();
  if (type.includes('executive')) return '/images/rooms/executive-suite.webp';
  if (type.includes('family')) return '/images/rooms/family-suite.webp';
  if (type.includes('twin') || room.bed_count > 1) return '/images/rooms/deluxe-twin.webp';
  return '/images/rooms/deluxe-king.webp';
}

function buildCards(rooms: Room[] | null): RoomCard[] {
  const fallbackCards = fallbackRooms.map((r) => ({
    type: r.room_type,
    description: r.description,
    price: r.price_per_night,
    capacity: r.capacity,
    bedCount: r.bed_count,
    bedType: r.bed_type,
    image: r.image,
    rating: r.rating,
    ratingCount: r.rating_count,
  }));

  if (!rooms?.length) return fallbackCards;

  const seen = new Map<string, Room>();
  for (const room of [...rooms].sort((a, b) => Number(a.price_per_night) - Number(b.price_per_night))) {
    if (!seen.has(room.room_type)) seen.set(room.room_type, room);
  }
  const liveCards = [...seen.values()].slice(0, 5).map((room) => ({
    type: room.room_type,
    description: room.description || 'A refined room designed for rest and slow stays.',
    price: room.price_per_night,
    capacity: room.capacity,
    bedCount: room.bed_count,
    bedType: room.bed_type,
    image: room.image_url || roomImage(room),
    rating: room.rating ?? 0,
    ratingCount: room.rating_count ?? 0,
  }));

  const liveTypes = new Set(liveCards.map((card) => card.type));
  const supplementalCards = fallbackCards.filter((card) => !liveTypes.has(card.type));
  return [...liveCards, ...supplementalCards].slice(0, 5);
}

function toDate(value: string) {
  return value ? new Date(`${value}T12:00:00`) : undefined;
}

function toISO(date: Date | undefined) {
  return date ? format(date, 'yyyy-MM-dd') : '';
}

function HeroSearch() {
  const navigate = useNavigate();
  const [checkIn, setCheckIn] = useState<Date | undefined>(toDate(day(7)));
  const [checkOut, setCheckOut] = useState<Date | undefined>(toDate(day(9)));
  const [guests, setGuests] = useState('2');

  useEffect(() => {
    if (!checkIn || !checkOut) return;
    if (checkOut <= checkIn) {
      const next = new Date(checkIn);
      next.setDate(next.getDate() + 2);
      setCheckOut(next);
    }
  }, [checkIn, checkOut]);

  function search(e: FormEvent) {
    e.preventDefault();
    if (!checkIn || !checkOut) return;
    const params = new URLSearchParams({
      check_in: toISO(checkIn),
      check_out: toISO(checkOut),
      guests,
    });
    navigate(`/rooms?${params.toString()}`);
  }

  return (
    <Card className="mx-auto w-full max-w-[980px] border-white/20 bg-white/95 p-2.5 shadow-[0_24px_60px_rgba(12,20,36,0.35)] backdrop-blur-md transition focus-within:ring-2 focus-within:ring-gold/40">
      <form
        className="grid grid-cols-[1.1fr_1.1fr_.8fr_auto] gap-2 max-[820px]:grid-cols-2 max-[520px]:grid-cols-1"
        onSubmit={search}
        aria-label="Search rooms"
      >
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "flex min-h-[76px] flex-col items-start justify-center gap-1.5 rounded-xl border-2 border-border px-5 text-left shadow-sm transition hover:border-navy/30",
                !checkIn && "text-muted",
              )}
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                <CalendarDays size={13} /> Check-in
              </span>
              <span className="text-[15px] font-semibold text-navy">
                {checkIn ? format(checkIn, 'EEE, MMM d') : 'Pick a date'}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={checkIn}
              onSelect={setCheckIn}
              disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
            />
          </PopoverContent>
        </Popover>

        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "flex min-h-[76px] flex-col items-start justify-center gap-1.5 rounded-xl border-2 border-border px-5 text-left shadow-sm transition hover:border-navy/30",
                !checkOut && "text-muted",
              )}
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                <CalendarDays size={13} /> Check-out
              </span>
              <span className="text-[15px] font-semibold text-navy">
                {checkOut ? format(checkOut, 'EEE, MMM d') : 'Pick a date'}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={checkOut}
              onSelect={setCheckOut}
              disabled={(date) => !checkIn || date <= checkIn}
            />
          </PopoverContent>
        </Popover>

        <div className="flex min-h-[64px] flex-col justify-center gap-1 rounded-xl border border-border/80 px-4">
          <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
            <Users size={13} /> Guests
          </Label>
          <Select value={guests} onValueChange={setGuests}>
            <SelectTrigger className="h-auto min-h-0 border-0 bg-transparent px-0 py-0 shadow-none focus:ring-0">
              <SelectValue placeholder="Guests" />
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n} {n === 1 ? 'guest' : 'guests'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button type="submit" size="lg" className="min-h-[64px] rounded-xl px-7 text-base">
          Search rooms
        </Button>
      </form>
    </Card>
  );
}

export function Landing() {
  const rooms = useQuery<{ rooms: Room[] }>('/hotel/rooms?guests=1');
  const settings = useQuery<{ settings: Settings }>('/restaurant/settings');
  const { user, loading } = useAuth();
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const target = document.querySelector(hash);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash]);

  const heroRef = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const heroParallax = useTransform(scrollYProgress, [0, 1], ['0%', '7%']);

  const cards = useMemo(() => buildCards(rooms.data?.rooms ?? null), [rooms.data]);
  const openHours = settings.data?.settings;
  const hoursLabel = openHours ? `${openHours.opening_time.slice(0, 5)}–${openHours.closing_time.slice(0, 5)}` : '08:00–22:00';

  return (
    <div id="top" className="bg-cream">
      <LandingNav />

      {/* Hero */}
      <section
        ref={heroRef}
        className="relative isolate flex min-h-[min(88vh,860px)] items-end overflow-hidden bg-navy text-cream"
      >
        {/* Parallax backdrop: drifts slower than the content scrolling over it. */}
        <motion.div
          className="absolute inset-x-0 -top-[10%] h-[120%]"
          style={reducedMotion ? undefined : { y: heroParallax }}
        >
          <img
            className="h-full w-full object-cover object-center"
            src="/images/landing/hero-1920.webp"
            srcSet="/images/landing/hero-800.webp 800w, /images/landing/hero-1280.webp 1280w, /images/landing/hero-1920.webp 1920w"
            sizes="100vw"
            alt="Suite with terrace overlooking the city and garden"
            fetchPriority="high"
          />
        </motion.div>
        <div className="absolute inset-0 bg-gradient-to-r from-navy-deep/90 via-navy-deep/55 to-navy/20" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-navy-deep/85 to-transparent" />

        <div className="relative z-10 mx-auto w-full max-w-[1280px] px-8 pb-16 pt-28 max-[820px]:px-5 max-[820px]:pb-10 max-[820px]:pt-24">
          <Reveal trigger="mount" delay={0.05} y={16}>
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-gold-soft">
              Tagaytay hotel &amp; restaurant
            </p>
          </Reveal>
          <Reveal trigger="mount" delay={0.16} y={20}>
            <h1 className="max-w-[14ch] text-[clamp(2.5rem,5.5vw,4.5rem)] font-bold leading-[1.05] tracking-tight text-white">
              Find your next stay in Tagaytay
            </h1>
          </Reveal>
          <Reveal trigger="mount" delay={0.28} y={16}>
            <p className="mt-5 max-w-[560px] text-lg leading-relaxed text-cream/90">
              Calm modern rooms and garden side dining in one place. Check live availability and book in minutes.
            </p>
          </Reveal>

          <Reveal trigger="mount" delay={0.4} y={24} className="mt-9">
            <HeroSearch />
          </Reveal>

          <Reveal trigger="mount" delay={0.55} y={16}>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-cream/80">
              <span className="inline-flex items-center gap-1.5"><Check size={15} className="text-gold-soft" /> Free cancellation on select dates</span>
              <span className="inline-flex items-center gap-1.5"><Check size={15} className="text-gold-soft" /> Check-in from 3 PM</span>
              <span className="inline-flex items-center gap-1.5"><Star size={15} className="text-gold-soft" /> Rated 4.8 by recent guests</span>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Rooms */}
      <section id="rooms" className="scroll-mt-24 bg-white py-20 max-[820px]:py-14">
        <div className="mx-auto max-w-[1200px] px-8 max-[820px]:px-5">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <Reveal>
              <div>
                <p className="section-label">Stay</p>
                <h2 className="mt-2 text-4xl leading-tight max-[640px]:text-3xl">Rooms made for unhurried stays</h2>
                <p className="mt-2 max-w-[520px] text-base text-muted">
                  Real-time availability, clear pricing, and beds that actually fit your group.
                </p>
              </div>
            </Reveal>
            <Reveal delay={0.1}>
              <Button variant="outline" asChild>
                <Link to="/rooms" className="group">
                  See all rooms <ArrowRight size={16} className="transition-transform duration-300 group-hover:translate-x-0.5" />
                </Link>
              </Button>
            </Reveal>
          </div>

          <div className="mt-10 grid grid-cols-3 gap-7 max-[980px]:grid-cols-2 max-[640px]:grid-cols-1">
            {cards.map((card, index) => (
              <Reveal key={card.type} delay={index * 0.09} className="h-full">
                <Card className="flex h-full flex-col overflow-hidden transition duration-300 hover:-translate-y-1.5 hover:shadow-[0_18px_40px_rgba(30,45,74,0.1)]">
                  <div className="relative aspect-[4/3] overflow-hidden bg-surface">
                    <img className="h-full w-full object-cover transition duration-500 hover:scale-[1.03]" src={card.image} alt={`${card.type} at ${HOTEL_NAME}`} loading="lazy" />
                    {card.ratingCount > 0 && (
                      <Badge className="absolute right-3 top-3 bg-white text-navy shadow-sm">
                        <Star size={12} className="fill-gold text-gold" /> {card.rating.toFixed(1)}
                      </Badge>
                    )}
                  </div>
                  <CardContent className="flex flex-1 flex-col p-5">
                    <CardTitle className="text-xl">{card.type}</CardTitle>
                    <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{card.description}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Badge variant="outline"><Users size={12} /> {card.capacity} guests</Badge>
                      <Badge variant="outline"><BedDouble size={12} /> {card.bedCount} {card.bedType}</Badge>
                    </div>
                    <CardFooter className="mt-5 flex items-end justify-between gap-3 border-t border-border-soft p-0 pt-4">
                      <div>
                        <p className="text-xl font-semibold text-navy">{money(card.price)}</p>
                        <p className="text-xs text-muted">per night</p>
                      </div>
                      <Button asChild className="min-h-10 px-4">
                        <Link to="/rooms">View room</Link>
                      </Button>
                    </CardFooter>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Restaurant */}
      <section id="restaurant" className="scroll-mt-24 bg-navy py-20 text-cream max-[820px]:py-14">
        <div className="mx-auto grid max-w-[1200px] grid-cols-[1.05fr_.95fr] items-center gap-12 px-8 max-[980px]:grid-cols-1 max-[820px]:px-5">
          <div>
            <Reveal x={-24}>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold-soft">The restaurant</p>
              <h2 className="mt-2 text-4xl leading-tight text-white max-[640px]:text-3xl">Farm-to-table dining, garden-side</h2>
              <p className="mt-4 max-w-[480px] text-base leading-relaxed text-cream/85">
                High produce, terrace herbs, and a room that opens to the garden. Join us for breakfast, lunch, dinner, or a table after your afternoon in Tagaytay.
              </p>
            </Reveal>

            <dl className="mt-8 grid grid-cols-2 gap-4 max-[520px]:grid-cols-1">
              {[
                { label: 'Breakfast', value: '6:30 – 10:30' },
                { label: 'Lunch', value: '11:30 – 14:30' },
                { label: 'Dinner', value: '18:00 – 22:00' },
                { label: 'Today', value: hoursLabel },
              ].map((row, index) => (
                <Reveal key={row.label} delay={0.08 + index * 0.07} y={16} className="h-full">
                  <div className="h-full rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                    <dt className="text-xs uppercase tracking-wide text-cream/60">{row.label}</dt>
                    <dd className="mt-1 text-sm font-semibold text-white">{row.value}</dd>
                  </div>
                </Reveal>
              ))}
            </dl>

            <Reveal delay={0.15} y={16}>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild className="bg-gold text-white hover:bg-gold-hover">
                  <Link to="/dining">
                    Reserve a table <UtensilsCrossed size={16} />
                  </Link>
                </Button>
                <Button variant="outline" asChild className="border-white/30 bg-white/5 text-cream hover:bg-white/15">
                  <Link to="/rooms">Book a stay instead</Link>
                </Button>
              </div>
            </Reveal>
          </div>

          <Reveal x={28} delay={0.1}>
            <div className="relative overflow-hidden rounded-3xl">
              <img className="aspect-[4/5] h-full w-full object-cover max-[980px]:aspect-[16/10]" src="/images/landing/dining-1280.jpg" alt="Restaurant set with white linen beside garden windows" loading="lazy" />
              <div className="absolute bottom-4 left-4 right-4 rounded-2xl bg-navy-deep/80 p-4 backdrop-blur-sm">
                <p className="text-sm font-semibold text-white">Tonight’s seating still open</p>
                <p className="mt-1 text-xs text-cream/80">Open daily · Walk-ins welcome · Smart casual</p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Contact / visit */}
      <section id="contact" className="scroll-mt-24 bg-cream py-20 max-[820px]:py-14">
        <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-12 px-8 max-[980px]:grid-cols-1 max-[820px]:px-5">
          <div>
            <Reveal>
              <p className="section-label">Plan your visit</p>
              <h2 className="mt-2 text-4xl leading-tight max-[640px]:text-3xl">Everything you need before you arrive</h2>
              <p className="mt-4 max-w-[460px] text-base leading-relaxed text-muted">
                Most guests book a room in under two minutes. Prefer the table only? Dining reservations confirm instantly for available slots.
              </p>
            </Reveal>

            <ul className="mt-8 space-y-4">
              {[
                { icon: MapPin, title: '88 Illustrada Avenue', text: 'Tagaytay, Cavite 4120' },
                { icon: Clock, title: 'Front desk 24 hours', text: `Restaurant ${hoursLabel}` },
                { icon: Check, title: 'Book online in minutes', text: 'Instant confirmation for available rooms and tables' },
              ].map((item, index) => (
                <Reveal key={item.title} as="li" delay={index * 0.09} className="flex gap-3">
                  <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-gold">
                    <item.icon size={18} />
                  </span>
                  <div>
                    <p className="text-[15px] font-semibold text-navy">{item.title}</p>
                    <p className="mt-0.5 text-sm text-muted">{item.text}</p>
                  </div>
                </Reveal>
              ))}
            </ul>
          </div>

          <Reveal delay={0.1} x={20}>
            <Card className="rounded-3xl p-8 shadow-[0_16px_40px_rgba(30,45,74,0.06)]">
              <CardHeader className="p-0">
                <CardTitle className="text-2xl">Start here</CardTitle>
              </CardHeader>
              <CardContent className="p-0 pt-2">
                <p className="text-sm leading-relaxed text-muted">
                  Choose what you need. You can always add the other later from your account.
                </p>
                <div className="mt-6 grid gap-3">
                  <Button asChild className="w-full bg-gold text-white hover:bg-gold-hover">
                    <Link to="/rooms" className="group">
                      Search rooms & rates <ArrowRight size={16} className="transition-transform duration-300 group-hover:translate-x-0.5" />
                    </Link>
                  </Button>
                  <Button variant="outline" asChild className="w-full">
                    <Link to="/dining">Reserve a dining table</Link>
                  </Button>
                </div>
                <div className="mt-6 space-y-2 rounded-xl bg-surface p-4 text-sm text-muted">
                  <p className="font-medium text-navy">Guest support</p>
                  <p><a className="text-navy underline-offset-2 hover:underline" href="tel:+639175550142">+63 917 555 0142</a></p>
                  <p><a className="text-navy underline-offset-2 hover:underline" href="mailto:stay@lailustrada.example">stay@lailustrada.example</a></p>
                </div>
                <p className="mt-5 text-xs text-muted">
                  New here? <Link className="font-medium text-navy underline-offset-2 hover:underline" to="/register">Create an account</Link> · already a guest? <Link className="font-medium text-navy underline-offset-2 hover:underline" to="/login">Sign in</Link>
                </p>
              </CardContent>
            </Card>
          </Reveal>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-navy-deep pt-14 text-cream/80">
        <div className="mx-auto grid max-w-[1200px] grid-cols-[1.4fr_1fr_1fr] gap-10 px-8 pb-12 max-[820px]:grid-cols-1 max-[820px]:px-5">
          <div>
            <p className="text-lg font-semibold text-white">{HOTEL_NAME}</p>
            <p className="mt-1 text-xs font-medium uppercase tracking-[0.18em] text-gold-soft">Hotel & Restaurant</p>
            <p className="mt-4 max-w-[320px] text-sm leading-relaxed">
              A boutique stay in Tagaytay with rooms, garden dining, and a front desk that is always on.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Explore</p>
            <ul className="mt-4 space-y-2 text-sm">
              <li><Link className="hover:text-white" to="/rooms">Rooms & rates</Link></li>
              <li><Link className="hover:text-white" to="/dining">Restaurant</Link></li>
              <li><a className="hover:text-white" href="#contact">Visit info</a></li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Account</p>
            <ul className="mt-4 space-y-2 text-sm">
              <li><Link className="hover:text-white" to="/login">Sign in</Link></li>
              <li><Link className="hover:text-white" to="/register">Create account</Link></li>
              <li><Link className="hover:text-white" to="/reservations">My reservations</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10 py-5 text-center text-xs text-white/50">
          © {new Date().getFullYear()} {HOTEL_NAME} Hotel & Restaurant · Tagaytay, Cavite
        </div>
      </footer>

      {!loading && (user?.role === 'customer' ? (
        <ChatWidget key="agent" mode="agent" />
      ) : !user ? (
        <ChatWidget key="guest" mode="guest" />
      ) : null)}
    </div>
  );
}

export default Landing;
