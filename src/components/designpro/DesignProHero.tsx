/**
 * DesignProHero — Premium full-screen hero section
 * Supports both "DesignPro Product Education" & "Datacore v3.2 Hotel Stay" themes!
 *
 * Technical Stack:
 *   - React + TypeScript
 *   - Vite
 *   - Tailwind CSS
 *   - Framer Motion
 *   - Lucide React
 */
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Menu, X, ChevronDown, Sparkles, Layers } from 'lucide-react';
import { ShinyText } from './ShinyText';

/* ─── Animation Variants ──────────────────────────────── */
const fadeUp = (delay: number) => ({
  hidden: { opacity: 0, y: 28 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] as const } },
});

const stagger = {
  visible: { transition: { staggerChildren: 0.12 } },
};

const navItem = {
  hidden: { opacity: 0, y: -10 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4 } },
};

/* ─── Video Assets ────────────────────────────────────── */
const VIDEO_DESIGNPRO =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260328_105406_16f4600d-7a92-4292-b96e-b19156c7830a.mp4';

const VIDEO_DATACORE =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260210_031346_d87182fb-b0af-4273-84d1-c6fd17d6bf0f.mp4';

/* ─── Nav Links Configuration ─────────────────────────── */
const PROJECT_NAV = ['Home', 'Vitals Predictor', 'Model Status', 'SHAP Analysis', 'Alert System', 'Dataset Training'];

interface DesignProHeroProps {
  onAction?: () => void;
  onSignIn?: (role?: 'doctor' | 'nurse') => void;
}

