import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';

const links = [
  { label: 'Home', to: '/', hash: '#top' },
  { label: 'Rooms', to: '/', hash: '#rooms' },
  { label: 'Restaurant', to: '/', hash: '#restaurant' },
  { label: 'Contact Us', to: '/', hash: '#contact' },
];

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex shrink-0 items-center no-underline" aria-label="LA Illustrada Hotel and Restaurant, home">
      <img className={compact ? 'w-[145px]' : 'w-[170px]'} src="/images/login%20elements/logo%20title%20white%20navbar.png" alt="LA Illustrada Hotel" />
    </Link>
  );
}

export function LandingNav() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <header className="site-nav sticky top-0 z-50 h-[93px] border-b border-white/10 text-[#f4f1ec] shadow-[0_4px_18px_rgba(30,45,74,.18)]">
        <div className="mx-auto flex h-full max-w-[1210px] items-center justify-between gap-[clamp(1rem,3vw,2rem)] px-[clamp(1rem,3vw,2rem)]">
          <Brand />
          <nav className="flex items-center gap-[clamp(1rem,3.2vw,3.25rem)] max-[1000px]:hidden" aria-label="Landing navigation">
            {links.map((link) => (
              <Link key={link.label} className="whitespace-nowrap text-[15px] font-medium text-[#f4f1ec]/90 transition hover:text-white" to={`${link.to}${link.hash}`}>
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3 max-[1000px]:hidden">
              <Link className="rounded-lg bg-gold px-4 py-2.5 text-[15px] font-semibold text-white no-underline transition hover:bg-gold-hover" to="/rooms">
                Book Now
              </Link>
              <Link className="rounded-lg border border-white/25 px-3.5 py-2.5 text-[15px] font-medium text-[#f4f1ec] no-underline transition hover:bg-white/10" to="/login">
                Login
              </Link>
              <Link className="rounded-lg border border-white/25 px-3.5 py-2.5 text-[15px] font-medium text-[#f4f1ec] no-underline transition hover:bg-white/10" to="/register">
                Sign Up
              </Link>
            </div>
            <button
              type="button"
              className="hidden min-h-11 items-center justify-center border-0 bg-transparent p-2 text-[#f4f1ec] hover:bg-white/10 max-[1000px]:inline-flex"
              aria-expanded={open}
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>
      </header>

      <div className="site-nav fixed inset-x-0 top-[93px] z-40 max-h-[calc(100vh-93px)] overflow-y-auto border-t border-white/15 px-[clamp(1rem,5vw,2rem)] pb-7 pt-3 shadow-[0_20px_40px_rgba(18,26,44,.28)]" hidden={!open}>
        <nav className="mb-[22px] grid" aria-label="Mobile navigation">
          {links.map((link) => (
          <Link className="border-b border-white/20 py-[17px] text-[15px] font-medium text-[#f4f1ec] no-underline" key={link.label} to={`${link.to}${link.hash}`} onClick={() => setOpen(false)}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="grid gap-2.5">
          <Link className="w-full rounded-lg bg-gold px-5 py-3.5 text-center text-[15px] font-semibold text-white no-underline" to="/rooms" onClick={() => setOpen(false)}>
            Book Now
          </Link>
          <Link className="w-full rounded-lg border border-white/40 px-5 py-3.5 text-center text-[15px] font-medium text-[#f4f1ec] no-underline hover:bg-white/10" to="/login" onClick={() => setOpen(false)}>
            Login
          </Link>
          <Link className="w-full rounded-lg border border-white/40 px-5 py-3.5 text-center text-[15px] font-medium text-[#f4f1ec] no-underline hover:bg-white/10" to="/register" onClick={() => setOpen(false)}>
            Sign Up
          </Link>
        </div>
      </div>
    </>
  );
}
