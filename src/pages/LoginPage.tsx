import React, { useState } from 'react';
import { Receipt, ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { firebaseConfig } from '../lib/firebase';
import { BAKERY_HERO_IMAGE } from '../utils/productImages';

export function LoginPage() {
  const { login, register, sendReset } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else if (mode === 'register') {
        if (!displayName.trim()) {
          setError('Please enter your full name.');
          setBusy(false);
          return;
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setBusy(false);
          return;
        }
        await register(email, password, displayName, 'admin');
      } else {
        await sendReset(email);
        setMessage('Password reset email sent. Check your inbox.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('auth/configuration-not-found')) {
        setError('AUTH_NOT_INITIALIZED');
      } else if (msg.includes('auth/operation-not-allowed')) {
        setError('EMAIL_PROVIDER_DISABLED');
      } else if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
        setError('Invalid email or password. Please try again.');
      } else if (msg.includes('auth/email-already-in-use')) {
        setError('An account with this email already exists. Switch to Sign In.');
      } else if (msg.includes('auth/user-not-found')) {
        setError('No account found for this email address.');
      } else {
        setError(msg.replace('Firebase: ', ''));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh w-full overflow-x-clip bg-[#F7F8FA] flex flex-col lg:flex-row items-stretch">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[48%] bg-slate-900 text-white p-10 xl:p-12 flex-col justify-between gap-8">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-600 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold tracking-tight">SmartBill GST</span>
          </div>

          <h1 className="text-3xl font-bold tracking-tight mt-10 leading-tight text-balance">
            Fast GST Billing & Inventory Control for Bakeries and Sweet Shops.
          </h1>
          <p className="text-slate-300 mt-3 text-sm leading-relaxed max-w-md">
            Built for artisan bakeries, sweet counters, and retail stores. Handle decimal-weight
            sales, print 58mm/80mm/A4 GST bills, import products from Excel, and track every
            customer payment.
          </p>

          <div className="mt-7 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-800/60">
            <div className="aspect-[16/9] w-full overflow-hidden">
              <img
                src={BAKERY_HERO_IMAGE}
                alt="Fresh bakery cakes, pastries, and traditional sweets counter"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-slate-300">
              <span>Bakery, Cakes, Mithai & Namkeen POS</span>
              <span className="font-mono text-teal-400">58mm · 80mm · A4</span>
            </div>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-5 border-t border-slate-800 pt-6 text-sm">
            <div>
              <div className="font-semibold text-white">Accurate GST Engine</div>
              <p className="text-slate-400 text-xs mt-1 leading-relaxed">
                Inclusive & exclusive pricing with CGST/SGST, IGST, and decimal KG/Litre billing.
              </p>
            </div>
            <div>
              <div className="font-semibold text-white">Excel Bulk Import</div>
              <p className="text-slate-400 text-xs mt-1 leading-relaxed">
                Preview, validate, resolve duplicate SKUs, and add products straight to stock.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
          <span>Role-based Admin & Staff access secured by Firebase Authentication</span>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="lg:hidden mb-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-700 flex items-center justify-center">
                <Receipt className="w-4 h-4 text-white" />
              </div>
              <span className="text-lg font-bold text-slate-900">SmartBill GST</span>
            </div>
            <div className="aspect-[16/9] w-full overflow-hidden rounded-lg border border-slate-200">
              <img
                src={BAKERY_HERO_IMAGE}
                alt="Fresh bakery cakes, pastries, and sweets"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">
              {mode === 'login'
                ? 'Sign in to dashboard'
                : mode === 'register'
                  ? 'Create admin account'
                  : 'Reset password'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {mode === 'login'
                ? 'Enter your credentials to access billing and inventory.'
                : mode === 'register'
                  ? 'Set up your first Firebase admin account to begin.'
                  : 'We will email you a password recovery link.'}
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); setMessage(null); }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); setMessage(null); }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => { setMode('forgot'); setError(null); setMessage(null); }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'forgot' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Forgot Password
            </button>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              {error === 'AUTH_NOT_INITIALIZED' || error === 'EMAIL_PROVIDER_DISABLED' ? (
                <div className="space-y-1.5 leading-relaxed">
                  <div className="font-semibold">
                    {error === 'AUTH_NOT_INITIALIZED'
                      ? 'Firebase Authentication is not turned on yet'
                      : 'Email/Password sign-in is disabled'}
                  </div>
                  <p>
                    Open your Firebase Console for <span className="font-mono">{firebaseConfig.projectId}</span>,
                    click <strong>Get started</strong> under <strong>Authentication</strong>, then
                    enable <strong>Email/Password</strong> under <strong>Sign-in method</strong> and save.
                  </p>
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block font-semibold text-red-800 underline hover:text-red-950"
                  >
                    Open Firebase Authentication Settings
                  </a>
                </div>
              ) : (
                <span>{error}</span>
              )}
            </div>
          )}

          {message && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{message}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Rajesh Jain"
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@yourshop.in"
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {busy
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Admin Account'
                    : 'Send Reset Link'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
