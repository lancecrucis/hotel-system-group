import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Star, Users, BedDouble, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardTitle } from '@/components/ui/card';

export interface ImageExpansionItem {
  id: string;
  title: string;
  description: string;
  image: string;
  price: string;
  capacity: number;
  bedCount: number;
  bedType: string;
  rating: number;
  ratingCount: number;
}

function getCardsPerPage() {
  if (typeof window === 'undefined') return 1;
  if (window.innerWidth >= 1024) return 3;
  if (window.innerWidth >= 640) return 2;
  return 1;
}

export function ImageExpansionSlider({ items }: { items: ImageExpansionItem[] }) {
  const sliderRef = useRef<HTMLDivElement>(null);
  const [cardsPerPage, setCardsPerPage] = useState(() => getCardsPerPage());
  const [currentPage, setCurrentPage] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const pageCount = Math.ceil(items.length / cardsPerPage);

  const scrollToPage = (page: number) => {
    const slider = sliderRef.current;
    const cardIndex = Math.min(page * cardsPerPage, Math.max(items.length - cardsPerPage, 0));
    const card = slider?.children[cardIndex] as HTMLElement | undefined;
    if (!slider || !card) return;
    slider.scrollTo({ left: card.offsetLeft, behavior: 'smooth' });
    setCurrentPage(page);
  };

  const handleNext = () => scrollToPage((currentPage + 1) % pageCount);
  const handlePrevious = () => scrollToPage((currentPage - 1 + pageCount) % pageCount);

  useEffect(() => {
    const onResize = () => setCardsPerPage(getCardsPerPage());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedIndex(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!items.length) return null;

  return (
    <>
      <div
        ref={sliderRef}
        className="flex snap-x snap-mandatory gap-7 overflow-x-auto pb-3 scrollbar-none"
        style={{ scrollbarWidth: 'none' }}
        onScroll={(event) => {
          const slider = event.currentTarget;
          const card = slider.children[0] as HTMLElement | undefined;
          if (!card) return;
          const cardIndex = Math.round(slider.scrollLeft / (card.offsetWidth + 28));
          setCurrentPage(Math.min(Math.round(cardIndex / cardsPerPage), pageCount - 1));
        }}
      >
        {items.map((item, index) => (
          <Card
            key={item.id}
            className="group min-w-[calc(100%-2rem)] snap-start overflow-hidden transition hover:shadow-[0_18px_40px_rgba(30,45,74,0.1)] sm:min-w-[48%] lg:min-w-[31.8%]"
          >
            <button
              type="button"
              className="relative block aspect-[4/3] w-full overflow-hidden bg-surface text-left"
              onClick={() => setSelectedIndex(index)}
              aria-label={`Expand image of ${item.title}`}
            >
              <img
                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                src={item.image}
                alt={`${item.title} at La Illustrada`}
                loading="lazy"
              />
              {item.ratingCount > 0 && (
                <Badge className="absolute right-3 top-3 bg-white text-navy shadow-sm">
                  <Star size={12} className="fill-gold text-gold" /> {item.rating.toFixed(1)}
                </Badge>
              )}
            </button>
            <CardContent className="flex flex-1 flex-col p-5">
              <CardTitle className="text-xl">{item.title}</CardTitle>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{item.description}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge variant="outline"><Users size={12} /> {item.capacity} guests</Badge>
                <Badge variant="outline"><BedDouble size={12} /> {item.bedCount} {item.bedType}</Badge>
              </div>
              <CardFooter className="mt-5 flex items-end justify-between gap-3 border-t border-border-soft p-0 pt-4">
                <div>
                  <p className="text-xl font-semibold text-navy">{item.price}</p>
                  <p className="text-xs text-muted">per night</p>
                </div>
                <Button asChild className="min-h-10 px-4">
                  <Link to="/rooms">View room</Link>
                </Button>
              </CardFooter>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-1.5" aria-label="Room slider position">
          {Array.from({ length: pageCount }).map((_, page) => (
            <button
              key={page}
              type="button"
              onClick={() => scrollToPage(page)}
              className={`h-1.5 rounded-full transition-all duration-300 ${currentPage === page ? 'w-8 bg-navy' : 'w-2 bg-border hover:bg-navy/40'}`}
              aria-label={`Show room group ${page + 1}`}
              aria-current={currentPage === page ? 'true' : undefined}
            />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon" onClick={handlePrevious} aria-label="Previous room">
            <ChevronLeft size={18} />
          </Button>
          <Button type="button" variant="outline" size="icon" onClick={handleNext} aria-label="Next room">
            <ChevronRight size={18} />
          </Button>
        </div>
      </div>

      {selectedIndex !== null && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-navy-deep/90 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`${items[selectedIndex].title} image`}
          onClick={() => setSelectedIndex(null)}
        >
          <button
            type="button"
            className="absolute right-5 top-5 grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
            onClick={() => setSelectedIndex(null)}
            aria-label="Close expanded image"
          >
            <X size={20} />
          </button>
          <div className="max-h-full max-w-5xl" onClick={(event) => event.stopPropagation()}>
            <img
              className="max-h-[80vh] max-w-full rounded-2xl object-contain shadow-2xl"
              src={items[selectedIndex].image}
              alt={`${items[selectedIndex].title} at La Illustrada`}
            />
            <p className="mt-4 text-center text-lg font-semibold text-white">{items[selectedIndex].title}</p>
          </div>
        </div>
      )}
    </>
  );
}
