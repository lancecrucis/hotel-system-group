import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';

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
  const { pathname, hash } = useLocation();
  const [activeHash, setActiveHash] = useState(() => hash || '#top');

  useEffect(() => {
    if (pathname !== '/') return;

    const sections = links
      .filter((link) => link.hash !== '#top')
      .map((link) => document.querySelector(link.hash))
      .filter((section): section is Element => Boolean(section));
    if (!sections.length) return;

    const onScroll = () => {
      if (window.scrollY < 160) setActiveHash('#top');
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActiveHash(`#${visible.target.id}`);
      },
      { rootMargin: '-88px 0px -55% 0px', threshold: [0.1, 0.35, 0.6] },
    );

    sections.forEach((section) => observer.observe(section));
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <header className="site-nav sticky top-0 z-50 border-b border-white/10">
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between gap-6 px-6 max-[820px]:px-4">
          <Brand compact />
          <nav className="site-nav-links flex items-center gap-7 max-[900px]:hidden" aria-label="Primary">
            {links.map((link) => (
              <Link
                key={link.label}
                className={`site-nav-link relative py-2 text-sm font-medium text-cream/85 transition hover:text-white after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:origin-left after:scale-x-0 after:bg-gold-soft after:transition-transform after:duration-300 hover:after:scale-x-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-soft/70 ${activeHash === link.hash ? 'is-active text-gold-soft after:scale-x-100' : ''}`}
                to={`${link.to}${link.hash}`}
                onClick={() => setActiveHash(link.hash)}
                aria-current={activeHash === link.hash ? 'location' : undefined}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2.5">
            <Link className="hidden text-sm font-medium text-cream/85 transition hover:text-white max-[900px]:inline-flex" to="/login">
              Sign in
            </Link>
            <Link className="btn-primary min-h-10 px-4 max-[900px]:hidden" to="/rooms">
              Book now
            </Link>
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-lg text-cream hover:bg-white/10 max-[900px]:inline-flex hidden"
              aria-expanded={open}
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>

      {open && (
        <div className="site-nav fixed inset-x-0 top-[72px] z-40 max-h-[calc(100vh-72px)] overflow-y-auto border-t border-white/10 px-5 py-4 shadow-2xl">
          <nav className="grid gap-1" aria-label="Mobile">
            {links.map((link) => (
              <Link
                key={link.label}
                className={`relative rounded-lg px-3 py-3 text-sm font-medium text-cream hover:bg-white/10 ${activeHash === link.hash ? 'bg-white/5 text-gold-soft before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-gold-soft' : ''}`}
                to={`${link.to}${link.hash}`}
                onClick={() => {
                  setActiveHash(link.hash);
                  setOpen(false);
                }}
                aria-current={activeHash === link.hash ? 'location' : undefined}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 grid gap-2">
            <Link className="btn-primary w-full" to="/rooms" onClick={() => setOpen(false)}>
              Book now
            </Link>
            <Link className="btn-secondary w-full" to="/login" onClick={() => setOpen(false)}>
              Sign in
            </Link>
            <Link className="btn-secondary w-full" to="/register" onClick={() => setOpen(false)}>
              Create account
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
