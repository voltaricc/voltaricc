'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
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

export interface RegisteredPlayerSession {
  resolvedUrl: string;
  sessionKey: string;
  isMini: boolean;
  toggleMini: () => void;
}

interface MiniPlayerContextValue {
  session: MiniPlayerSession | null;
  isMini: boolean;
  setIsMini: (mini: boolean) => void;
  closePlayer: () => void;
  setDockTarget: (target: HTMLDivElement | null, expectedSessionKey: string) => void;
  registerSession: (input: {
    embedUrl: string;
    title: string;
    mediaId?: string | number;
    mediaType?: 'movie' | 'tv';
    season?: number;
    episode?: number;
    href: string;
  }) => RegisteredPlayerSession;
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
  const [dockTarget, setDockTargetState] = useState<HTMLDivElement | null>(null);
  const [dockSessionKey, setDockSessionKey] = useState<string>('');

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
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

  const buildSessionMeta = useCallback(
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

  useEffect(() => {
    if (!session) return;
    if (!isOnActiveWatchRoute && !isMini) {
      setIsMiniState(true);
    }
  }, [session, isOnActiveWatchRoute, isMini]);

  const setIsMini = useCallback((mini: boolean) => {
    setIsMiniState(mini);
  }, []);

  const closePlayer = useCallback(() => {
    setSession(null);
    setIsMiniState(false);
    setDockTargetState(null);
    setDockSessionKey('');
  }, []);

  const setDockTarget = useCallback(
    (target: HTMLDivElement | null, expectedSessionKey: string) => {
      setDockTargetState((prev) => (target ? target : prev === target ? null : prev));
      if (target) {
        setDockSessionKey(expectedSessionKey);
      } else if (dockSessionKey === expectedSessionKey) {
        setDockTargetState(null);
        setDockSessionKey('');
      }
    },
    [dockSessionKey]
  );

  const activateSession = useCallback((nextSession: MiniPlayerSession) => {
    setSession((prev) => {
      if (
        prev &&
        prev.sessionKey === nextSession.sessionKey &&
        prev.embedUrl === nextSession.embedUrl
      ) {
        return prev;
      }
      return nextSession;
    });
  }, []);

  const registerSession = useCallback(
    (input: {
      embedUrl: string;
      title: string;
      mediaId?: string | number;
      mediaType?: 'movie' | 'tv';
      season?: number;
      episode?: number;
      href: string;
    }): RegisteredPlayerSession => {
      const { resolvedUrl, sessionKey } = buildSessionMeta(input);
      return {
        resolvedUrl,
        sessionKey,
        isMini: session?.sessionKey === sessionKey ? isMini : false,
        toggleMini: () => {
          activateSession({
            sessionKey,
            embedUrl: resolvedUrl,
            title: input.title,
            mediaId: input.mediaId,
            mediaType: input.mediaType,
            season: input.season,
            episode: input.episode,
            href: input.href,
          });
          setIsMiniState((prev) =>
            session?.sessionKey === sessionKey ? !prev : true
          );
        },
      };
    },
    [buildSessionMeta, session, isMini, activateSession]
  );

  const value = useMemo<MiniPlayerContextValue>(
    () => ({
      session,
      isMini,
      setIsMini,
      closePlayer,
      setDockTarget,
      registerSession,
    }),
    [session, isMini, setIsMini, closePlayer, setDockTarget, registerSession]
  );

  const canDockInPage =
    Boolean(session) &&
    !isMini &&
    isOnActiveWatchRoute &&
    Boolean(dockTarget) &&
    dockSessionKey === session?.sessionKey;

  const iframeElement = session ? (
    <iframe
      key={session.sessionKey}
      ref={iframeRef}
      src={session.embedUrl}
      className="w-full h-full border-0"
      allowFullScreen
      allow="encrypted-media; autoplay *; fullscreen *; picture-in-picture *"
      title={session.title}
    />
  ) : null;

  return (
    <MiniPlayerContext.Provider value={value}>
      {children}

      {session && canDockInPage && dockTarget
        ? createPortal(iframeElement, dockTarget)
        : null}

      {session && (!canDockInPage || isMini) ? (
        <div
          style={{ transform: 'translate3d(0, 0, 0)' }}
          className="fixed bottom-20 xl:bottom-4 right-4 sm:right-6 z-50 w-72 sm:w-96 bg-neutral-950 rounded-2xl overflow-hidden border border-[#0529f5]/60 shadow-2xl shadow-black/90 flex flex-col-reverse"
        >
          <div className="w-full aspect-video bg-black">{iframeElement}</div>

          <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-neutral-900/95 border-b border-white/10">
            <span className="text-[11px] font-semibold text-neutral-200 truncate">
              {session.title}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <Link
                href={session.href}
                onClick={() => setIsMiniState(false)}
                className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-800 hover:bg-[#0529f5] hover:text-white text-neutral-200 border border-white/10 transition-colors"
              >
                Watch
              </Link>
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
        </div>
      ) : null}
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