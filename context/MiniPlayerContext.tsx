'use client';

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { makeKey, readHistory } from '@/lib/watchHistory';

export interface MiniPlayerSession {
  sessionKey: string;
  embedUrl: string;
  title: string;
  mediaId?: string | number;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  href: string;
}

interface ActivateSessionInput {
  embedUrl: string;
  title: string;
  mediaId?: string | number;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  href: string;
}

interface DockRegistration {
  element: HTMLDivElement;
  sessionKey: string;
}

interface MiniPlayerContextValue {
  session: MiniPlayerSession | null;
  isMini: boolean;
  setIsMini: (mini: boolean) => void;
  toggleMini: (input: ActivateSessionInput) => void;
  closePlayer: () => void;
  setDockTarget: (
    target: HTMLDivElement | null,
    expectedSessionKey: string,
    clearingElement?: HTMLDivElement | null
  ) => void;
  getSessionMeta: (input: {
    embedUrl: string;
    mediaId?: string | number;
    mediaType?: 'movie' | 'tv';
    season?: number;
    episode?: number;
  }) => { sessionKey: string; resolvedUrl: string };
  activateSession: (input: ActivateSessionInput) => void;
}

const MiniPlayerContext = createContext<MiniPlayerContextValue | null>(null);

function buildSessionKey(
  mediaType?: 'movie' | 'tv',
  mediaId?: string | number,
  season?: number,
  episode?: number,
  fallbackUrl = ''
): string {
  if (mediaId && mediaType) {
    return `${mediaType}:${String(mediaId)}:s${season ?? 1}:e${episode ?? 1}`;
  }
  return `url:${fallbackUrl}`;
}

