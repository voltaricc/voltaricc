import Header from '@/components/Header';
import TVPlayerClient, { type TVEpisode, type TVSeason } from '@/components/TVPlayerClient';
import WatchTracker from '@/components/WatchTracker';
import WatchlistButton from '@/components/WatchlistButton';
import CastRow from '@/components/CastRow';
import AmbientPlayerWrapper from '@/components/AmbientPlayerWrapper';

interface TVShowDetailsResponse {
  name?: string;
  overview?: string;
  backdrop_path?: string | null;
  poster_path?: string | null;
  vote_average?: number;
  first_air_date?: string;
  number_of_seasons?: number;
  episode_run_time?: number[];
  seasons?: TVSeason[];
  credits?: {
    cast?: Array<{
      id: number;
      name: string;
      character?: string;
      profile_path: string | null;
    }>;
  };
  content_ratings?: {
    results?: Array<{
      iso_3166_1?: string;
      rating?: string;
    }>;
  };
}

interface TVSeasonDetailsResponse {
  episodes?: TVEpisode[];
}

function getTVCertification(showData: TVShowDetailsResponse | null): string | null {
  const results = showData?.content_ratings?.results;
  if (!Array.isArray(results)) return null;

  for (const countryCode of ['GB', 'US']) {
    const countryEntry = results.find((r) => r.iso_3166_1 === countryCode);
    if (countryEntry?.rating && countryEntry.rating.trim() !== '') {
      return countryEntry.rating.trim();
    }
  }

  return null;
}

export default async function TVShowPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ season?: string; episode?: string }>;
}) {
  const { id } = await params;
  const resolvedSearch = await searchParams;
  const currentSeason = resolvedSearch.season || '1';
  const currentEpisode = resolvedSearch.episode || '1';

  const seasonNumber = parseInt(currentSeason, 10) || 1;
  const episodeNumber = parseInt(currentEpisode, 10) || 1;

  const apiKey = process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;

  let showData: TVShowDetailsResponse | null = null;
  let seasonData: TVSeasonDetailsResponse | null = null;

  if (apiKey) {
    try {
      const [showRes, seasonRes] = await Promise.all([
        fetch(
          `https://api.themoviedb.org/3/tv/${id}?api_key=${apiKey}&append_to_response=credits,content_ratings`,
          { next: { revalidate: 3600 } }
        ),
        fetch(
          `https://api.themoviedb.org/3/tv/${id}/season/${currentSeason}?api_key=${apiKey}`,
          { next: { revalidate: 3600 } }
        ),
      ]);
      showData = (await showRes.json()) as TVShowDetailsResponse;
      seasonData = (await seasonRes.json()) as TVSeasonDetailsResponse;
    } catch (e) {
      console.error('Failed to fetch TV show data:', e);
    }
  }

  const activeEpisodeObj = seasonData?.episodes?.find(
    (ep) => ep.episode_number === episodeNumber
  );
  const episodeRuntime =
    activeEpisodeObj?.runtime || showData?.episode_run_time?.[0] || 45;

  const ageRating = getTVCertification(showData);
  const embedUrl = `https://vidy.st/tv/${id}/${currentSeason}/${currentEpisode}?episodeSelector=true&nextEpisode=true&autoplayNextEpisode=true&color=0529F5`;

  return (
    <main className="min-h-screen bg-black text-white pb-24 overflow-x-hidden">
      <Header />
      <WatchTracker
      id={id}
      mediaType="tv"
      title={showData?.name || 'TV Show'}
      posterPath={showData?.poster_path}
      landscapePath={activeEpisodeObj?.still_path || showData?.backdrop_path}
      runtimeMinutes={episodeRuntime}
      season={seasonNumber}
      episode={episodeNumber}
      />

      {showData?.backdrop_path ? (
        <div className="relative w-full overflow-hidden border-b border-neutral-900 pt-28 pb-12 md:pb-16">
          <img
            src={`https://image.tmdb.org/t/p/w1280${showData.backdrop_path}`}
            alt=""
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-black/40" />
          <div className="relative max-w-7xl mx-auto px-4 md:px-10 w-full space-y-2 animate-fade-in">
            <h1
              className="text-3xl md:text-5xl font-bold tracking-tight drop-shadow-lg"
              style={{ fontFamily: "'YouTube Sans', sans-serif" }}
            >
              {showData.name}
            </h1>
            <p className="text-xs md:text-sm text-neutral-300 max-w-3xl leading-relaxed drop-shadow">
              {showData.overview}
            </p>
          </div>
        </div>
      ) : (
        <div className="pt-24" />
      )}

      <div className="max-w-7xl mx-auto px-4 md:px-10 pt-6 space-y-6">
        <AmbientPlayerWrapper
          embedUrl={embedUrl}
          title={showData?.name || 'TV Show Player'}
          imagePath={activeEpisodeObj?.still_path || showData?.backdrop_path || showData?.poster_path}
          mediaId={id}
          mediaType="tv"
          season={seasonNumber}
          episode={episodeNumber}
        />

        {showData && (
          <div className="space-y-4 relative z-10">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-3 text-xs md:text-sm text-neutral-400">
                  <span className="text-[#6e85ff] font-bold">★ {showData.vote_average?.toFixed(1)}</span>
                  <span>{showData.first_air_date?.split('-')[0]}</span>
                  {showData.number_of_seasons && (
                    <span>
                      {showData.number_of_seasons}{' '}
                      {showData.number_of_seasons === 1 ? 'Season' : 'Seasons'}
                    </span>
                  )}
                </div>

                {/* Age / PG Rating Pill (UK primary, US fallback) */}
                {ageRating && (
                  <div>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wider uppercase bg-neutral-900/90 text-neutral-200 border border-white/15 shadow-sm">
                      {ageRating}
                    </span>
                  </div>
                )}
              </div>

              <WatchlistButton
                mediaId={id}
                mediaType="tv"
                title={showData.name || 'TV Show'}
                posterPath={showData.poster_path}
                voteAverage={showData.vote_average}
              />
            </div>
          </div>
        )}

        {showData && (
          <div className="relative z-10">
            <TVPlayerClient
              showId={id}
              seasons={showData.seasons || []}
              currentSeason={currentSeason}
              currentEpisode={currentEpisode}
              episodes={seasonData?.episodes || []}
            />
          </div>
        )}

        {/* Top 10 Main Cast */}
        {showData && (
          <div className="relative z-10">
            <CastRow cast={showData.credits?.cast || []} limit={10} />
          </div>
        )}
      </div>
    </main>
  );
}