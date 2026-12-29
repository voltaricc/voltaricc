'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

let isLoading = false;
let isGlowMounted = false;
let initialized = false;
let loadStartedAt = 0;
let stopTimer: ReturnType<typeof setTimeout> | null = null;
let unmountTimer: ReturnType<typeof setTimeout> | null = null;
let safetyTimer: ReturnType<typeof setTimeout> | null = null;
let fadeInRaf: number | null = null;
let clickListenerAttached = false;
const listeners = new Set<() => void>();

const MIN_GLOW_MS = 900;
const FADE_OUT_MS = 420;
const SAFETY_TIMEOUT_MS = 8000;

let snapshot = { active: false, mounted: false };

function emit() {
  snapshot = { active: isLoading, mounted: isGlowMounted };
  for (const listener of listeners) {
    listener();
  }
}

function clearTimers() {
  if (stopTimer) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }
  if (unmountTimer) {
    clearTimeout(unmountTimer);
    unmountTimer = null;
  }
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }
  if (fadeInRaf !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(fadeInRaf);
    fadeInRaf = null;
  }
}

export function startRouteLoading() {
  if (typeof window === 'undefined') return;
  clearTimers();
  loadStartedAt = Date.now();

  if (!isGlowMounted) {
    isGlowMounted = true;
    emit();
    fadeInRaf = requestAnimationFrame(() => {
      fadeInRaf = null;
      isLoading = true;
      emit();
    });
  } else if (!isLoading) {
    isLoading = true;
    emit();
  }

  safetyTimer = setTimeout(() => {
    safetyTimer = null;
    if (isLoading || isGlowMounted) {
      isLoading = false;
      emit();
      unmountTimer = setTimeout(() => {
        unmountTimer = null;
        if (!isLoading) {
          isGlowMounted = false;
          emit();
        }
      }, FADE_OUT_MS);
    }
  }, SAFETY_TIMEOUT_MS);
}

export function finishRouteLoading() {
  if (typeof window === 'undefined' || (!isLoading && !isGlowMounted)) return;
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }
  const elapsed = Date.now() - loadStartedAt;
  const remaining = Math.max(0, MIN_GLOW_MS - elapsed);
  if (stopTimer) clearTimeout(stopTimer);
  stopTimer = setTimeout(() => {
    stopTimer = null;
    if (isLoading) {
      isLoading = false;
      emit();
    }
    if (unmountTimer) clearTimeout(unmountTimer);
    unmountTimer = setTimeout(() => {
      unmountTimer = null;
      if (!isLoading && isGlowMounted) {
        isGlowMounted = false;
        emit();
      }
    }, FADE_OUT_MS);
  }, remaining);
}

function handleDocumentClick(event: MouseEvent) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }

  const target = event.target;
  if (!(target instanceof Element)) return;
  const anchor = target.closest('a[href]');
  if (!(anchor instanceof HTMLAnchorElement)) return;
  if (anchor.target && anchor.target !== '_self') return;
  if (anchor.hasAttribute('download')) return;

  const rawHref = anchor.getAttribute('href');
  if (!rawHref || rawHref.startsWith('#')) return;

  try {
    const nextUrl = new URL(anchor.href, window.location.href);
    if (nextUrl.origin !== window.location.origin) return;
    if (
      nextUrl.pathname === window.location.pathname &&
      nextUrl.search === window.location.search
    ) {
      return;
    }
    startRouteLoading();
  } catch {
    // Ignore malformed hrefs
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== 'undefined' && !clickListenerAttached) {
    clickListenerAttached = true;
    document.addEventListener('click', handleDocumentClick, true);
  }
  return () => {
    listeners.delete(listener);
  };
}

const SERVER_SNAPSHOT = { active: false, mounted: false };

function getSnapshot() {
  return snapshot;
}

function getServerSnapshot() {
  return SERVER_SNAPSHOT;
}

export function useRouteLoading(): { active: boolean; mounted: boolean } {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  // Play a brief simultaneous glow on first page load
  useEffect(() => {
    if (initialized) return;
    initialized = true;
    startRouteLoading();
    finishRouteLoading();
  }, []);

  // Stop once the new route commits
  useEffect(() => {
    finishRouteLoading();
  }, [routeKey]);

  return state;
}
