import React, { useEffect, useState } from 'react';
import { UserRole, User } from '../types';
import { loginUser, signUpPatient, signUpUser } from '../services/api';
import { Brand } from './Welcome';
import {
  Activity, Shield, User as UserIcon, Key, ArrowRight, Stethoscope,
  Sparkles, X, UserPlus, LogIn, CheckCircle2, HeartPulse,
  Bed, Check
} from 'lucide-react';

interface LoginModalProps {
  onLoginSuccess: (user: User) => void;
  onClose?: () => void;
  onBackToHero?: () => void;
  initialRole?: UserRole;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  onLoginSuccess,
  onClose,
  onBackToHero,
  initialRole = 'doctor'
}) => {
  const [role, setRole] = useState<UserRole>(initialRole);
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
      ? 'reset' : 'signin'
  );
  
  // Sign In / Sign Up Form Fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    setRole(initialRole);
    setError('');
  }, [initialRole]);

  const handleRoleSelect = (newRole: UserRole) => {
    setRole(newRole);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      if (authMode === 'reset') {
        const { supabase } = await import('../services/supabaseClient');
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        await supabase.auth.signOut({ scope: 'local' });
        setPassword('');
        setAuthMode('signin');
        setSuccessMsg('Password updated. Sign in with your new password.');
        return;
      }
      const user = authMode === 'signin'
        ? await loginUser(email, password)
        : role === 'patient'
          ? await signUpPatient(email, password)
          : await signUpUser(email, password, name, role === 'nurse' ? 'nurse' : 'doctor');
      if (user.role !== role && !(role === 'doctor' && user.role === 'admin')) {
        throw new Error('Choose the portal associated with your account.');
      }
      if (!user.token) {
        setAuthMode('signin');
        setPassword('');
        setSuccessMsg(user.approval_required
          ? 'Account created. Confirm your email if requested. An administrator must enable staff access before you sign in.'
          : 'Check your email to confirm your account, then sign in.');
        return;
      }
      onLoginSuccess(user);
    } catch (err: any) {
      setError(err.message || 'Authentication operation failed.');
    } finally {
      setLoading(false);
    }
  };

  const requestPasswordReset = async () => {
    setError('');
    setSuccessMsg('');
    if (!email.trim()) {
      setError('Enter your email address first.');
      return;
    }
    setLoading(true);
    try {
      const { supabase } = await import('../services/supabaseClient');
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
      setSuccessMsg('If you have a Supabase account, check your email for a reset link.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request a reset link.');
    } finally {
      setLoading(false);
    }
  };

  const isDoctor = role === 'doctor';
  const isNurse = role === 'nurse';
  const isPatient = role === 'patient';

  return (
    <div className="auth-page">
      <div className="auth-box">
        <Brand/>
        {/* Close Button */}
        {onClose && (
          <button
            type="button"
            aria-label="Close sign in" onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* ── PORTAL SELECTOR ── */}
        <div className="mb-6 portal-select">
          <label className="block text-[10px] font-mono uppercase tracking-widest text-slate-400 text-center mb-2.5">
            Select Portal
          </label>
          <div className="grid grid-cols-3 gap-2 p-1 bg-black/60 rounded-2xl border border-white/10">
            {/* Doctor Tab */}
            <button
              type="button"
              aria-pressed={role === 'doctor'} onClick={() => handleRoleSelect('doctor')}
              className={`py-3 px-3 rounded-xl transition-all flex flex-col items-center justify-center text-center cursor-pointer ${
                isDoctor
                  ? 'bg-gradient-to-b from-cyan-500/25 to-cyan-500/10 border border-cyan-400/60 shadow-[0_0_15px_rgba(0,229,255,0.2)]'
                  : 'hover:bg-white/5 border border-transparent opacity-60 hover:opacity-100'
              }`}
            >
              <div className="flex items-center space-x-1.5 mb-1">
                <Stethoscope className={`w-4 h-4 ${isDoctor ? 'text-[#00E5FF]' : 'text-slate-400'}`} />
                <span className={`text-xs font-bold ${isDoctor ? 'text-white' : 'text-slate-300'}`}>
                  Doctor Portal
                </span>
              </div>
              <span className="text-[10px] font-mono text-cyan-300/70">MD / Intensivist</span>
            </button>

            {/* Nurse Tab */}
            <button
              type="button"
              aria-pressed={role === 'nurse'} onClick={() => handleRoleSelect('nurse')}
              className={`py-3 px-3 rounded-xl transition-all flex flex-col items-center justify-center text-center cursor-pointer ${
                isNurse
                  ? 'bg-gradient-to-b from-purple-500/25 to-purple-500/10 border border-purple-400/60 shadow-[0_0_15px_rgba(168,85,247,0.2)]'
                  : 'hover:bg-white/5 border border-transparent opacity-60 hover:opacity-100'
              }`}
            >
              <div className="flex items-center space-x-1.5 mb-1">
                <HeartPulse className={`w-4 h-4 ${isNurse ? 'text-purple-300' : 'text-slate-400'}`} />
                <span className={`text-xs font-bold ${isNurse ? 'text-white' : 'text-slate-300'}`}>
                  Nurse Station
                </span>
              </div>
              <span className="text-[10px] font-mono text-purple-300/70">RN / Bedside Care</span>
            </button>
            <button
              type="button"
              aria-pressed={role === 'patient'} onClick={() => handleRoleSelect('patient')}
              className={`py-3 px-2 rounded-xl transition-all flex flex-col items-center justify-center text-center cursor-pointer ${
                isPatient
                  ? 'bg-gradient-to-b from-teal-500/25 to-teal-500/10 border border-teal-400/60 shadow-[0_0_15px_rgba(45,212,191,0.2)]'
                  : 'hover:bg-white/5 border border-transparent opacity-60 hover:opacity-100'
              }`}
            >
              <div className="flex items-center space-x-1.5 mb-1">
                <UserIcon className={`w-4 h-4 ${isPatient ? 'text-teal-300' : 'text-slate-400'}`} />
                <span className={`text-xs font-bold ${isPatient ? 'text-white' : 'text-slate-300'}`}>Patient Portal</span>
              </div>
              <span className="text-[10px] font-mono text-teal-300/70">Linked Patient</span>
            </button>
          </div>
        </div>

        <div className="text-center mb-5">
          <h1 className="text-xl font-bold font-header text-white tracking-tight">
            {authMode === 'reset' ? 'Choose a new password' : authMode === 'signin'
              ? (isDoctor ? 'Physician CDSS Portal' : isPatient ? 'Patient Portal' : 'Bedside Nursing Station')
              : (isDoctor ? 'Register Physician Account' : isPatient ? 'Register Patient Portal' : 'Register Nursing Account')
            }
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {isDoctor
              ? 'Early Sepsis Prediction & Attending Decision Support'
              : isPatient ? 'Use the same email you gave your nurse.'
                : 'Bedside ICU Triage, 3-Hour Bundle & Vitals Entry'
            }
          </p>
        </div>

        {/* Auth Mode Toggle (Sign In vs Sign Up) */}
        <div className="auth-toggle flex rounded-xl bg-black/50 p-1 border border-white/10 mb-4">
          <button
            type="button"
            aria-pressed={authMode === 'signin'} onClick={() => { setAuthMode('signin'); setError(''); }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-1.5 ${
              authMode === 'signin'
                ? isNurse
                  ? 'bg-purple-500/30 text-purple-300 border border-purple-400/40'
                  : 'bg-cyan-500/30 text-[#00E5FF] border border-cyan-400/40'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </button>

          <button
            type="button"
            aria-pressed={authMode === 'signup'} onClick={() => { setAuthMode('signup'); setError(''); }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-1.5 ${
              authMode === 'signup'
                ? isNurse
                  ? 'bg-purple-500/30 text-purple-300 border border-purple-400/40'
                  : 'bg-cyan-500/30 text-[#00E5FF] border border-cyan-400/40'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Sign Up</span>
          </button>
        </div>

        {/* Status Messages */}
        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-400 text-xs">
            {error}
          </div>
        )}

        {authMode === 'signup' && !isPatient && <p className="mb-3 text-sm text-slate-600">An administrator reviews new staff accounts before they can access patient records.</p>}
        {successMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
            {successMsg}
          </div>
        )}

        {/* Main Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          {authMode === 'signup' && !isPatient && (
            <div>
              <label className="block text-[11px] font-mono text-slate-300 uppercase mb-1">Full Name</label>
              <div className="relative">
                <UserIcon className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  required
                  placeholder="Your name and credentials"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-black/40 border border-white/15 rounded-xl text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-mono text-slate-300 uppercase mb-1">{isPatient ? 'Email Address' : 'Hospital Email'}</label>
            <div className="relative">
              <UserIcon className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
              <input
                type="email"
                disabled={authMode === 'reset'}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={isDoctor ? 'doctor@hospital.org' : isPatient ? 'you@example.com' : 'nurse@hospital.org'}
                className="w-full pl-10 pr-4 py-2 bg-black/40 border border-white/15 rounded-xl text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono text-slate-300 uppercase mb-1">Password</label>
            <div className="relative">
              <Key className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
              <input
                type={visible ? 'text' : 'password'}
                required
                minLength={authMode !== 'signin' ? 6 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full pl-10 pr-4 py-2 bg-black/40 border border-white/15 rounded-xl text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400 font-mono"
              /><button type="button" className="absolute right-3 top-3 text-xs" onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button>
            </div>
          </div>

          {authMode === 'signin' && import.meta.env.VITE_SUPABASE_URL && (
            <button type="button" className="text-xs text-cyan-300" disabled={loading} onClick={requestPasswordReset}>
              Forgot password?
            </button>
          )}
          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className={`w-full mt-3 py-3 rounded-xl font-bold text-xs cursor-pointer flex items-center justify-center space-x-2 transition-all disabled:opacity-50 ${
              isNurse
                ? 'bg-gradient-to-r from-purple-500 to-indigo-500 text-white hover:brightness-110 shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                : 'bg-gradient-to-r from-cyan-500 to-teal-400 text-slate-950 hover:brightness-110 shadow-[0_0_15px_rgba(0,229,255,0.3)]'
            }`}
          >
            <span>
              {loading
                ? 'Authenticating...'
                : authMode === 'reset' ? 'Save new password' : authMode === 'signin'
                  ? (isDoctor ? 'Sign In as Attending Physician →' : isPatient ? 'Sign In to Patient Portal →' : 'Sign In to Bedside Nursing Station →')
                  : (isDoctor ? 'Register Physician Account →' : isPatient ? 'Create Patient Portal Account →' : 'Register Nurse Account →')
              }
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Back Link */}
        {onBackToHero && (
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={onBackToHero}
              className="text-[11px] text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              ← Back to Main Page
            </button>
          </div>
        )}

      </div>

    </div>
  );
};
