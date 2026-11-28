import React, { useState } from 'react';
import { ShieldCheck, LogIn, Loader2, KeyRound, ArrowLeft, Smartphone, ShieldAlert } from 'lucide-react';
import { setToken } from '../auth';

export default function LoginPage({ onLogin }) {
  const [step, setStep] = useState('credentials'); // 'credentials' | '2fa'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [tempToken, setTempToken] = useState(null);
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleCredentialsSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.message || `Login failed (HTTP ${res.status})`);
      }

      // If 2FA is required, transition to the OTP step
      if (data.require2fa && data.tempToken) {
        setTempToken(data.tempToken);
        setStep('2fa');
        setOtpCode('');
        setLoading(false);
        return;
      }

      if (!data.token) {
        throw new Error('Authentication token missing from response');
      }

      setToken(data.token);
      sessionStorage.setItem('uptrix_user', username.trim() || 'root');
      onLogin();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handle2faSubmit = async (e) => {
    e.preventDefault();
    if (!otpCode.trim()) return;

    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tempToken,
          code: otpCode.trim()
        })
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.token) {
        throw new Error(data.message || 'Verification failed. Please check the code and try again.');
      }

      setToken(data.token);
      sessionStorage.setItem('uptrix_user', username.trim() || 'root');
      onLogin();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const inputClass = 'w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition shadow-xs';

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100 dark:bg-slate-950">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-8 space-y-6">

        {/* STEP 1: USERNAME & PASSWORD */}
        {step === 'credentials' ? (
          <form onSubmit={handleCredentialsSubmit} className="space-y-5">
            <div className="flex flex-col items-center gap-2 text-center">
              <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-sm p-2.5">
                <img src="/new brand.png" alt="NovaClouds Logo" className="w-full h-full object-contain drop-shadow-[0_2px_8px_rgba(6,182,212,0.35)]" />
              </div>
              <h1 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
                Nova<span className="bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400 dark:from-sky-400 dark:via-cyan-300 dark:to-cyan-200 bg-clip-text text-transparent">Clouds</span> 
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">Sign in to manage your servers and deployments</p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Username</label>
              <input
                className={inputClass}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Password</label>
              <input
                className={inputClass}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoFocus
                required
              />
            </div>

            {error && (
              <div role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !password}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-60 disabled:cursor-not-allowed transition shadow-md shadow-indigo-600/20"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
              {loading ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>
        ) : (
          /* STEP 2: TWO-FACTOR AUTHENTICATOR CODE */
          <form onSubmit={handle2faSubmit} className="space-y-5 animate-fadeIn">
            <div className="flex flex-col items-center gap-2 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-xs">
                {useRecovery ? <ShieldAlert size={26} /> : <Smartphone size={26} />}
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">Two-Factor Authentication</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {useRecovery
                  ? 'Enter an emergency 8-character backup recovery code'
                  : 'Enter the 6-digit rolling code from your Authenticator app'}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {useRecovery ? 'Recovery Code' : '6-Digit OTP Code'}
                </label>
                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  {useRecovery ? 'Backup' : 'Rolling (30s)'}
                </span>
              </div>
              <input
                type="text"
                autoFocus
                placeholder={useRecovery ? "e.g. A1B2-C3D4" : "000000"}
                maxLength={useRecovery ? 12 : 6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(useRecovery ? /[^a-zA-Z0-9-]/g : /\D/g, ''))}
                className={`w-full text-center text-2xl font-mono font-extrabold tracking-widest py-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition shadow-xs`}
                required
              />
            </div>

            {error && (
              <div role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !otpCode.trim()}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 disabled:cursor-not-allowed transition shadow-md shadow-emerald-600/20"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
              {loading ? 'Verifying Code...' : 'Verify & Continue'}
            </button>

            <div className="pt-2 flex flex-col gap-2.5 text-center">
              <button
                type="button"
                onClick={() => {
                  setUseRecovery(!useRecovery);
                  setOtpCode('');
                  setError('');
                }}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {useRecovery ? 'Use Authenticator App 6-digit code' : 'Lost phone? Use backup recovery code'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep('credentials');
                  setTempToken(null);
                  setError('');
                }}
                className="inline-flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white transition-colors"
              >
                <ArrowLeft size={13} />
                <span>Back to username & password</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
