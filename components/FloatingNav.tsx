'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useRouteLoading } from '@/lib/routeLoading';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

const NAV_ITEMS = [
  { label: 'Home', href: '/' },
  { label: 'Movies', href: '/movies' },
  { label: 'TV', href: '/tv' },
  { label: 'Library', href: '/library' },
  { label: 'History', href: '/history' },
];

export default function FloatingNav() {
  const pathname = usePathname();
  const { active: isGlowActive, mounted: isGlowMounted } = useRouteLoading();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});

  useLayoutEffect(() => {
    const pill = pillRef.current;
    const container = containerRef.current;
    if (!pill || !container || !mounted) return;

    const syncPill = () => {
      const activeEl = itemRefs.current[pathname];
      if (!activeEl) {
        pill.style.opacity = '0';
        return;
      }
      pill.style.width = `${activeEl.offsetWidth}px`;
      pill.style.transform = `translate3d(${activeEl.offsetLeft}px, 0, 0)`;
      pill.style.opacity = '1';
    };

    syncPill();

    window.addEventListener('resize', syncPill, { passive: true });
    return () => window.removeEventListener('resize', syncPill);
  }, [mounted, pathname]);

  return (
    <nav
      aria-label="Floating Navigation"
      className="fixed bottom-3 md:bottom-4 left-1/2 -translate-x-1/2 z-50 pointer-events-auto"
    >
      <div
        ref={containerRef}
        className={`relative flex items-center gap-1 sm:gap-2 px-3 py-2 bg-neutral-950/40 backdrop-blur-md border border-white/10 rounded-full shadow-2xl shadow-black/80 transition-shadow duration-300 ${
          isGlowActive ? 'bar-glow-active' : ''
        }`}
      >
        {/* Unmounts after fade-out completes so zero GPU mask/animation layers sit idle */}
        {isGlowMounted && (
          <div
            aria-hidden="true"
            className={`bar-glow-ring pointer-events-none absolute -inset-[1px] rounded-full overflow-hidden transition-opacity duration-300 ease-out ${
              isGlowActive ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div className="bar-glow-beam" />
          </div>
        )}

        {/* Sliding active pill indicator */}
        <span
          ref={pillRef}
          aria-hidden="true"
          style={{ width: 0, transform: 'translate3d(0, 0, 0)', opacity: 0 }}
          className="pointer-events-none absolute top-2 bottom-2 left-0 rounded-full bg-white shadow-md shadow-white/20 transition-[transform,width,opacity] duration-200 ease-out"
        />

        {NAV_ITEMS.map((item) => {
          const isActive = mounted && pathname === item.href;
          return (
            <Link
              key={item.href}
              ref={(el) => {
                itemRefs.current[item.href] = el;
              }}
              href={item.href}
              className={`relative z-10 px-3.5 py-1.5 rounded-full text-xs font-bold active:scale-95 transition-[color,background-color,transform] duration-200 ${
                isActive
                  ? 'text-black'
                  : 'text-neutral-400 hover:text-white hover:bg-[#0529f5]/20'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}