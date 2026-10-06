import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Smartphone,
  KeyRound,
  X,
  Copy,
  Check,
  Download,
  AlertTriangle,
  Lock,
  Loader2,
  RefreshCw,
  Eye,
  EyeOff
} from 'lucide-react';

export default function TwoFactorModal({ isOpen, onClose, showNotification }) {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState({ enabled: false, enabledAt: null });
  const [setupData, setSetupData] = useState(null); // { secret, qrCode, otpauthUrl }
  const [verifyCode, setVerifyCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState('view'); // 'view' | 'setup' | 'recovery' | 'disable'
  const [disablePassword, setDisablePassword] = useState('');

  const fetchStatus = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/2fa/status');
      if (!res.ok) throw new Error('Failed to load 2FA status');
      const data = await res.json();
      setStatus(data);
      if (data.enabled) {
        setStep('view');
      }
    } catch (err) {
      console.error(err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchStatus();
      setSetupData(null);
      setVerifyCode('');
      setRecoveryCodes([]);
      setDisablePassword('');
      setError('');
    }
  }, [isOpen]);

  const handleStartSetup = async () => {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/2fa/setup', { method: 'POST' });
      if (!res.ok) throw new Error('Failed to generate 2FA setup secret');
      const data = await res.json();
      setSetupData(data);
      setStep('setup');
      setVerifyCode('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSetup = async (e) => {
    e.preventDefault();
    if (!verifyCode.trim() || !setupData) return;

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/2fa/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: verifyCode.trim(),
          secret: setupData.secret
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Invalid 6-digit code. Check your phone time and retry.');
      }

      setRecoveryCodes(data.recoveryCodes || []);
      setStep('recovery');
      setStatus({ enabled: true, enabledAt: new Date().toISOString() });
      if (showNotification) showNotification('Two-Factor Authentication activated successfully!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    if (!disablePassword) return;

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/2fa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: disablePassword })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to disable 2FA. Incorrect master password.');
      }

      setStatus({ enabled: false, enabledAt: null });
      setStep('view');
      setDisablePassword('');
      if (showNotification) showNotification('Two-Factor Authentication disabled.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const copySecret = () => {
    if (!setupData?.secret) return;
    navigator.clipboard.writeText(setupData.secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const copyAllRecoveryCodes = () => {
    if (!recoveryCodes.length) return;
    navigator.clipboard.writeText(recoveryCodes.join('\n'));
    setCopiedCodes(true);
    setTimeout(() => setCopiedCodes(false), 2000);
  };

  const downloadRecoveryCodes = () => {
    if (!recoveryCodes.length) return;
    const blob = new Blob(
      [
        `UPTRIX CONTROL PLANE - 2FA BACKUP RECOVERY CODES\n` +
        `Generated: ${new Date().toLocaleString()}\n\n` +
        `Keep these single-use recovery codes in a safe place. If you ever lose access to your Authenticator app, you can use any of these codes to sign in:\n\n` +
        recoveryCodes.map((c, i) => `${i + 1}. ${c}`).join('\n') +
        `\n\nEach code can only be used once.`
      ],
      { type: 'text/plain' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uptrix-recovery-codes-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
              status.enabled
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800'
            }`}>
              <ShieldCheck size={22} />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Two-Factor Authentication (2FA)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Google Authenticator, Microsoft Authenticator, Authy
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
              <Loader2 size={28} className="animate-spin text-indigo-600" />
              <span className="text-xs font-semibold">Checking 2FA configuration...</span>
            </div>
          ) : (
            <>
              {error && (
                <div className="mb-4 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl px-3.5 py-2.5">
                  {error}
                </div>
              )}

              {/* VIEW 1: STATUS OVERVIEW */}
              {step === 'view' && (
                <div className="space-y-5">
                  <div className={`p-4 rounded-2xl border ${
                    status.enabled
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60'
                      : 'bg-slate-50 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800'
                  }`}>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Protection Status
                      </span>
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                        status.enabled
                          ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                      }`}>
                        {status.enabled ? 'ACTIVE & ENFORCED' : 'NOT ENABLED'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      {status.enabled
                        ? `Your account requires a 6-digit rolling code from your Authenticator app on every sign-in. Enabled on ${new Date(status.enabledAt || Date.now()).toLocaleDateString()}.`
                        : 'Two-factor authentication adds an extra layer of security. In addition to your password, you will be required to enter an OTP from your phone.'}
                    </p>
                  </div>

                  {status.enabled ? (
                    <div className="pt-2 flex flex-col gap-2.5">
                      <button
                        onClick={() => setStep('disable')}
                        className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                      >
                        Disable Two-Factor Authentication
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-start gap-3 p-3.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 text-xs text-indigo-900 dark:text-indigo-200">
                        <Smartphone size={18} className="text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
                        <div>
                          <strong className="block font-bold mb-0.5">Compatible with standard apps:</strong>
                          Google Authenticator, Microsoft Authenticator, Authy, Apple Passwords, 1Password, or Bitwarden.
                        </div>
                      </div>

                      <button
                        onClick={handleStartSetup}
                        disabled={submitting}
                        className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 transition shadow-md shadow-indigo-600/20"
                      >
                        {submitting ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                        <span>Setup Authenticator App</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* VIEW 2: SETUP QR CODE & CONFIRMATION */}
              {step === 'setup' && setupData && (
                <form onSubmit={handleConfirmSetup} className="space-y-5 animate-fadeIn">
                  <div className="text-center">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Scan this QR code with <strong>Google Authenticator</strong> or your preferred 2FA app:
                    </p>
                  </div>

                  {/* QR Code Container */}
                  <div className="flex flex-col items-center justify-center p-4 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <img
                      src={setupData.qrCode}
                      alt="Authenticator QR Code"
                      className="w-44 h-44 rounded-xl shadow-xs"
                    />

                    {/* Manual Secret Key */}
                    <div className="mt-3 w-full text-center">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Can't scan? Enter key manually:
                      </span>
                      <div className="flex items-center justify-center gap-2 mt-1">
                        <code className="text-xs font-mono font-bold px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-indigo-600 dark:text-indigo-400 select-all">
                          {setupData.secret}
                        </code>
                        <button
                          type="button"
                          onClick={copySecret}
                          title="Copy setup key"
                          className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors"
                        >
                          {copiedSecret ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 6-Digit Verification Code Input */}
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Enter the 6-Digit Code from the App to Verify:
                    </label>
                    <input
                      type="text"
                      autoFocus
                      maxLength={6}
                      placeholder="000000"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
                      className="w-full text-center text-xl font-mono font-extrabold tracking-widest py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
                      required
                    />
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setStep('view')}
                      className="flex-1 py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || verifyCode.length !== 6}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-50 transition shadow-sm"
                    >
                      {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                      <span>Confirm & Activate</span>
                    </button>
                  </div>
                </form>
              )}

              {/* VIEW 3: RECOVERY CODES SUCCESS SCREEN */}
              {step === 'recovery' && (
                <div className="space-y-5 animate-fadeIn">
                  <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5">
                    <Check size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block font-bold">Two-Factor Authentication is now Active!</strong>
                      Save these emergency backup recovery codes. If you ever lose your phone, each code can be used once to sign in.
                    </div>
                  </div>

                  {/* Grid of Recovery Codes */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2.5">
                    {recoveryCodes.map((code, i) => (
                      <div
                        key={i}
                        className="py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800/80 rounded-lg text-center font-mono font-bold text-xs text-slate-800 dark:text-slate-200 select-all"
                      >
                        {code}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={copyAllRecoveryCodes}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-colors"
                    >
                      {copiedCodes ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                      <span>{copiedCodes ? 'Copied All!' : 'Copy All'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={downloadRecoveryCodes}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-colors"
                    >
                      <Download size={14} />
                      <span>Download .txt</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition shadow-sm"
                  >
                    Done & Return to Dashboard
                  </button>
                </div>
              )}

              {/* VIEW 4: DISABLE 2FA CONFIRMATION */}
              {step === 'disable' && (
                <form onSubmit={handleDisable2FA} className="space-y-4 animate-fadeIn">
                  <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
                    <AlertTriangle size={18} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block font-bold">Disable Two-Factor Authentication?</strong>
                      Your account will revert to password-only login. Please enter your master password to confirm.
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Confirm Master Password
                    </label>
                    <input
                      type="password"
                      autoFocus
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      placeholder="Enter master password"
                      className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500 transition shadow-xs"
                      required
                    />
                  </div>

                  <div className="flex items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep('view')}
                      className="flex-1 py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || !disablePassword}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 disabled:opacity-50 transition shadow-sm"
                    >
                      {submitting ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />}
                      <span>Confirm Disable</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
