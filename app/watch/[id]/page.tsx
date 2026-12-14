import Header from '@/components/Header';
import WatchTracker from '@/components/WatchTracker';
import WatchlistButton from '@/components/WatchlistButton';
import AmbientPlayerWrapper from '@/components/AmbientPlayerWrapper';
import CastRow from '@/components/CastRow';
import PosterCard from '@/components/PosterCard';

interface MovieReleaseDate {
  certification?: string;
}

interface MovieVideo {
  key?: string;
  site?: string;
  type?: string;
  official?: boolean;
}

interface RecommendedMovie {
  id: number;
  title?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
}

interface MovieDetailsResponse {
  title?: string;
  overview?: string;
  backdrop_path?: string | null;
  poster_path?: string | null;
  runtime?: number;
  vote_average?: number;
  release_date?: string;
  genres?: Array<{
    id: number;
    name: string;
  }>;
  credits?: {
    cast?: Array<{
      id: number;
      name: string;
      character?: string;
      profile_path: string | null;
    }>;
  };
  release_dates?: {
    results?: Array<{
      iso_3166_1?: string;
      release_dates?: MovieReleaseDate[];
    }>;
  };
  videos?: {
    results?: MovieVideo[];
  };
  recommendations?: {
    results?: RecommendedMovie[];
  };
}

function getMovieCertification(movieData: MovieDetailsResponse | null): string | null {
  const results = movieData?.release_dates?.results;
  if (!Array.isArray(results)) return null;

  for (const countryCode of ['GB', 'US']) {
    const countryEntry = results.find((r) => r.iso_3166_1 === countryCode);
    const certifiedRelease = countryEntry?.release_dates?.find(
      (d) => d.certification && d.certification.trim() !== ''
    );
    if (certifiedRelease?.certification) {
      return certifiedRelease.certification.trim();
    }
  }

  return null;
}

function getYoutubeTrailerUrl(movieData: MovieDetailsResponse | null): string | null {
  const videos = movieData?.videos?.results;
  if (!Array.isArray(videos)) return null;

  const youtubeVideos = videos.filter((v) => v.site === 'YouTube' && v.key);
  const picked =
    youtubeVideos.find((v) => v.type === 'Trailer' && v.official) ||
    youtubeVideos.find((v) => v.type === 'Trailer') ||
    youtubeVideos.find((v) => v.type === 'Teaser');

  return picked?.key ? `https://www.youtube.com/watch?v=${picked.key}` : null;
}

export default async function MovieWatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const apiKey = process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;

  let movieData: MovieDetailsResponse | null = null;
  if (apiKey) {
    try {
      const res = await fetch(
        `https://api.themoviedb.org/3/movie/${id}?api_key=${apiKey}&append_to_response=credits,release_dates,videos,recommendations`,
        {
          next: { revalidate: 86400 },
        }
      );
      movieData = (await res.json()) as MovieDetailsResponse;
    } catch (e) {
      console.error('Failed to fetch movie details:', e);
    }
  }

  const ageRating = getMovieCertification(movieData);
  const trailerUrl = getYoutubeTrailerUrl(movieData);
  const genres = movieData?.genres || [];
  const similarMovies = (movieData?.recommendations?.results || []).slice(0, 12);
  const embedUrl = `https://vidy.st/movie/${id}?color=0529F5`;

  return (
    <main className="min-h-screen bg-black text-white pb-24 overflow-x-hidden">
      <Header />
      <WatchTracker 
      id={id} 
      mediaType="movie" 
      title={movieData?.title || 'Movie'} 
      posterPath={movieData?.poster_path}
      landscapePath={movieData?.backdrop_path}
      runtimeMinutes={movieData?.runtime}
      />
      
      {movieData?.backdrop_path ? (
        <div className="relative w-full overflow-hidden border-b border-neutral-900 pt-28 pb-12 md:pb-16">
          <img
            src={`https://image.tmdb.org/t/p/w1280${movieData.backdrop_path}`}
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
              {movieData.title}
            </h1>
            <p className="text-xs md:text-sm text-neutral-300 max-w-3xl leading-relaxed drop-shadow">
              {movieData.overview}
            </p>
          </div>
        </div>
      ) : (
        <div className="pt-24" />
      )}

      <div className="max-w-7xl mx-auto px-4 md:px-10 pt-6 space-y-6">
        <AmbientPlayerWrapper
          embedUrl={embedUrl}
          title={movieData?.title || 'Movie Player'}
          imagePath={movieData?.backdrop_path || movieData?.poster_path}
          mediaId={id}
          mediaType="movie"
        />

        {movieData && (
          <div className="space-y-4 relative z-10">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-3 text-xs md:text-sm text-neutral-400">
                  <span className="text-[#6e85ff] font-bold">★ {movieData.vote_average?.toFixed(1)}</span>
                  <span>{movieData.release_date?.split('-')[0]}</span>
                  <span>{movieData.runtime} mins</span>
                </div>

                {/* Age / PG Rating & Genres */}
                {(ageRating || genres.length > 0) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {ageRating && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wider uppercase bg-neutral-900/90 text-neutral-200 border border-white/15 shadow-sm">
                        {ageRating}
                      </span>
                    )}
                    {genres.map((genre) => (
                      <span
                        key={genre.id}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-neutral-900/70 text-neutral-300 border border-neutral-800"
                      >
                        {genre.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {trailerUrl && (
                  <a
                    href={trailerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-neutral-900 hover:bg-neutral-800 text-white border border-neutral-800 hover:border-[#0529f5] transition-colors"
                  >
                    <span>▶</span>
                    <span>Watch Trailer</span>
                  </a>
                )}

                <WatchlistButton
                  mediaId={id}
                  mediaType="movie"
                  title={movieData.title || 'Movie'}
                  posterPath={movieData.poster_path}
                  voteAverage={movieData.vote_average}
                />
              </div>
            </div>

            {/* Top 10 Main Cast */}
            <CastRow cast={movieData.credits?.cast || []} limit={10} />

            {/* More Like This */}
            {similarMovies.length > 0 && (
              <section className="pt-4 space-y-3">
                <h2
                  className="text-lg md:text-xl font-bold tracking-wide text-white"
                  style={{ fontFamily: "'YouTube Sans', sans-serif" }}
                >
                  More Like This
                </h2>
                <div className="flex gap-4 overflow-x-auto pb-4 pt-1 custom-scrollbar scroll-smooth">
                  {similarMovies.map((item) => (
                    <div key={item.id} className="flex-none w-[220px] md:w-[260px]">
                      <PosterCard
                        aspect="video"
                        href={`/watch/${item.id}`}
                        mediaId={item.id}
                        mediaType="movie"
                        title={item.title || 'Movie'}
                        posterPath={item.poster_path ?? null}
                        landscapePath={item.backdrop_path ?? undefined}
                        rating={item.vote_average}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}