export const DesignProHero: React.FC<DesignProHeroProps> = ({ onAction, onSignIn }) => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <section className="relative h-screen w-full overflow-hidden bg-[#070A12] select-none font-sans">
      {/* ── Google Fonts Injection ───────────────────── */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Manrope:wght@400;500;600;700;800&family=Cabin:wght@400;500;600;700&family=Instrument+Serif:ital,wght@0,400;1,400&display=swap');
      `}</style>

      {/* ── Video Background ────────────────────────── */}
      <video
        autoPlay
        loop
        muted
        playsInline
        className="absolute inset-0 w-full h-full object-cover opacity-85"
        style={{ minHeight: '100vh' }}
      >
        <source src={VIDEO_DESIGNPRO} type="video/mp4" />
      </video>

      {/* ── Cinematic Ambient Gradient Overlay ──────── */}
      <div
        className="absolute inset-0 z-[1] pointer-events-none"
        style={{
          background: `linear-gradient(180deg, rgba(7,10,18,0.80) 0%, rgba(7,10,18,0.45) 30%, rgba(7,10,18,0.40) 55%, rgba(7,10,18,0.75) 85%, rgba(7,10,18,0.95) 100%)`
        }}
      />

      {/* ── Cyber Neon Vignette Glows ─────────────────── */}
      <div className="absolute inset-0 z-[2] pointer-events-none" style={{
        background: `
          radial-gradient(ellipse 70% 50% at 50% 50%, rgba(0,229,255,0.12) 0%, transparent 70%),
          radial-gradient(ellipse 50% 40% at 20% 80%, rgba(123,57,252,0.15) 0%, transparent 60%)
        `
      }} />

      {/* ═══════ Content Layer ═══════════════════════ */}
      <div className="relative z-10 flex flex-col h-full">

        {/* ── 1. Navbar Component (Top Overlay) ─────── */}
        <motion.nav
          initial="hidden"
          animate="visible"
          variants={stagger}
          className="w-full px-6 lg:px-[120px] py-[16px] border-b border-cyan-500/10 backdrop-blur-md bg-black/20"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between">

            {/* Logo */}
            <motion.div variants={navItem} className="flex items-center gap-2.5 cursor-pointer" onClick={onAction}>
              <div className="w-10 h-10 rounded-xl border border-cyan-400/50 flex items-center justify-center bg-cyan-500/10 shadow-[0_0_15px_rgba(0,229,255,0.25)]">
                <div className="w-3.5 h-3.5 bg-[#00E5FF] rounded-full animate-ping" />
              </div>
              <div className="flex flex-col">
                <span
                  className="text-white font-bold text-xl tracking-tight leading-none"
                  style={{ fontFamily: 'Manrope, sans-serif' }}
                >
                  Sepsis<span className="text-[#00E5FF] text-shadow-glow">CDSS</span>
                </span>
                <span className="text-[10px] text-cyan-400/80 font-mono tracking-widest uppercase">v2.0 Clinical Suite</span>
              </div>
            </motion.div>

            {/* Navigation Links */}
            <motion.div
              variants={navItem}
              className="hidden lg:flex items-center gap-1 border border-cyan-500/30 rounded-full px-2 py-1 backdrop-blur-md bg-black/30 shadow-inner"
            >
              {PROJECT_NAV.map((link) => (
                <button
                  key={link}
                  onClick={onAction}
                  className="px-4 py-1.5 text-xs text-white/80 hover:text-[#00E5FF] transition-all duration-200 rounded-full hover:bg-cyan-500/10 cursor-pointer font-medium"
                  style={{ fontFamily: 'Manrope, sans-serif' }}
                >
                  {link}
                </button>
              ))}
            </motion.div>

            {/* Action Buttons (Right, Desktop Only) */}
            <motion.div variants={navItem} className="hidden lg:flex items-center gap-2.5">
              <button
                onClick={() => onSignIn ? onSignIn('doctor') : onAction?.()}
                className="px-4 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl transition-all duration-200 backdrop-blur-md cursor-pointer"
                style={{ fontFamily: 'Manrope, sans-serif' }}
              >
                Doctor Portal
              </button>
              <button
                onClick={() => onSignIn ? onSignIn('nurse') : onAction?.()}
                className="px-4 py-2 text-xs font-semibold text-purple-200 bg-purple-900/40 hover:bg-purple-800/60 border border-purple-400/40 rounded-xl transition-all duration-200 backdrop-blur-md cursor-pointer"
                style={{ fontFamily: 'Manrope, sans-serif' }}
              >
                Nurse Station
              </button>
              <button
                onClick={onAction || (() => onSignIn?.())}
                className="px-5 py-2 text-xs font-bold text-slate-950 bg-gradient-to-r from-[#00E5FF] to-[#00F2FE] hover:brightness-110 rounded-xl transition-all duration-200 shadow-[0_0_20px_rgba(0,229,255,0.4)] cursor-pointer"
                style={{ fontFamily: 'Manrope, sans-serif' }}
              >
                Launch CDSS
              </button>
            </motion.div>

            {/* Mobile Hamburger */}
            <button
              className="lg:hidden text-white p-1"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="w-6 h-6" />
            </button>
          </div>
        </motion.nav>

        {/* ── Mobile Full-Screen Menu Overlay ───────── */}
        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="fixed inset-0 bg-[#070A12]/98 backdrop-blur-2xl z-50 flex flex-col items-center justify-center gap-7 lg:hidden"
            >
              <button
                className="absolute top-5 right-6 text-white"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
              >
                <X className="w-7 h-7" />
              </button>

              {PROJECT_NAV.map((link, i) => (
                <motion.button
                  key={link}
                  onClick={() => { setMenuOpen(false); if (onAction) onAction(); }}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 + i * 0.06 }}
                  className="text-2xl text-white/80 hover:text-[#00E5FF] transition-all duration-200"
                  style={{ fontFamily: 'Manrope, sans-serif', fontWeight: 500 }}
                >
                  {link}
                </motion.button>
              ))}

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.6 }}
                className="flex gap-3 mt-6"
              >
                <button onClick={() => { setMenuOpen(false); if (onSignIn) onSignIn(); }} className="px-6 py-3 text-sm font-semibold text-white bg-white/10 rounded-xl" style={{ fontFamily: 'Manrope, sans-serif' }}>
                  Doctor Login
                </button>
                <button onClick={() => { setMenuOpen(false); if (onAction) onAction(); }} className="px-6 py-3 text-sm font-bold text-slate-950 bg-[#00E5FF] rounded-xl shadow-lg shadow-cyan-500/30" style={{ fontFamily: 'Manrope, sans-serif' }}>
                  Open Dashboard
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Top Info Row (Two-column layout) ──────── */}
        <motion.div
          initial="hidden"
          animate="visible"
          variants={stagger}
          className="max-w-7xl mx-auto w-full px-6 lg:px-8 mt-4 md:mt-8"
        >
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <motion.p
              variants={fadeUp(0.3)}
              className="text-xs md:text-sm text-white/80 max-w-md leading-relaxed"
              style={{ fontFamily: 'Inter, sans-serif' }}
            >
              Empowering ICU physicians with AI-driven early sepsis detection, real-time physiological vitals evaluation, and explainable SHAP risk diagnostics.
            </motion.p>
            <motion.div
              variants={fadeUp(0.4)}
              className="px-3.5 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-400/30 backdrop-blur-md flex items-center gap-2 self-start lg:self-auto"
            >
              <Sparkles className="w-4 h-4 text-[#00E5FF] animate-pulse" />
              <span className="text-xs font-mono font-bold text-[#00E5FF]">
                No verified clinical benchmark is configured
              </span>
            </motion.div>
          </div>
        </motion.div>

        {/* ── 2. Hero Content (Centered) ───────────── */}
        <div className="flex-1 flex flex-col items-center justify-center px-6 -mt-4 sm:-mt-8">

          {/* Tagline Pill */}
          <motion.div
            variants={fadeUp(0.35)}
            initial="hidden"
            animate="visible"
            className="mb-6 md:mb-8 h-[38px] flex items-center px-4 rounded-full border border-cyan-400/40 backdrop-blur-xl bg-black/40 shadow-[0_0_20px_rgba(0,229,255,0.15)] cursor-default transition-all duration-300"
          >
            <span
              className="px-2.5 py-0.5 text-xs font-bold text-slate-950 bg-gradient-to-r from-[#00E5FF] to-[#00F2FE] rounded-full mr-2.5 uppercase font-mono tracking-wider"
              style={{ fontFamily: 'Cabin, sans-serif' }}
            >
              AI CDSS v2.0
            </span>
            <span
              className="text-xs sm:text-sm text-cyan-100 tracking-tight uppercase font-semibold"
              style={{ fontFamily: 'Cabin, sans-serif' }}
            >
              Early Sepsis Risk Prediction & Clinical Decision Support System
            </span>
          </motion.div>

          {/* Main Headline — Elegant & Proportioned */}
          <motion.h1
            variants={fadeUp(0.5)}
            initial="hidden"
            animate="visible"
            className="text-center tracking-tight select-none"
            style={{ lineHeight: 0.95, fontFamily: "'Instrument Serif', serif" }}
          >
            <span className="block text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-medium text-white">
              Predict Sepsis
            </span>
            <ShinyText
              text="Save Lives Early."
              className="block text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-medium mt-1"
              speed={3}
              baseColor="#00E5FF"
              shineColor="#FFFFFF"
              spread={100}
            />
          </motion.h1>

          {/* Subtext — Punchy & Crisp */}
          <motion.p
            variants={fadeUp(0.65)}
            initial="hidden"
            animate="visible"
            className="mt-6 text-white/80 text-center max-w-[620px] text-base md:text-lg leading-relaxed"
            style={{ fontFamily: 'Inter, sans-serif' }}
          >
            Clinical reports can be reviewed and compared with an available trained PhysioNet 2019 benchmark model. Model output and SHAP factors are research-only and have not been clinically validated; a clinician must make all care decisions.
          </motion.p>

          {/* Call to Action Buttons — Claymorphic 3D */}
          <motion.div
            variants={fadeUp(0.8)}
            initial="hidden"
            animate="visible"
            className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4 mt-8 md:mt-10"
          >
            {/* Main Primary Clay Button — Doctor */}
            <button
              onClick={() => onSignIn ? onSignIn('doctor') : onAction?.()}
              className="group flex items-center gap-2.5 px-8 py-4 clay-btn-primary text-sm md:text-base font-bold cursor-pointer"
              style={{ fontFamily: 'Cabin, sans-serif' }}
            >
              Physician CDSS Portal
              <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1.5" />
            </button>

            {/* Secondary Purple Clay Button — Nurse */}
            <button
              onClick={() => onSignIn ? onSignIn('nurse') : onAction?.()}
              className="px-8 py-4 clay-btn-purple text-sm md:text-base font-bold cursor-pointer"
              style={{ fontFamily: 'Cabin, sans-serif' }}
            >
              Bedside Nursing Station
            </button>
          </motion.div>
        </div>

        {/* ── Bottom Ambient Edge ──────────────────── */}
        <div className="h-16 bg-gradient-to-t from-[#070A12] to-transparent pointer-events-none" />
      </div>
    </section>
  );
};

export default DesignProHero;
