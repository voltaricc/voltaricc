'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Header from '@/components/Header';
import PosterCard from '@/components/PosterCard';
import { getSupabase } from '@/lib/supabase/client';
import { useWatchlist } from '@/context/WatchlistContext';

type WatchlistItem = {
  id: string;
  media_id: number;
  media_type: 'movie' | 'tv';
  title: string;
  poster_path: string | null;
  vote_average: number | null;
};

const libraryLandscapeCache = new Map<string, string | null>();

export default function LibraryPage() {
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [landscapes, setLandscapes] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { isInWatchlist, isAuthenticated } = useWatchlist();

  useEffect(() => {
    let cancelled = false;

    async function loadWatchlist() {
      try {
        const supabase = getSupabase();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          if (!cancelled) setWatchlist([]);
          return;
        }

        const { data, error } = await supabase
          .from('watchlist')
          .select('id, media_id, media_type, title, poster_path, vote_average')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (error) {
          if (!cancelled) setErrorMsg('Could not load your library right now.');
          return;
        }

        const items = (data as WatchlistItem[]) || [];
        if (!cancelled) setWatchlist(items);

        // Resolve widescreen backdrops for library cards
        const updates: Record<string, string | null> = {};
        await Promise.all(
          items.map(async (item) => {
            const key = `${item.media_type}-${item.media_id}`;
            if (libraryLandscapeCache.has(key)) {
              updates[key] = libraryLandscapeCache.get(key) ?? null;
              return;
            }
            try {
              const params = new URLSearchParams({
                mediaType: item.media_type,
                id: String(item.media_id),
              });
              const res = await fetch(`/api/landscape?${params.toString()}`);
              if (!res.ok) return;
              const json = (await res.json()) as { landscapePath?: string | null };
              const path = json.landscapePath ?? null;
              libraryLandscapeCache.set(key, path);
              updates[key] = path;
            } catch {
              // Keep poster fallback if landscape lookup fails
            }
          })
        );

        if (!cancelled && Object.keys(updates).length > 0) {
          setLandscapes((prev) => ({ ...prev, ...updates }));
        }
      } catch (err) {
        console.error('Could not load watchlist:', err);
        if (!cancelled) setErrorMsg('Could not load your library right now.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadWatchlist();
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep visible grid synced immediately when items are toggled via PosterCard
  const visibleWatchlist = isAuthenticated
    ? watchlist.filter((item) => isInWatchlist(item.media_id, item.media_type))
    : watchlist;

  return (
    <main className="min-h-screen bg-black text-white pt-24 pb-20">
      <Header />

      <section className="max-w-7xl mx-auto px-4 md:px-10 py-6 animate-fade-in">
        <div className="flex items-center justify-between gap-4 mb-6">
          <h1
            className="text-2xl md:text-3xl font-bold tracking-tight text-white"
            style={{ fontFamily: "'YouTube Sans', sans-serif" }}
          >
            My Library
          </h1>
        </div>

        {loading ? (
          <p className="text-neutral-400 text-sm">Loading your library...</p>
        ) : errorMsg ? (
          <div className="w-full py-16 flex flex-col items-center justify-center text-center space-y-3 bg-neutral-950/50 rounded-2xl border border-red-500/30">
            <p className="text-red-400 text-sm">{errorMsg}</p>
          </div>
        ) : !isAuthenticated ? (
          <div className="w-full py-24 flex flex-col items-center justify-center text-center space-y-3 bg-neutral-950/50 rounded-2xl border border-neutral-900">
            <p className="text-neutral-400 text-sm">
              Sign in to view and sync your saved library.
            </p>
            <Link
              href="/login"
              className="bg-[#0529f5] hover:bg-[#1e3fff] text-white font-bold px-5 py-2.5 rounded-xl text-xs transition-colors"
            >
              Sign In
            </Link>
          </div>
        ) : visibleWatchlist.length === 0 ? (
          <div className="w-full py-24 flex flex-col items-center justify-center text-center space-y-3 bg-neutral-950/50 rounded-2xl border border-neutral-900">
            <p className="text-neutral-400 text-sm">
              Your list is empty. Add titles from any movie or show page!
            </p>
            <Link
              href="/"
              className="bg-white text-black font-bold px-5 py-2.5 rounded-xl text-xs hover:bg-[#0529f5] hover:text-white transition-colors"
            >
              Explore Movies & TV Shows
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleWatchlist.map((item) => {
              const key = `${item.media_type}-${item.media_id}`;
              return (
                <PosterCard
                  key={item.id}
                  aspect="video"
                  href={
                    item.media_type === 'movie'
                      ? `/watch/${item.media_id}`
                      : `/tv/${item.media_id}?season=1&episode=1`
                  }
                  mediaId={item.media_id}
                  mediaType={item.media_type}
                  title={item.title}
                  posterPath={item.poster_path}
                  landscapePath={landscapes[key]}
                  rating={item.vote_average ?? undefined}
                />
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}