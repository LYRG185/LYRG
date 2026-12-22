import React, { useEffect, useState } from 'react';
import { Building2, KeyRound, LogOut, ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react';
import { LOBBY_HERO_IMAGE } from '../lib/format';
import {
  claimHeadAdminCredentials,
  CustomSessionUser,
  fetchHeadAdminSetupStatus,
  HeadAdminSetupStatus,
  loginWithCredentials,
} from '../lib/staffAuthApi';

interface SignInScreenProps {
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCustomLoginSuccess: (token: string, user: CustomSessionUser) => void;
  unauthorizedEmail?: string | null;
  authError?: string | null;
}

type LoginTab = 'admin' | 'staff';

export function SignInScreen({
  onSignIn,
  onSignOut,
  onCustomLoginSuccess,
  unauthorizedEmail,
  authError,
}: SignInScreenProps) {
  const [tab, setTab] = useState<LoginTab>('admin');
  const [submitting, setSubmitting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const [setupStatus, setSetupStatus] = useState<HeadAdminSetupStatus | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    void fetchHeadAdminSetupStatus()
      .then(setSetupStatus)
      .catch(() => setSetupStatus(null));
  }, []);

  async function handleGoogleLogin() {
    setLocalError(null);
    setSubmitting(true);
    try {
      await onSignIn();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCredentialSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);

    const isClaimMode = tab === 'admin' && Boolean(setupStatus?.needsClaim);
    if (isClaimMode) {
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = isClaimMode
        ? await claimHeadAdminCredentials(username.trim(), password)
        : await loginWithCredentials(tab === 'admin' ? 'head_admin' : 'staff', username.trim(), password);
      onCustomLoginSuccess(result.token, result.user);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  const isClaimMode = tab === 'admin' && Boolean(setupStatus?.needsClaim);

  return (
    <div className="ambient-canvas grid min-h-screen grid-cols-1 lg:grid-cols-12">
      {/* Left visual architectural column */}
      <div className="relative hidden overflow-hidden lg:col-span-7 lg:block">
        {!imgFailed ? (
          <img
            src={LOBBY_HERO_IMAGE}
            alt="Reception lobby view"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover opacity-80"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-violet-950 via-slate-900 to-cyan-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#060913] via-[#060913]/45 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-10 text-white">
          <p className="text-sm font-medium text-violet-300">Bookify Admin &amp; Staff Portal</p>
          <h2 className="mt-2 max-w-xl text-3xl font-semibold tracking-tight text-balance">
            Booking handling, room status, snacks &amp; drinks, and verified shift attendance in one dashboard.
          </h2>
        </div>
      </div>

      {/* Right glass sign-in panel */}
      <div className="flex flex-col justify-between px-6 py-10 sm:px-12 lg:col-span-5 lg:px-14">
        <div className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-white whitespace-nowrap">
          <span className="keep-white flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white">
            <Building2 className="h-4 w-4" />
          </span>
          Bookify Admin
        </div>

        <div className="glass-panel mx-auto my-8 w-full max-w-sm rounded-3xl p-7">
          {unauthorizedEmail ? (
            <>
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-orange-400/30 bg-orange-500/15 text-orange-300">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-white">
                Access not authorized
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Signed in as <span className="font-medium text-white">{unauthorizedEmail}</span>,
                which is not authorized for the Head Admin console. Staff can sign in using a
                username and password instead.
              </p>
              <button
                type="button"
                onClick={onSignOut}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" />
                Sign out and switch account
              </button>
            </>
          ) : (
            <>
              {/* Role switcher: Head Admin vs Staff */}
              <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab('admin');
                    setLocalError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                    tab === 'admin'
                      ? 'border border-violet-400/40 bg-violet-500/30 text-white'
                      : 'border border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Head Admin
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('staff');
                    setLocalError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                    tab === 'staff'
                      ? 'border border-emerald-400/40 bg-emerald-500/25 text-white'
                      : 'border border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Staff Duty
                </button>
              </div>

              {tab === 'admin' ? (
                <>
                  <h1 className="text-xl font-semibold tracking-tight text-white">
                    Head Admin Sign In
                  </h1>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Use Google for full live CRM &amp; Sheets access, or sign in with your Head Admin
                    username &amp; password.
                  </p>

                  {(localError || authError) ? (
                    <div className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
                      {localError || authError}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={submitting}
                    className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-950/60 transition-opacity hover:opacity-95 disabled:opacity-60"
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.28-.96 2.36-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5 0-.62-.06-1.22-.16-1.8z"
                      />
                      <path
                        fill="currentColor"
                        opacity="0.82"
                        d="M12.17 22c2.76 0 5.08-.91 6.77-2.47l-3.3-2.56c-.91.61-2.08.97-3.47.97-2.67 0-4.93-1.8-5.74-4.22H3.03v2.65C4.71 19.72 8.17 22 12.17 22z"
                      />
                      <path
                        fill="currentColor"
                        opacity="0.65"
                        d="M6.43 13.72a5.88 5.88 0 0 1 0-3.77V7.3H3.03a9.99 9.99 0 0 0 0 9.07l3.4-2.65z"
                      />
                      <path
                        fill="currentColor"
                        opacity="0.9"
                        d="M12.17 6.06c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.24 3 14.93 2 12.17 2c-4 0-7.46 2.28-9.14 5.63l3.4 2.65c.81-2.42 3.07-4.22 5.74-4.22z"
                      />
                    </svg>
                    {submitting ? 'Opening Google…' : 'Continue with Google'}
                  </button>

                  <div className="my-4 flex items-center gap-3 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                    <span className="h-px flex-1 bg-white/10" />
                    <span>or username &amp; password</span>
                    <span className="h-px flex-1 bg-white/10" />
                  </div>
                </>
              ) : (
                <>
                  <h1 className="text-xl font-semibold tracking-tight text-white">
                    Staff Duty Portal
                  </h1>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    No Google account needed. Sign in with your staff username &amp; password to
                    select your name and mark attendance as Present.
                  </p>

                  {localError ? (
                    <div className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
                      {localError}
                    </div>
                  ) : null}
                </>
              )}

              <form onSubmit={(e) => void handleCredentialSubmit(e)} className="mt-4 space-y-3">
                {isClaimMode ? (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                    First-time setup: create your Head Admin username &amp; password login. This
                    locks automatically once saved.
                  </div>
                ) : null}

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={tab === 'admin' ? 'admin' : 'staff.username'}
                    className="glass-input w-full rounded-xl px-3.5 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={isClaimMode ? 6 : 1}
                    autoComplete={isClaimMode ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="glass-input w-full rounded-xl px-3.5 py-2 text-xs"
                  />
                </div>

                {isClaimMode ? (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-300">
                      Confirm password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="glass-input w-full rounded-xl px-3.5 py-2 text-xs"
                    />
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60 ${
                    tab === 'staff'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 shadow-lg shadow-emerald-950/40'
                      : 'border border-white/15 bg-white/[0.08] hover:bg-white/[0.14]'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {submitting
                    ? 'Signing in…'
                    : isClaimMode
                    ? 'Create Head Admin Login'
                    : tab === 'staff'
                    ? 'Sign in to Staff Portal'
                    : 'Sign in with Password'}
                </button>
              </form>
            </>
          )}
        </div>

        <p className="text-xs text-slate-500">Veranda Desk · Bookify Admin Console</p>
      </div>
    </div>
  );
}
