'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { makeKey, readHistory } from '@/lib/watchHistory';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

interface AmbientPlayerWrapperProps {
  embedUrl: string;
  title: string;
  imagePath?: string | null;
  mediaId?: string | number;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
}

const DEFAULT_PALETTE = [
  'rgb(5, 41, 245)',    // Primary Voltarix blue (#0529f5)
  'rgb(37, 73, 255)',   // Electric blue
  'rgb(79, 70, 229)',   // Deep indigo
  'rgb(29, 78, 216)',   // Cobalt blue
];

function toRgba(rgb: string | undefined, alpha: number): string {
  const safeRgb =
    typeof rgb === 'string' && rgb.startsWith('rgb(') ? rgb : DEFAULT_PALETTE[0];
  return safeRgb.replace('rgb(', 'rgba(').replace(')', `, ${alpha})`);
}

function buildAmbientGradient(primary: string, secondary: string): string {
  return `
    radial-gradient(ellipse 34% 40% at 35% 44%, ${toRgba(primary, 0.8)} 0%, ${toRgba(primary, 0.35)} 48%, transparent 100%),
    radial-gradient(ellipse 34% 40% at 65% 56%, ${toRgba(secondary, 0.76)} 0%, ${toRgba(secondary, 0.32)} 48%, transparent 100%)
  `;
}

function isFromPlayerFrame(
  source: MessageEventSource | null,
  iframeWin: Window | null
): boolean {
  if (!iframeWin || !source) return true;
  if (source === iframeWin) return true;

  try {
    let current = source as Window;
    for (let i = 0; i < 5; i++) {
      const parent = current.parent;
      if (!parent || parent === current) break;
      if (parent === iframeWin) return true;
      current = parent;
    }
  } catch {
    // Allow non-self-origin messages if cross-origin parent traversal is blocked
    return true;
  }

  return false;
}

// Normalises string or nested object postMessage payloads into a common shape
function parsePlayerMessage(rawData: unknown): {
  eventName: string;
  currentTime?: number;
  type?: string;
} | null {
  try {
    const parsed =
      typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
    if (!parsed || typeof parsed !== 'object') return null;

    const record = parsed as Record<string, unknown>;
    if (record.type === 'MEDIA_DATA') return { eventName: '', type: 'MEDIA_DATA' };

    const nestedSource =
      record.data && typeof record.data === 'object'
        ? (record.data as Record<string, unknown>)
        : record.payload && typeof record.payload === 'object'
          ? (record.payload as Record<string, unknown>)
          : null;

    const nested = nestedSource ? { ...record, ...nestedSource } : record;

    const eventName = String(
      nested.event || nested.type || nested.state || nested.action || ''
    ).toLowerCase();

    let currentTime: number | undefined;
    if (typeof nested.currentTime === 'number' && Number.isFinite(nested.currentTime)) {
      currentTime = nested.currentTime;
    } else if (
      typeof nested.currentTime === 'string' &&
      nested.currentTime.trim() !== ''
    ) {
      const numericTime = Number(nested.currentTime);
      if (Number.isFinite(numericTime)) currentTime = numericTime;
    }

    return { eventName, currentTime, type: String(record.type || '') };
  } catch {
    return null;
  }
}

