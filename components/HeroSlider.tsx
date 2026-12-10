'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import WatchlistButton from '@/components/WatchlistButton';

export interface HeroSliderItem {
  id: number;
  media_type?: 'movie' | 'tv';
  title: string;
  name?: string;
  backdrop_path: string | null;
  poster_path: string | null;
  logo_path?: string | null;
  overview?: string;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
}

export default function HeroSlider({ items }: { items: HeroSliderItem[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);

  // Auto-slide every 6 seconds
  useEffect(() => {
    if (!items || items.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % items.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [items]);

  if (!items || items.length === 0) return null;

  const current = items[currentIndex];
  const mediaType = current.media_type || (current.title ? 'movie' : 'tv');

  return (
    <div className="relative w-full h-[70vh] md:h-[80vh] overflow-hidden bg-neutral-950">
      {/* Backdrop Image (w1280 avoids multi-megabyte original downloads) */}
      {current.backdrop_path && (
        <img
          key={current.id}
          src={`https://image.tmdb.org/t/p/w1280${current.backdrop_path}`}
          alt={current.title}
          loading="eager"
          decoding="async"
          fetchPriority={currentIndex === 0 ? 'high' : 'auto'}
          className="w-full h-full object-cover opacity-60 animate-fade-in"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-transparent to-transparent" />

      {/* Hero Content Overlay */}
      <div key={`content-${current.id}`} className="absolute bottom-12 left-4 md:left-12 max-w-2xl space-y-4 animate-fade-in">
        {/* Official Movie/TV Logo or Fallback Title Text */}
        {current.logo_path ? (
          <img
            src={`https://image.tmdb.org/t/p/w500${current.logo_path}`}
            alt={current.title}
            loading="eager"
            decoding="async"
            className="max-h-24 md:max-h-36 w-auto object-contain drop-shadow-lg"
          />
        ) : (
          <h1
            className="text-3xl md:text-5xl font-bold tracking-tight drop-shadow-lg"
            style={{ fontFamily: "'YouTube Sans', sans-serif" }}
          >
            {current.title}
          </h1>
        )}

        {/* Metadata Pills */}
        <div className="flex items-center gap-2 flex-wrap text-xs md:text-sm font-semibold">
          <span className="bg-amber-500/20 text-amber-400 px-2.5 py-1 rounded-md border border-amber-500/30">
            ★ {current.vote_average?.toFixed(1)}
          </span>
          <span className="bg-neutral-800/80 text-neutral-300 px-2.5 py-1 rounded-md border border-neutral-700">
            {(current.release_date || current.first_air_date)?.split('-')[0]}
          </span>
          <span className="bg-neutral-800/80 text-neutral-300 px-2.5 py-1 rounded-md border border-neutral-700 capitalize">
            {mediaType}
          </span>
        </div>

        {/* Overview */}
        <p className="text-xs md:text-sm text-neutral-300 line-clamp-3 drop-shadow leading-relaxed">
          {current.overview}
        </p>

        {/* Action Buttons */}
        <div className="flex items-center gap-3 pt-2">
          <Link
            href={mediaType === 'movie' ? `/watch/${current.id}` : `/tv/${current.id}?season=1&episode=1`}
            className="bg-white text-black font-bold px-6 py-3 rounded-xl hover:bg-neutral-200 transition-colors shadow-lg text-sm flex items-center gap-2"
          >
            ▶ Play
          </Link>
          <WatchlistButton
            mediaId={current.id}
            mediaType={mediaType}
            title={current.title || current.name || 'Untitled'}
            posterPath={current.poster_path}
            voteAverage={current.vote_average}
          />
        </div>
      </div>

      {/* Interactive Carousel Pagination Indicator Dashes */}
      <div className="absolute bottom-12 right-6 md:right-12 hidden md:flex items-center gap-2">
        {items.map((_, idx) => (
          <button
            key={idx}
            onClick={() => setCurrentIndex(idx)}
            className={`h-1 transition-[width,background-color] duration-200 rounded-full cursor-pointer ${
              currentIndex === idx ? 'w-8 bg-white' : 'w-4 bg-neutral-600'
            }`}
            aria-label={`Go to slide ${idx + 1}`}
          />
        ))}
      </div>
    </div>
  );
}