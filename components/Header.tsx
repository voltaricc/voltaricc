'use client';

import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase/client';
import { startRouteLoading, useRouteLoading } from '@/lib/routeLoading';
import type { User } from '@supabase/supabase-js';

export default function Header() {
  const [searchQuery, setSearchQuery] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const menuWrapperRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();
  const { active: isGlowActive, mounted: isGlowMounted } = useRouteLoading();

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    try {
      const supabase = getSupabase();
      supabase.auth
        .getSession()
        .then(({ data: { session } }) => {
          if (active) setUser(session?.user ?? null);
        })
        .catch((e) => {
          console.error('Failed to load auth session:', e);
        });

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_, session) => {
        if (active) setUser(session?.user ?? null);
      });
      unsubscribe = () => subscription.unsubscribe();
    } catch (e) {
      console.error('Failed to initialize auth client:', e);
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!dropdownOpen) return;

    const handleOutside = (event: MouseEvent) => {
      if (
        menuWrapperRef.current &&
        event.target instanceof Node &&
        !menuWrapperRef.current.contains(event.target)
      ) {
        setDropdownOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDropdownOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [dropdownOpen]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      const targetUrl = `/search?q=${encodeURIComponent(trimmed)}`;
      if (
        typeof window !== 'undefined' &&
        `${window.location.pathname}${window.location.search}` !== targetUrl
      ) {
        startRouteLoading();
      }
      router.push(targetUrl);
    }
  };

  const handleSignOut = async () => {
    try {
      const supabase = getSupabase();
      await supabase.auth.signOut();
      setUser(null);
      setDropdownOpen(false);
      router.refresh();
    } catch (e) {
      console.error('Error signing out:', e);
    }
  };

  return (
    <div className="fixed top-3 md:top-4 inset-x-0 z-50 px-4 md:px-12 pointer-events-none flex justify-center">
      <header
        className={`relative w-full max-w-7xl bg-neutral-950/40 backdrop-blur-md border border-white/10 rounded-full px-4 md:px-8 py-2.5 md:py-3 flex items-center justify-between gap-4 shadow-2xl shadow-black/80 pointer-events-auto transition-shadow duration-300 ${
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
        {/* Logo */}
        <Link
          href="/"
          className="text-lg md:text-2xl font-normal tracking-wide text-white hover:text-[#0529f5] transition-colors shrink-0"
          style={{ fontFamily: "'Tilt Warp', cursive" }}
        >
          VOLTARIX
        </Link>

        {/* Search Bar */}
        <form onSubmit={handleSearch} className="flex-1 max-w-sm md:max-w-md mx-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            className="w-full bg-neutral-900/90 border border-neutral-800 text-white text-xs md:text-sm rounded-full px-4 py-1.5 focus:outline-none focus:border-[#0529f5] focus:ring-2 focus:ring-[#0529f5]/25 transition-colors"
          />
        </form>

        {/* Auth / Profile Section */}
        <div className="flex items-center gap-3 shrink-0 relative">
          {user ? (
            <div ref={menuWrapperRef} className="relative">
              <button
                onClick={() => setDropdownOpen((prev) => !prev)}
                aria-expanded={dropdownOpen}
                aria-haspopup="menu"
                className="w-8 h-8 md:w-9 md:h-9 rounded-full bg-[#F5EFE6] border border-white/20 hover:border-[#0529f5] flex items-center justify-center overflow-hidden shadow-md active:scale-95 transition-[border-color,transform] duration-200 cursor-pointer"
                aria-label="User profile menu"
              >
                <svg viewBox="0 0 100 100" className="w-full h-full" aria-label="Voltarix Profile">
                  <rect width="100" height="100" fill="#F5EFE6" />
                  <path
                    d="M 27 56 C 14 63, 9 72, 16 76"
                    fill="none"
                    stroke="#0B1320"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  <polygon points="23,28 41,28 50,55 59,28 77,28 50,86" fill="#0B1320" />
                  <path
                    d="M 16 76 C 32 84, 78 65, 90 46 C 95 38, 86 35, 70 39"
                    fill="none"
                    stroke="#0B1320"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 86 14 Q 86 22 94 22 Q 86 22 86 30 Q 86 22 78 22 Q 86 22 86 14 Z"
                    fill="#0B1320"
                  />
                </svg>
              </button>

              {/* Animated Dropdown Menu */}
              <div
                role="menu"
                aria-hidden={!dropdownOpen}
                className={`absolute right-0 mt-3 w-48 bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl py-2 z-50 text-xs origin-top-right transition-[opacity,transform] duration-150 ease-out ${
                  dropdownOpen
                    ? 'opacity-100 scale-100 pointer-events-auto'
                    : 'opacity-0 scale-95 pointer-events-none'
                }`}
              >
                <div className="px-4 py-2 border-b border-neutral-800 text-neutral-400 truncate">
                  {user.email}
                </div>
                <Link
                  href="/library"
                  role="menuitem"
                  tabIndex={dropdownOpen ? 0 : -1}
                  onClick={() => setDropdownOpen(false)}
                  className="block px-4 py-2 text-neutral-200 hover:bg-neutral-800 hover:text-white transition-colors"
                >
                  My Library
                </Link>
                <button
                  role="menuitem"
                  tabIndex={dropdownOpen ? 0 : -1}
                  onClick={handleSignOut}
                  className="w-full text-left px-4 py-2 text-red-400 hover:bg-neutral-800 hover:text-red-300 transition-colors cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <Link
              href="/login"
              className="bg-[#0529f5] hover:bg-[#1e3fff] text-white font-bold px-4 py-2 rounded-full text-xs transition-colors shadow-md"
            >
              Sign In
            </Link>
          )}
        </div>
      </header>
    </div>
  );
}