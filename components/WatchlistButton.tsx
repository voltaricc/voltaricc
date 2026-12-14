'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useWatchlist } from '@/context/WatchlistContext';

type Props = {
  mediaId: number | string;
  mediaType: 'movie' | 'tv';
  title: string;
  posterPath?: string | null;
  voteAverage?: number | null;
};

export default function WatchlistButton({
  mediaId,
  mediaType,
  title,
  posterPath,
  voteAverage,
}: Props) {
  const router = useRouter();
  const { isInWatchlist, toggleWatchlist, isAuthenticated } = useWatchlist();
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const numericId = Number(mediaId);
  const added = mounted ? isInWatchlist(numericId, mediaType) : false;

  const handleToggle = async () => {
    if (loading) return;

    if (!isAuthenticated) {
      router.push('/login');
      return;
    }

    setLoading(true);
    try {
      await toggleWatchlist({
        media_id: numericId,
        media_type: mediaType,
        title,
        poster_path: posterPath ?? null,
        vote_average: voteAverage ?? null,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={handleToggle}
      disabled={loading}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors border cursor-pointer ${
        added
          ? 'bg-[#0529f5]/20 border-[#0529f5] text-white hover:bg-[#0529f5]/30'
          : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
      }`}
    >
      <span>{added ? '✓ In Library' : '+ Add to Library'}</span>
    </button>
  );
}