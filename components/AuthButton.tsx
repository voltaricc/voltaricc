'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase/client';

export default function AuthButton() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = getSupabase();

    supabase.auth.getUser().then(({ data }) => {
      if (active) setUser(data.user);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_, session) => {
      if (active) setUser(session?.user ?? null);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    setLoading(true);

    const supabase = getSupabase();

    if (isSignUp) {
      const { error } = await supabase.auth.signUp({
        email,
        password,
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setStatusMsg('Account created! You can now sign in.');
        setIsSignUp(false);
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setIsOpen(false);
        router.refresh();
      }
    }

    setLoading(false);
  };

  const handleSignOut = async () => {
    const supabase = getSupabase();
    await supabase.auth.signOut();
    setUser(null);
    router.refresh();
  };

  if (user) {
    return (
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-[#0529f5] text-white font-bold flex items-center justify-center text-xs shadow-md">
          {user.email?.charAt(0).toUpperCase()}
        </div>
        <button
          onClick={handleSignOut}
          className="text-xs text-neutral-400 hover:text-white bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
        >
          Sign Out
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="bg-[#0529f5] hover:bg-[#1e3fff] text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors cursor-pointer shadow-md"
      >
        Sign In / Register
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-[100] bg-black/85 flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 p-6 rounded-2xl w-full max-w-sm shadow-2xl relative text-white my-auto animate-fade-in">
            <button
              onClick={() => setIsOpen(false)}
              className="absolute top-4 right-4 text-neutral-400 hover:text-white text-sm cursor-pointer"
            >
              ✕
            </button>

            <h2 className="text-xl font-bold mb-1">
              {isSignUp ? 'Create an Account' : 'Welcome Back'}
            </h2>
            <p className="text-xs text-neutral-400 mb-6">
              {isSignUp ? 'Sign up to sync your watchlist' : 'Sign in to access your saved library'}
            </p>

            {errorMsg && (
              <div className="bg-red-500/10 border border-red-500/40 text-red-300 text-xs p-3 rounded-lg mb-4">
                {errorMsg}
              </div>
            )}

            {statusMsg && (
              <div className="bg-[#0529f5]/15 border border-[#0529f5] text-white text-xs p-3 rounded-lg mb-4">
                {statusMsg}
              </div>
            )}

            <form onSubmit={handleAuth} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full bg-neutral-950 border border-neutral-800 text-white text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-[#0529f5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-neutral-950 border border-neutral-800 text-white text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-[#0529f5]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[#0529f5] hover:bg-[#1e3fff] text-white font-bold text-sm py-2.5 rounded-lg transition-colors cursor-pointer"
              >
                {loading ? 'Processing...' : isSignUp ? 'Sign Up' : 'Sign In'}
              </button>
            </form>

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(!isSignUp);
                  setErrorMsg('');
                }}
                className="text-xs text-neutral-400 hover:text-[#6e85ff] underline cursor-pointer"
              >
                {isSignUp ? 'Already have an account? Sign In' : "Don't have an account? Sign Up"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}