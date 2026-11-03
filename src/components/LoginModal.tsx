import React, { useEffect, useState } from 'react';
import { UserRole, User } from '../types';
import { loginUser, signUpPatient, signUpUser } from '../services/api';
import { ThreeBackground } from './ThreeBackground';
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
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  
  // Sign In / Sign Up Form Fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [invitationToken, setInvitationToken] = useState(
    () => new URLSearchParams(window.location.search).get('patientInvitation') || '',
  );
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
      if (authMode === 'signin') {
        const user = await loginUser(email, password, role);
        if (user.role !== role) {
          throw new Error(
            `This account is registered as ${user.role}. Select the ${user.role} portal to continue.`,
          );
        }
        onLoginSuccess(user);
      } else if (role === 'patient') {
        const user = await signUpPatient(email, password, name, invitationToken);
        onLoginSuccess(user);
      } else {
        const signupRole = role === 'nurse' ? 'nurse' : 'doctor';
        const user = await signUpUser(email, password, name, signupRole);
        onLoginSuccess(user);
      }
    } catch (err: any) {
      setError(err.message || 'Authentication operation failed.');
    } finally {
      setLoading(false);
    }
  };

  const isDoctor = role === 'doctor';
  const isNurse = role === 'nurse';
  const isPatient = role === 'patient';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md px-4 overflow-y-auto py-6 animate-fade-in">
      <style>{`
        @keyframes loginEntrance {
          from { opacity: 0; transform: scale(0.96) translateY(12px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes pulseRingDoc {
          0%, 100% { box-shadow: 0 0 25px rgba(0,229,255,0.3), 0 0 50px rgba(0,229,255,0.1); }
          50% { box-shadow: 0 0 35px rgba(0,229,255,0.5), 0 0 70px rgba(0,229,255,0.2); }
        }
        @keyframes pulseRingNurse {
          0%, 100% { box-shadow: 0 0 25px rgba(168,85,247,0.3), 0 0 50px rgba(168,85,247,0.1); }
          50% { box-shadow: 0 0 35px rgba(168,85,247,0.5), 0 0 70px rgba(168,85,247,0.2); }
        }
      `}</style>

      {/* 3D Ambient Mesh Background */}
      <div className="absolute inset-0 pointer-events-none opacity-40">
        <ThreeBackground />
      </div>

      {/* Main Container */}
      <div
        className={`relative w-full max-w-md p-6 sm:p-8 rounded-3xl bg-[#0B0F19]/95 border transition-all duration-300 shadow-2xl backdrop-blur-xl ${
          isNurse
            ? 'border-purple-500/40 shadow-[0_0_50px_rgba(168,85,247,0.15)]'
            : 'border-cyan-500/40 shadow-[0_0_50px_rgba(0,229,255,0.15)]'
        }`}
        style={{ animation: 'loginEntrance 0.35s cubic-bezier(0.16, 1, 0.3, 1)' }}
      >
        {/* Close Button */}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* ── PORTAL SELECTOR ── */}
        <div className="mb-6">
          <label className="block text-[10px] font-mono uppercase tracking-widest text-slate-400 text-center mb-2.5">
            Select Portal
          </label>
          <div className="grid grid-cols-3 gap-2 p-1 bg-black/60 rounded-2xl border border-white/10">
            {/* Doctor Tab */}
            <button
              type="button"
              onClick={() => handleRoleSelect('doctor')}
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
              onClick={() => handleRoleSelect('nurse')}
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
              onClick={() => handleRoleSelect('patient')}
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

        {/* Header Icon & Title */}
        <div className="text-center mb-5">
          <div
            className={`inline-flex items-center justify-center w-12 h-12 rounded-2xl mb-2 transition-all ${
              isNurse
                ? 'bg-purple-500/10 border border-purple-400/40'
                : 'bg-cyan-500/10 border border-cyan-400/40'
            }`}
            style={{ animation: isNurse ? 'pulseRingNurse 3s infinite' : 'pulseRingDoc 3s infinite' }}
          >
            {isDoctor ? (
              <Stethoscope className="w-6 h-6 text-[#00E5FF]" />
            ) : isPatient ? (
              <UserIcon className="w-6 h-6 text-teal-300" />
            ) : (
              <HeartPulse className="w-6 h-6 text-purple-300" />
            )}
          </div>
          <h1 className="text-xl font-bold font-header text-white tracking-tight">
            {authMode === 'signin'
              ? (isDoctor ? 'Physician CDSS Portal' : isPatient ? 'Patient Portal' : 'Bedside Nursing Station')
              : (isDoctor ? 'Register Physician Account' : isPatient ? 'Register Patient Portal' : 'Register Nursing Account')
            }
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {isDoctor
              ? 'Early Sepsis Prediction & Attending Decision Support'
              : isPatient ? 'Sign in using the invitation from your care team'
                : 'Bedside ICU Triage, 3-Hour Bundle & Vitals Entry'
            }
          </p>
        </div>

        {/* Auth Mode Toggle (Sign In vs Sign Up) */}
        <div className="flex rounded-xl bg-black/50 p-1 border border-white/10 mb-4">
          <button
            type="button"
            onClick={() => { setAuthMode('signin'); setError(''); }}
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
            onClick={() => { setAuthMode('signup'); setError(''); }}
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

        {successMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
            {successMsg}
          </div>
        )}

        {/* Main Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          {authMode === 'signup' && (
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

          {authMode === 'signup' && isPatient && (
            <div>
              <label className="block text-[11px] font-mono text-slate-300 uppercase mb-1">One-Time Patient Invitation</label>
              <div className="relative">
                <Key className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  required
                  minLength={32}
                  maxLength={256}
                  autoComplete="off"
                  placeholder="Paste the invitation from your care team"
                  value={invitationToken}
                  onChange={(event) => setInvitationToken(event.target.value.trim())}
                  className="w-full pl-10 pr-4 py-2 bg-black/40 border border-white/15 rounded-xl text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400 font-mono"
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
                type="password"
                required
                minLength={authMode === 'signup' ? 12 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-4 py-2 bg-black/40 border border-white/15 rounded-xl text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400 font-mono"
              />
            </div>
          </div>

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
                : authMode === 'signin'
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
