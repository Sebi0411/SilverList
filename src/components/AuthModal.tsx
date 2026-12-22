import { useEffect, useState } from 'react';
import { m } from 'framer-motion';
import { X, Link2, Sparkles, AlertCircle } from 'lucide-react';
import { getSupabase, isSupabaseConfigured } from '../lib/supabase';
import {
  isAniListOAuthConfigured,
  startAniListOAuth,
  stashOAuthReturnHash,
} from '../lib/anilistAuth';
import { dialogProps } from '../lib/dialogProps';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  linkModeOnly?: boolean;
}

export function AuthModal({ isOpen, onClose, linkModeOnly = false }: AuthModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<'google' | 'anilist' | null>(null);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) setError(null);
  }

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setError(null);
    if (!isSupabaseConfigured) {
      setError('Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable Google login.');
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;

    setLoading('google');
    try {
      stashOAuthReturnHash();
      const redirectTo = `${window.location.origin}${window.location.pathname}`;
      const { error: authErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (authErr) throw authErr;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setLoading(null);
    }
  };

  const handleAniListLogin = () => {
    setError(null);
    if (!isSupabaseConfigured) {
      setError('Configure Supabase env vars and deploy the `anilist-auth` Edge Function first.');
      return;
    }
    if (!isAniListOAuthConfigured) {
      setError('Add VITE_ANILIST_CLIENT_ID to your environment to enable AniList login.');
      return;
    }
    setLoading('anilist');
    try {
      startAniListOAuth(linkModeOnly ? 'link' : 'login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AniList login failed.');
      setLoading(null);
    }
  };

  return (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
        className="manga-panel silver-top-hairline relative w-full max-w-md rounded-xl p-6"
        onClick={(e) => e.stopPropagation()}
        {...dialogProps(linkModeOnly ? 'Link account' : 'Sign in')}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-6">
          <div
            className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
            style={{
              borderColor: 'var(--sl-accent-border)',
              backgroundColor: 'var(--sl-accent-bg)',
              color: 'var(--sl-accent-soft)',
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {linkModeOnly ? 'Link Account' : 'Sync & Collaborate'}
          </div>
          <h2
            style={{ fontFamily: 'var(--font-display)' }}
            className="text-xl font-black uppercase tracking-tight text-white"
          >
            {linkModeOnly ? 'Link your AniList account' : 'Sign in to SilverList'}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {linkModeOnly
              ? 'Connect AniList to one-click import your personal list, including private entries.'
              : 'Save lists in the cloud, sync across devices, and invite friends. Or edit directly with any shareable link.'}
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              Running in <strong>local demo mode</strong>. Connect your free Supabase project (see{' '}
              <code className="rounded bg-amber-500/20 px-1">README.md</code>) to activate cloud login.
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="space-y-3">
          {!linkModeOnly && (
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading !== null}
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-white/20 bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow-lg transition hover:bg-slate-100 disabled:opacity-60"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              {loading === 'google' ? 'Redirecting to Google...' : 'Continue with Google'}
            </button>
          )}

          <button
            type="button"
            onClick={handleAniListLogin}
            disabled={loading !== null}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#02a9ff]/60 bg-[#0b1622] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#152232] disabled:opacity-60"
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#02a9ff] text-[10px] font-black text-white">
              AL
            </span>
            {loading === 'anilist'
              ? 'Redirecting to AniList...'
              : linkModeOnly
                ? 'Connect AniList'
                : 'Continue with AniList'}
          </button>
        </div>

        <div className="mt-5 flex items-start gap-2 rounded-xl border border-white/[0.08] bg-[#060911]/85 p-3 text-xs text-slate-400">
          <Link2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--sl-accent-soft)' }} />
          <p>
            No account required to collaborate on a friend&rsquo;s list—just open the{' '}
            <span className="font-medium text-slate-200">Shareable Edit Link</span> they send you.
          </p>
        </div>
      </m.div>
    </m.div>
  );
}