export default function AmbientPlayerWrapper({
  embedUrl,
  title,
  imagePath,
  mediaId,
  mediaType,
  season,
  episode,
}: AmbientPlayerWrapperProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  // 1. Append saved &progress={seconds} when resuming an in-progress title/episode
  const initialProgressRef = useRef<{
    key: string;
    seconds: number | null;
  }>({ key: '', seconds: null });

  const resolvedUrl = useMemo(() => {
    if (!isClient || !mediaId || !mediaType) {
      return embedUrl;
    }

    const sessionKey = `${mediaType}:${String(mediaId)}:s${season ?? 1}:e${episode ?? 1}`;

    if (initialProgressRef.current.key !== sessionKey) {
      let resumeSeconds: number | null = null;
      try {
        const stringId = String(mediaId);
        const key = makeKey(mediaType, stringId);
        const history = readHistory();
        const saved = history[key] || history[stringId];

        const matchesEpisode =
          mediaType === 'movie' ||
          ((saved?.season ?? 1) === (season ?? 1) &&
            (saved?.episode ?? 1) === (episode ?? 1));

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

      initialProgressRef.current = {
        key: sessionKey,
        seconds: resumeSeconds,
      };
    }

    const savedSeconds = initialProgressRef.current.seconds;
    if (savedSeconds === null || savedSeconds <= 0) {
      return embedUrl;
    }

    try {
      const url = new URL(embedUrl, window.location.origin);
      url.searchParams.set('progress', String(savedSeconds));
      return url.toString();
    } catch {
      const separator = embedUrl.includes('?') ? '&' : '?';
      return `${embedUrl}${separator}progress=${savedSeconds}`;
    }
  }, [isClient, embedUrl, mediaId, mediaType, season, episode]);

  const [paletteState, setPaletteState] = useState<{
    imagePath: string | null | undefined;
    colors: string[];
  }>({
    imagePath: null,
    colors: DEFAULT_PALETTE,
  });

  const [playback, setPlayback] = useState<{
    url: string;
    isPlaying: boolean;
    phase: number;
    prevPhase: number;
    pulseBoost: boolean;
  }>({
    url: '',
    isPlaying: false,
    phase: 0,
    prevPhase: 0,
    pulseBoost: false,
  });

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastPhaseTickRef = useRef(0);
  const lastPhaseMediaTimeRef = useRef<number | null>(null);
  const lastNativeTimeUpdateRef = useRef(0);
  const pulseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [miniMode, setMiniMode] = useState(false);

  const safePalette =
    imagePath && paletteState.imagePath === imagePath && paletteState.colors.length > 0
      ? paletteState.colors
      : DEFAULT_PALETTE;
  const isPlaying = playback.url === resolvedUrl ? Boolean(playback.isPlaying) : false;
  const phase =
    playback.url === resolvedUrl && Number.isFinite(playback.phase)
      ? Math.max(0, Math.trunc(playback.phase))
      : 0;
  const prevPhase =
    playback.url === resolvedUrl && Number.isFinite(playback.prevPhase)
      ? Math.max(0, Math.trunc(playback.prevPhase))
      : phase;
  const pulseBoost = playback.url === resolvedUrl ? Boolean(playback.pulseBoost) : false;

  // Reset timer refs whenever the active stream URL changes
  useEffect(() => {
    lastPhaseTickRef.current = 0;
    lastPhaseMediaTimeRef.current = null;
    lastNativeTimeUpdateRef.current = 0;

    if (pulseTimeoutRef.current) {
      clearTimeout(pulseTimeoutRef.current);
      pulseTimeoutRef.current = null;
    }
  }, [resolvedUrl]);

  // 2. Sample artwork colours safely with cancellation and fallback reset
  useEffect(() => {
    if (!imagePath) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.src = `https://image.tmdb.org/t/p/w300${imagePath}`;

    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setPaletteState({ imagePath, colors: DEFAULT_PALETTE });
          return;
        }

        canvas.width = 16;
        canvas.height = 16;
        ctx.drawImage(img, 0, 0, 16, 16);

        const data = ctx.getImageData(0, 0, 16, 16).data;
        const candidates: { r: number; g: number; b: number; score: number }[] = [];

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const brightness = r + g + b;
          const saturation = Math.max(r, g, b) - Math.min(r, g, b);

          if (brightness > 60 && brightness < 725 && saturation > 15) {
            candidates.push({ r, g, b, score: saturation + brightness * 0.15 });
          }
        }

        // Prioritize vivid pixels and pick distinct colours so phase shifts are visible
        candidates.sort((a, b) => b.score - a.score);
        const picked: typeof candidates = [];
        for (const c of candidates) {
          const isDistinct = picked.every(
            (p) =>
              Math.abs(p.r - c.r) + Math.abs(p.g - c.g) + Math.abs(p.b - c.b) >= 65
          );
          if (isDistinct) {
            picked.push(c);
            if (picked.length === 8) break;
          }
        }

        const sampled =
          picked.length >= 2
            ? picked.map((c) => `rgb(${c.r}, ${c.g}, ${c.b})`)
            : candidates.slice(0, 8).map((c) => `rgb(${c.r}, ${c.g}, ${c.b})`);

        if (sampled.length >= 2) {
          setPaletteState({ imagePath, colors: sampled });
        } else {
          setPaletteState({ imagePath, colors: DEFAULT_PALETTE });
        }
      } catch {
        if (!cancelled) setPaletteState({ imagePath, colors: DEFAULT_PALETTE });
      }
    };

    img.onerror = () => {
      if (!cancelled) setPaletteState({ imagePath, colors: DEFAULT_PALETTE });
    };

    return () => {
      cancelled = true;
    };
  }, [imagePath]);

  // 3. Listen to player postMessage events (objects or JSON strings)
  useEffect(() => {
    const triggerPulse = () => {
      setPlayback((prev) => ({
        ...(prev.url === resolvedUrl ? prev : { phase: 0, prevPhase: 0 }),
        url: resolvedUrl,
        isPlaying: true,
        pulseBoost: true,
      }));
      if (pulseTimeoutRef.current) clearTimeout(pulseTimeoutRef.current);
      pulseTimeoutRef.current = setTimeout(() => {
        setPlayback((prev) =>
          prev.url === resolvedUrl ? { ...prev, pulseBoost: false } : prev
        );
        pulseTimeoutRef.current = null;
      }, 600);
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin === window.location.origin) return;

      const iframeWin = iframeRef.current?.contentWindow ?? null;
      if (!isFromPlayerFrame(event.source, iframeWin)) return;

      const parsed = parsePlayerMessage(event.data);
      try {
        if (localStorage.getItem('voltarix_debug_player') === '1') {
          console.debug('[AmbientPlayerWrapper] postMessage:', {
            origin: event.origin,
            raw: event.data,
            parsed,
          });
        }
      } catch {
        // Ignore storage access errors in restricted contexts
      }
      if (!parsed || parsed.type === 'MEDIA_DATA') return;

      const { eventName, currentTime } = parsed;

      if (eventName === 'play' || eventName === 'playing' || eventName === 'resume') {
        triggerPulse();
      } else if (
        eventName === 'pause' ||
        eventName === 'paused' ||
        eventName === 'ended' ||
        eventName === 'complete' ||
        eventName === 'waiting' ||
        eventName === 'buffering' ||
        eventName === 'seeking'
      ) {
        setPlayback((prev) => ({
          ...(prev.url === resolvedUrl
            ? prev
            : { phase: 0, prevPhase: 0, pulseBoost: false }),
          url: resolvedUrl,
          isPlaying: false,
        }));
      } else if (
        eventName === 'timeupdate' ||
        eventName === 'progress' ||
        eventName === 'time'
      ) {
        const now = Date.now();
        lastNativeTimeUpdateRef.current = now;

        const mediaDelta =
          typeof currentTime === 'number' && lastPhaseMediaTimeRef.current !== null
            ? Math.abs(currentTime - lastPhaseMediaTimeRef.current)
            : 2.5;

        const shouldAdvancePhase =
          mediaDelta >= 1.5 && now - lastPhaseTickRef.current >= 2200;

        if (shouldAdvancePhase) {
          lastPhaseTickRef.current = now;
          if (typeof currentTime === 'number') {
            lastPhaseMediaTimeRef.current = currentTime;
          }
        } else if (
          typeof currentTime === 'number' &&
          lastPhaseMediaTimeRef.current === null
        ) {
          lastPhaseMediaTimeRef.current = currentTime;
        }

        setPlayback((prev) => {
          const base =
            prev.url === resolvedUrl
              ? prev
              : { phase: 0, prevPhase: 0, pulseBoost: false };
          const currentPhase = Number.isFinite(base.phase) ? base.phase : 0;
          const currentPrevPhase = Number.isFinite(base.prevPhase)
            ? base.prevPhase
            : currentPhase;
          return {
            ...base,
            url: resolvedUrl,
            isPlaying: true,
            prevPhase: shouldAdvancePhase ? currentPhase : currentPrevPhase,
            phase: shouldAdvancePhase ? currentPhase + 1 : currentPhase,
          };
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      if (pulseTimeoutRef.current) {
        clearTimeout(pulseTimeoutRef.current);
        pulseTimeoutRef.current = null;
      }
    };
  }, [resolvedUrl]);

  // Fallback phase cycle when player reports play/pause without frequent timeupdate events
  useEffect(() => {
    if (!isPlaying || safePalette.length <= 1) return;

    const timer = setInterval(() => {
      if (document.hidden) return;
      const now = Date.now();
      if (now - lastNativeTimeUpdateRef.current < 3000) return;
      if (now - lastPhaseTickRef.current < 2200) return;

      lastPhaseTickRef.current = now;
      setPlayback((prev) => {
        if (prev.url !== resolvedUrl || !prev.isPlaying) return prev;
        const currentPhase = Number.isFinite(prev.phase) ? prev.phase : 0;
        return {
          ...prev,
          prevPhase: currentPhase,
          phase: currentPhase + 1,
        };
      });
    }, 2500);

    return () => clearInterval(timer);
  }, [isPlaying, resolvedUrl, safePalette.length]);

  const secondaryOffset = safePalette.length > 2 ? 2 : 1;
  const getColorsForPhase = (step: number) => {
    const safeStep = Number.isFinite(step) ? Math.max(0, Math.trunc(step)) : 0;
    return {
      primary: safePalette[safeStep % safePalette.length] ?? DEFAULT_PALETTE[0],
      secondary:
        safePalette[(safeStep + secondaryOffset) % safePalette.length] ??
        DEFAULT_PALETTE[1],
    };
  };

  const activeColors = getColorsForPhase(phase);
  const showLayerB = phase % 2 === 1;
  const layerAColors = getColorsForPhase(showLayerB ? prevPhase : phase);
  const layerBColors = getColorsForPhase(showLayerB ? phase : prevPhase);

  return (
    <div className="animate-fade-in">
      <div className="relative">
        {/* Wide, Edge-Free Radial Ambient Glow (dual-layer GPU crossfade) */}
        <div
          aria-hidden="true"
          style={{ transform: 'translate3d(0, 0, 0)' }}
          className={`pointer-events-none select-none absolute -inset-24 md:-inset-32 transition-[opacity,transform] duration-700 ease-out ${
            miniMode
              ? 'opacity-25 scale-[0.98]'
              : isPlaying
                ? pulseBoost
                  ? 'opacity-100 scale-[1.05]'
                  : 'opacity-100 scale-100'
                : 'opacity-35 scale-[0.97]'
          }`}
        >
          <div
            style={{
              background: buildAmbientGradient(
                layerAColors.primary,
                layerAColors.secondary
              ),
            }}
            className={`absolute inset-0 transition-opacity duration-[1600ms] ease-in-out ${
              showLayerB ? 'opacity-0' : 'opacity-100'
            }`}
          />
          <div
            style={{
              background: buildAmbientGradient(
                layerBColors.primary,
                layerBColors.secondary
              ),
            }}
            className={`absolute inset-0 transition-opacity duration-[1600ms] ease-in-out ${
              showLayerB ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </div>

        {/* Inner Bezel Rim Glow */}
        <div
          aria-hidden="true"
          style={{
            transform: 'translate3d(0, 0, 0)',
            backgroundColor: toRgba(activeColors.primary, 0.72),
          }}
          className={`pointer-events-none select-none absolute -inset-2 rounded-3xl blur-2xl transition-[opacity,transform,background-color] duration-[1400ms] ease-in-out ${
            miniMode ? 'opacity-20' : isPlaying ? 'opacity-100' : 'opacity-25'
          }`}
        />

        {/* Docked Slot Placeholder (prevents layout jump while in Mini Player) */}
        {miniMode && (
          <div className="relative w-full aspect-video bg-neutral-950/90 rounded-2xl flex flex-col items-center justify-center gap-3 px-6 text-center shadow-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#6e85ff]">
              <span className="h-2 w-2 rounded-full bg-[#0529f5] animate-pulse" />
              Playing in Mini Player
            </div>
            <p className="text-sm text-neutral-300 font-medium line-clamp-1 max-w-md">
              {title}
            </p>
            <button
              type="button"
              onClick={() => setMiniMode(false)}
              className="px-4 py-2 rounded-full text-xs font-semibold bg-[#0529f5] hover:bg-[#1e3fff] text-white transition-colors cursor-pointer shadow-lg"
            >
              Dock Back to Player
            </button>
          </div>
        )}

        {/* Persistent Player Frame (single iframe keeps playback alive across mode switches) */}
        <div
          key="player-frame"
          style={{ transform: 'translate3d(0, 0, 0)' }}
          className={
            miniMode
              ? 'fixed bottom-20 xl:bottom-4 right-4 sm:right-6 z-50 w-72 sm:w-96 bg-neutral-950 rounded-2xl overflow-hidden border border-[#0529f5]/60 shadow-2xl shadow-black/90 flex flex-col-reverse'
              : 'relative w-full aspect-video bg-neutral-950 rounded-2xl overflow-hidden shadow-2xl'
          }
        >
          <div className={miniMode ? 'w-full aspect-video' : 'w-full h-full'}>
            <iframe
              ref={iframeRef}
              src={resolvedUrl}
              className="w-full h-full border-0"
              allowFullScreen
              allow="encrypted-media; autoplay *; fullscreen *; picture-in-picture *"
              title={title}
            />
          </div>

          {miniMode && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-neutral-900/95 border-b border-white/10">
              <span className="text-[11px] font-semibold text-neutral-200 truncate">
                {title}
              </span>
              <button
                type="button"
                onClick={() => setMiniMode(false)}
                aria-label="Dock mini player back to page"
                className="shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-800 hover:bg-[#0529f5] hover:text-white text-neutral-200 border border-white/10 transition-colors cursor-pointer"
              >
                Dock
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Player Controls Bar */}
      <div className="relative z-10 mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setMiniMode((prev) => !prev)}
          aria-pressed={miniMode}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-neutral-900/90 hover:bg-neutral-800 hover:border-[#0529f5] text-neutral-200 border border-white/15 transition-colors cursor-pointer"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-3.5 h-3.5 text-[#6e85ff]"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="14" rx="2" />
            <rect x="12" y="10" width="7" height="5" rx="1" fill="currentColor" />
          </svg>
          {miniMode ? 'Dock Back to Player' : 'Mini Player'}
        </button>
      </div>
    </div>
  );
}
