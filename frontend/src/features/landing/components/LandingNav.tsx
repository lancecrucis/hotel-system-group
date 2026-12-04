import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const links = [
  { label: 'Home', to: '/', hash: '#top' },
  { label: 'Rooms', to: '/', hash: '#rooms' },
  { label: 'Restaurant', to: '/', hash: '#restaurant' },
  { label: 'Visit', to: '/', hash: '#contact' },
];

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex shrink-0 items-center no-underline" aria-label="La Illustrada Hotel and Restaurant, home">
      <img className={compact ? 'w-[140px]' : 'w-[160px]'} src="/images/login%20elements/logo%20title%20white%20navbar.png" alt="La Illustrada Hotel" />
    </Link>
  );
}

export function LandingNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // Deepen the header shadow once the page scrolls past the hero fold.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <header
        className={cn(
          'bg-navy text-cream shadow-[0_8px_28px_rgba(18,26,44,0.12)] sticky top-0 z-50 border-b border-white/10 transition-shadow duration-300',
          scrolled && 'shadow-[0_14px_36px_rgba(18,26,44,0.3)]',
        )}
      >
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between gap-6 px-6 max-[820px]:px-4">
          <Brand compact />
          <nav className="flex items-center gap-7 max-[900px]:hidden" aria-label="Primary">
            {links.map((link) => (
              <Link
                key={link.label}
                className="text-sm font-medium text-cream/85 transition hover:text-white"
                to={`${link.to}${link.hash}`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2.5">
            <Link className="hidden text-sm font-medium text-cream/85 transition hover:text-white max-[900px]:inline-flex" to="/login">
              Sign in
            </Link>
            <Button asChild size="sm" className="max-[900px]:hidden"><Link to="/rooms">Book now</Link></Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="hidden text-cream hover:bg-white/10 max-[900px]:inline-flex"
              aria-expanded={open}
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </Button>
          </div>
        </div>
      </header>

      {open && (
        <div className="bg-navy text-cream shadow-[0_8px_28px_rgba(18,26,44,0.12)] fixed inset-x-0 top-[72px] z-40 max-h-[calc(100vh-72px)] overflow-y-auto border-t border-white/10 px-5 py-4 shadow-2xl">
          <nav className="grid gap-1" aria-label="Mobile">
            {links.map((link) => (
              <Link
                key={link.label}
                className="rounded-lg px-3 py-3 text-sm font-medium text-cream hover:bg-white/10"
                to={`${link.to}${link.hash}`}
                onClick={() => setOpen(false)}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 grid gap-2">
            <Button asChild className="w-full"><Link to="/rooms" onClick={() => setOpen(false)}>Book now</Link></Button>
            <Button asChild variant="inverse" className="w-full"><Link to="/login" onClick={() => setOpen(false)}>Sign in</Link></Button>
            <Button asChild variant="inverse" className="w-full"><Link to="/register" onClick={() => setOpen(false)}>Create account</Link></Button>
          </div>
        </div>
      )}
    </>
  );
}