export function MiniPlayerProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [session, setSession] = useState<MiniPlayerSession | null>(null);
  const [isMini, setIsMiniState] = useState(false);
  const [dock, setDock] = useState<DockRegistration | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playerShellRef = useRef<HTMLDivElement | null>(null);
  const initialProgressCacheRef = useRef<Record<string, number | null>>({});

  const resolveResumeUrl = useCallback(
    (input: {
      embedUrl: string;
      mediaId?: string | number;
      mediaType?: 'movie' | 'tv';
      season?: number;
      episode?: number;
      sessionKey: string;
    }) => {
      if (!input.mediaId || !input.mediaType || typeof window === 'undefined') {
        return input.embedUrl;
      }

      if (!(input.sessionKey in initialProgressCacheRef.current)) {
        let resumeSeconds: number | null = null;
        try {
          const stringId = String(input.mediaId);
          const key = makeKey(input.mediaType, stringId);
          const history = readHistory();
          const saved = history[key] || history[stringId];

          const matchesEpisode =
            input.mediaType === 'movie' ||
            ((saved?.season ?? 1) === (input.season ?? 1) &&
              (saved?.episode ?? 1) === (input.episode ?? 1));

          if (
            saved &&
            matchesEpisode &&
            saved.currentTime > 15 &&
            (saved.progressPercent ?? 0) < 95
          ) {
            resumeSeconds = Math.floor(saved.currentTime);
          }
        } catch {
          resumeSeconds = null;
        }
        initialProgressCacheRef.current[input.sessionKey] = resumeSeconds;
      }

      const savedSeconds = initialProgressCacheRef.current[input.sessionKey];
      if (!savedSeconds || savedSeconds <= 0) {
        return input.embedUrl;
      }

      try {
        const url = new URL(input.embedUrl, window.location.origin);
        url.searchParams.set('progress', String(savedSeconds));
        return url.toString();
      } catch {
        const separator = input.embedUrl.includes('?') ? '&' : '?';
        return `${input.embedUrl}${separator}progress=${savedSeconds}`;
      }
    },
    []
  );

  const getSessionMeta = useCallback(
    (input: {
      embedUrl: string;
      mediaId?: string | number;
      mediaType?: 'movie' | 'tv';
      season?: number;
      episode?: number;
    }) => {
      const sessionKey = buildSessionKey(
        input.mediaType,
        input.mediaId,
        input.season,
        input.episode,
        input.embedUrl
      );
      const resolvedUrl = resolveResumeUrl({ ...input, sessionKey });
      return { resolvedUrl, sessionKey };
    },
    [resolveResumeUrl]
  );

  const isOnActiveWatchRoute = useMemo(() => {
    if (!session) return false;
    if (session.mediaType === 'movie' && session.mediaId) {
      return pathname === `/watch/${String(session.mediaId)}`;
    }
    if (session.mediaType === 'tv' && session.mediaId) {
      if (pathname !== `/tv/${String(session.mediaId)}`) return false;
      const s = Number(searchParams.get('season') || '1');
      const e = Number(searchParams.get('episode') || '1');
      return s === (session.season ?? 1) && e === (session.episode ?? 1);
    }
    return pathname === session.href;
  }, [session, pathname, searchParams]);

  const setIsMini = useCallback((mini: boolean) => {
    setIsMiniState(mini);
  }, []);

  const closePlayer = useCallback(() => {
    setSession(null);
    setIsMiniState(false);
    setDock(null);
  }, []);

  const setDockTarget = useCallback(
    (
      target: HTMLDivElement | null,
      expectedSessionKey: string,
      clearingElement?: HTMLDivElement | null
    ) => {
      setDock((prev) => {
        if (target) {
          if (
            prev &&
            prev.element === target &&
            prev.sessionKey === expectedSessionKey
          ) {
            return prev;
          }
          return { element: target, sessionKey: expectedSessionKey };
        }
        // Only clear if the unmounting element is still the registered one
        if (!prev) return prev;
        if (clearingElement && prev.element !== clearingElement) {
          return prev;
        }
        if (prev.sessionKey === expectedSessionKey) {
          return null;
        }
        return prev;
      });
    },
    []
  );

  const activateSession = useCallback(
    (input: ActivateSessionInput) => {
      const { resolvedUrl, sessionKey } = getSessionMeta(input);
      // Opening or returning to a watch page always docks into the main player
      setIsMiniState(false);
      setSession((prev) => {
        if (prev && prev.sessionKey === sessionKey) {
          // Keep active iframe URL stable if the same title/episode is already mounted
          if (prev.title === input.title && prev.href === input.href) {
            return prev;
          }
          return { ...prev, title: input.title, href: input.href };
        }
        return {
          sessionKey,
          embedUrl: resolvedUrl,
          title: input.title,
          mediaId: input.mediaId,
          mediaType: input.mediaType,
          season: input.season,
          episode: input.episode,
          href: input.href,
        };
      });
    },
    [getSessionMeta]
  );

  const toggleMini = useCallback(
    (input: ActivateSessionInput) => {
      const { resolvedUrl, sessionKey } = getSessionMeta(input);
      setSession((prev) => {
        if (prev && prev.sessionKey === sessionKey) {
          return prev;
        }
        return {
          sessionKey,
          embedUrl: resolvedUrl,
          title: input.title,
          mediaId: input.mediaId,
          mediaType: input.mediaType,
          season: input.season,
          episode: input.episode,
          href: input.href,
        };
      });
      setIsMiniState((prev) => !prev);
    },
    [getSessionMeta]
  );

  const dockTarget = dock?.element ?? null;
  const canDockInPage =
    Boolean(session) &&
    !isMini &&
    isOnActiveWatchRoute &&
    Boolean(dockTarget) &&
    dock?.sessionKey === session?.sessionKey;

  // Position the SINGLE persistent iframe container over dockTarget without remounting it
  useLayoutEffect(() => {
    const shell = playerShellRef.current;
    if (!shell) return;

    if (!canDockInPage || !dockTarget) {
      shell.style.top = '';
      shell.style.left = '';
      shell.style.width = '';
      shell.style.height = '';
      return;
    }

    let rafId = 0;

    const syncBounds = () => {
      if (!playerShellRef.current || !dockTarget) return;
      const rect = dockTarget.getBoundingClientRect();
      playerShellRef.current.style.top = `${rect.top}px`;
      playerShellRef.current.style.left = `${rect.left}px`;
      playerShellRef.current.style.width = `${rect.width}px`;
      playerShellRef.current.style.height = `${rect.height}px`;
    };

    const scheduleSync = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncBounds);
    };

    syncBounds();
    // Re-sync after initial entrance animation settles
    const settleTimer = window.setTimeout(scheduleSync, 320);

    const observer = new ResizeObserver(scheduleSync);
    observer.observe(dockTarget);
    observer.observe(document.documentElement);

    window.addEventListener('scroll', scheduleSync, { passive: true });
    window.addEventListener('resize', scheduleSync, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      observer.disconnect();
      window.removeEventListener('scroll', scheduleSync);
      window.removeEventListener('resize', scheduleSync);
    };
  }, [canDockInPage, dockTarget]);

  const value = useMemo<MiniPlayerContextValue>(
    () => ({
      session,
      isMini,
      setIsMini,
      toggleMini,
      closePlayer,
      setDockTarget,
      getSessionMeta,
      activateSession,
    }),
    [
      session,
      isMini,
      setIsMini,
      toggleMini,
      closePlayer,
      setDockTarget,
      getSessionMeta,
      activateSession,
    ]
  );

  const showFloatingChrome = Boolean(session) && !canDockInPage;

  return (
    <MiniPlayerContext.Provider value={value}>
      {children}

      {/* Single persistent player container: NEVER unmounts/remounts across docked <-> mini switches */}
      {session && (
        <div
          ref={playerShellRef}
          style={{ transform: 'translate3d(0, 0, 0)' }}
          className={
            showFloatingChrome
              ? 'fixed bottom-20 xl:bottom-4 right-4 sm:right-6 z-50 w-72 sm:w-96 bg-neutral-950 rounded-2xl overflow-hidden border border-[#0529f5]/60 shadow-2xl shadow-black/90 flex flex-col-reverse'
              : 'fixed z-20 bg-neutral-950 rounded-2xl overflow-hidden shadow-2xl flex flex-col'
          }
        >
          {/* Child 0 is always the iframe wrapper so toggling the mini bar never remounts the iframe */}
          <div className={showFloatingChrome ? 'w-full aspect-video bg-black' : 'w-full h-full bg-black'}>
            <iframe
              key={session.sessionKey}
              ref={iframeRef}
              src={session.embedUrl}
              className="w-full h-full border-0"
              allowFullScreen
              allow="encrypted-media; autoplay *; fullscreen *; picture-in-picture *"
              title={session.title}
            />
          </div>

          {showFloatingChrome && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-neutral-900/95 border-b border-white/10">
              <span className="text-[11px] font-semibold text-neutral-200 truncate">
                {session.title}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {isOnActiveWatchRoute ? (
                  <button
                    type="button"
                    onClick={() => setIsMiniState(false)}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-800 hover:bg-[#0529f5] hover:text-white text-neutral-200 border border-white/10 transition-colors cursor-pointer"
                  >
                    Dock
                  </button>
                ) : (
                  <Link
                    href={session.href}
                    onClick={() => setIsMiniState(false)}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-800 hover:bg-[#0529f5] hover:text-white text-neutral-200 border border-white/10 transition-colors"
                  >
                    Watch
                  </Link>
                )}
                <button
                  type="button"
                  onClick={closePlayer}
                  aria-label="Close mini player"
                  className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-800 hover:bg-red-600 text-neutral-200 border border-white/10 transition-colors cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </MiniPlayerContext.Provider>
  );
}

export function useMiniPlayer() {
  const ctx = useContext(MiniPlayerContext);
  if (!ctx) {
    throw new Error('useMiniPlayer must be used within a MiniPlayerProvider');
  }
  return ctx;
}