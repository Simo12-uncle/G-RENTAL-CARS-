import React, { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { AdminProfile, CustomerProfile } from '../types.ts';

interface CustomerAuthProps {
  initialMode?: 'login' | 'register' | 'reset';
  onSuccess: (token: string, customer: CustomerProfile, verificationCode?: string) => void;
  onBack: () => void;
  pendingVehicleName?: string | null;
}

export function CustomerAuthView({
  initialMode = 'login',
  onSuccess,
  onBack,
  pendingVehicleName,
}: CustomerAuthProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phone, setPhone] = useState('+254');
  const [nationality, setNationality] = useState('Kenyan');
  const [idNumber, setIdNumber] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Password reset fields
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [resetStage, setResetStage] = useState<'request' | 'confirm'>('request');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string;
        customer: CustomerProfile;
        verificationCode?: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: { email: loginEmail, password: loginPassword },
      });
      onSuccess(res.token, res.customer, res.verificationCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (regPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string;
        customer: CustomerProfile;
        verificationCode?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: {
          fullName,
          email: regEmail,
          phone,
          nationality,
          idNumber,
          password: regPassword,
          confirmPassword,
        },
      });
      onSuccess(res.token, res.customer, res.verificationCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; previewResetToken?: string }>(
        '/api/auth/request-reset',
        {
          method: 'POST',
          body: { email: resetEmail, accountType: 'CUSTOMER' },
        }
      );
      setNotice(
        res.previewResetToken
          ? `${res.message} Preview reset token: ${res.previewResetToken}`
          : res.message
      );
      if (res.previewResetToken) {
        setResetToken(res.previewResetToken);
      }
      setResetStage('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request password reset.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/confirm-reset', {
        method: 'POST',
        body: {
          token: resetToken,
          newPassword: newResetPassword,
          confirmPassword: confirmResetPassword,
        },
      });
      setNotice(res.message);
      setMode('login');
      setResetStage('request');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col">
      <div className="max-w-6xl w-full mx-auto px-6 py-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Fleet
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center px-6 pb-16">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8">
          <div className="mb-6">
            <p className="text-xs font-medium text-emerald-700 mb-1">G Rental Cars Limited</p>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {mode === 'login' && 'Customer Sign In'}
              {mode === 'register' && 'Create Customer Account'}
              {mode === 'reset' && 'Reset Password'}
            </h1>
            <p className="text-sm text-slate-600 mt-1.5">
              {pendingVehicleName
                ? `Sign in or register to continue reserving the ${pendingVehicleName}.`
                : 'Customer registration is required before submitting vehicle reservations.'}
            </p>
          </div>

          {mode !== 'reset' && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Register Account
              </button>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-5 p-3.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg break-all">
              {notice}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className="text-xs font-medium text-slate-700">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError('');
                      setNotice('');
                    }}
                    className="text-xs text-emerald-700 hover:text-emerald-800 font-medium"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Grace Wanjiku Mwangi"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Telephone Number
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+254712345678"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-nat" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nationality
                  </label>
                  <input
                    id="reg-nat"
                    type="text"
                    required
                    value={nationality}
                    onChange={(e) => setNationality(e.target.value)}
                    placeholder="Kenyan"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="reg-id" className="block text-xs font-medium text-slate-700 mb-1.5">
                    National ID / Passport (Optional)
                  </label>
                  <input
                    id="reg-id"
                    type="text"
                    value={idNumber}
                    onChange={(e) => setIdNumber(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-pass" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Password
                  </label>
                  <input
                    id="reg-pass"
                    type="password"
                    required
                    minLength={8}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Min. 8 characters"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="reg-cpass" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    id="reg-cpass"
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loading ? 'Creating account...' : 'Create Account'}
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <div className="space-y-4">
              {resetStage === 'request' ? (
                <form onSubmit={handleRequestReset} className="space-y-4">
                  <div>
                    <label htmlFor="rst-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Registered Email Address
                    </label>
                    <input
                      id="rst-email"
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {loading ? 'Sending...' : 'Request Password Reset'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-4">
                  <div>
                    <label htmlFor="rst-token" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Reset Token
                    </label>
                    <input
                      id="rst-token"
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="rst-new" className="block text-xs font-medium text-slate-700 mb-1.5">
                      New Password
                    </label>
                    <input
                      id="rst-new"
                      type="password"
                      required
                      minLength={8}
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="rst-cnew" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      id="rst-cnew"
                      type="password"
                      required
                      minLength={8}
                      value={confirmResetPassword}
                      onChange={(e) => setConfirmResetPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {loading ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setResetStage('request');
                }}
                className="w-full text-xs text-slate-600 hover:text-slate-900 font-medium pt-1"
              >
                Return to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface AdminAuthProps {
  onSuccess: (token: string, admin: AdminProfile) => void;
  onBack: () => void;
}

export function AdminAuthView({ onSuccess, onBack }: AdminAuthProps) {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetStage, setResetStage] = useState<'request' | 'confirm'>('request');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    apiRequest<{ needsSetup: boolean }>('/api/admin/bootstrap-status')
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false));
  }, []);

  async function handleBootstrap(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; admin: AdminProfile }>('/api/admin/bootstrap', {
        method: 'POST',
        body: { email, password, confirmPassword },
      });
      onSuccess(res.token, res.admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; admin: AdminProfile }>('/api/admin/login', {
        method: 'POST',
        body: { email, password },
      });
      onSuccess(res.token, res.admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetRequest(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; previewResetToken?: string }>(
        '/api/auth/request-reset',
        {
          method: 'POST',
          body: { email, accountType: 'ADMIN' },
        }
      );
      setNotice(
        res.previewResetToken
          ? `${res.message} Preview reset token: ${res.previewResetToken}`
          : res.message
      );
      if (res.previewResetToken) setResetToken(res.previewResetToken);
      setResetStage('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/confirm-reset', {
        method: 'POST',
        body: { token: resetToken, newPassword: password, confirmPassword },
      });
      setNotice(res.message);
      setMode('login');
      setResetStage('request');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <div className="max-w-6xl w-full mx-auto px-6 py-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to Public Website
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center px-6 pb-16">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-emerald-900/50 border border-emerald-700/50 flex items-center justify-center text-emerald-400">
              {needsSetup ? <KeyRound className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                {needsSetup
                  ? 'Initial Administrator Setup'
                  : mode === 'reset'
                  ? 'Administrator Password Reset'
                  : 'Administrator Portal'}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">Authorized personnel only</p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 text-sm text-red-200 bg-red-950/60 border border-red-800 rounded-lg">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-4 p-3 text-xs text-emerald-200 bg-emerald-950/60 border border-emerald-800 rounded-lg break-all">
              {notice}
            </div>
          )}

          {needsSetup === null ? (
            <div className="py-10 text-center text-sm text-slate-400">Checking portal status...</div>
          ) : needsSetup ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                No initial administrator password has been configured in the environment yet. Enter
                the authorized Super Administrator email and choose a strong password (minimum 10
                characters) to claim and lock setup.
              </p>
              <div>
                <label htmlFor="adm-setup-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Authorized Super Administrator Email
                </label>
                <input
                  id="adm-setup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white rounded-lg focus:border-emerald-500 outline-none"
                />
              </div>
              <div>
                <label htmlFor="adm-setup-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Choose Initial Password
                </label>
                <input
                  id="adm-setup-pass"
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white rounded-lg focus:border-emerald-500 outline-none"
                />
              </div>
              <div>
                <label htmlFor="adm-setup-cpass" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Confirm Password
                </label>
                <input
                  id="adm-setup-cpass"
                  type="password"
                  required
                  minLength={10}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white rounded-lg focus:border-emerald-500 outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loading ? 'Securing account...' : 'Set Password & Sign In'}
              </button>
            </form>
          ) : mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="adm-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Administrator Email
                </label>
                <input
                  id="adm-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white rounded-lg focus:border-emerald-500 outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="adm-pass" className="text-xs font-medium text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError('');
                      setNotice('');
                    }}
                    className="text-xs text-emerald-400 hover:text-emerald-300"
                  >
                    Reset password
                  </button>
                </div>
                <input
                  id="adm-pass"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white rounded-lg focus:border-emerald-500 outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 rounded-lg transition-colors"
              >
                <Lock className="w-4 h-4" />
                {loading ? 'Verifying...' : 'Sign In to Dashboard'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              {resetStage === 'request' ? (
                <form onSubmit={handleResetRequest} className="space-y-4">
                  <div>
                    <label htmlFor="adm-rst-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Administrator Email
                    </label>
                    <input
                      id="adm-rst-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white rounded-lg focus:border-emerald-500 outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors"
                  >
                    {loading ? 'Processing...' : 'Request Reset Token'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetConfirm} className="space-y-4">
                  <div>
                    <label htmlFor="adm-rst-tok" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Reset Token
                    </label>
                    <input
                      id="adm-rst-tok"
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-950 border border-slate-700 text-white rounded-lg outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="adm-rst-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                      New Password
                    </label>
                    <input
                      id="adm-rst-pass"
                      type="password"
                      required
                      minLength={10}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white rounded-lg outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="adm-rst-cpass" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      id="adm-rst-cpass"
                      type="password"
                      required
                      minLength={10}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 text-white rounded-lg outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors"
                  >
                    Save New Password
                  </button>
                </form>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setResetStage('request');
                }}
                className="w-full text-xs text-slate-400 hover:text-white pt-1"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
