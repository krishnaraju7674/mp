import React, { useEffect, useRef, useState } from 'react';
import './XeroHero.css';
import { Activity, Sparkles, Shield, ArrowRight, ChevronRight, BarChart2, Brain, Zap, Heart, Stethoscope, FlaskConical } from 'lucide-react';

interface XeroHeroProps {
  onAction: () => void;
  onSignIn: (role?: 'doctor' | 'nurse') => void;
}

export const XeroHero: React.FC<XeroHeroProps> = ({ onAction, onSignIn }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Animation Refs
  const pipelineRef = useRef<HTMLDivElement>(null);
  const nodeStackRef = useRef<HTMLDivElement>(null);
  const nodeXRef = useRef<HTMLDivElement>(null);
  const nodeShieldRef = useRef<HTMLDivElement>(null);

  const glowBeamRef = useRef<SVGPathElement>(null);
  const coreBeamRef = useRef<SVGPathElement>(null);
  const gradientRef = useRef<SVGLinearGradientElement>(null);
  const splashRef = useRef<HTMLDivElement>(null);

  // Toggle Body Scroll for Mobile Menu
  const toggleMobileMenu = () => {
    setMobileMenuOpen(!mobileMenuOpen);
    if (!mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
  };

  useEffect(() => {
    let animFrameId: number;
    let state: 'p1' | 'splash' | 'p2' | 'idle' = 'p1';
    let lastStateChange = performance.now();

    const updateBeamPath = () => {
      if (
        !pipelineRef.current ||
        !nodeStackRef.current ||
        !nodeXRef.current ||
        !nodeShieldRef.current ||
        !glowBeamRef.current ||
        !coreBeamRef.current
      )
        return;

      const pRect = pipelineRef.current.getBoundingClientRect();
      const sRect = nodeStackRef.current.getBoundingClientRect();
      const xRect = nodeXRef.current.getBoundingClientRect();
      const shRect = nodeShieldRef.current.getBoundingClientRect();

      const startX = sRect.left + sRect.width / 2 - pRect.left;
      const startY = sRect.top + sRect.height / 2 - pRect.top;

      const midX = xRect.left + xRect.width / 2 - pRect.left;
      const midY = xRect.top + xRect.height / 2 - pRect.top;

      const endX = shRect.left + shRect.width / 2 - pRect.left;
      const endY = shRect.top + shRect.height / 2 - pRect.top;

      const pathData = `M ${startX},${startY} L ${midX},${midY} L ${endX},${endY}`;
      glowBeamRef.current.setAttribute('d', pathData);
      coreBeamRef.current.setAttribute('d', pathData);
    };

    updateBeamPath();
    window.addEventListener('resize', updateBeamPath);

    const animateBeam = (timestamp: number) => {
      const elapsed = timestamp - lastStateChange;
      const gradient = gradientRef.current;
      const glowPath = glowBeamRef.current;
      const corePath = coreBeamRef.current;
      const nodeStack = nodeStackRef.current;
      const nodeShield = nodeShieldRef.current;
      const splash = splashRef.current;

      let percentage = 0;

      if (state === 'p1') {
        const duration = 800;
        percentage = Math.min(elapsed / duration, 1) * 0.5;

        if (percentage < 0.4) {
          nodeStack?.classList.add('active');
        } else {
          nodeStack?.classList.remove('active');
        }

        if (elapsed >= duration) {
          state = 'splash';
          lastStateChange = timestamp;
          if (glowPath) glowPath.style.opacity = '0';
          if (corePath) corePath.style.opacity = '0';
          splash?.classList.add('animate');
        }
      } else if (state === 'splash') {
        const duration = 800;
        if (elapsed >= duration) {
          state = 'p2';
          lastStateChange = timestamp;
          splash?.classList.remove('animate');
          if (glowPath) glowPath.style.opacity = '1';
          if (corePath) corePath.style.opacity = '1';
        }
      } else if (state === 'p2') {
        const duration = 800;
        percentage = 0.5 + Math.min(elapsed / duration, 1) * 0.5;

        if (percentage > 0.6) {
          nodeShield?.classList.add('active');
        }

        if (elapsed >= duration) {
          nodeShield?.classList.remove('active');
          state = 'idle';
          lastStateChange = timestamp;
        }
      } else if (state === 'idle') {
        const duration = 1000;
        if (elapsed >= duration) {
          state = 'p1';
          lastStateChange = timestamp;
        }
      }

      if (gradient) {
        const center = percentage * 100;
        gradient.setAttribute('x1', `${center - 5}%`);
        gradient.setAttribute('x2', `${center + 5}%`);
        gradient.setAttribute('y1', '0%');
        gradient.setAttribute('y2', '0%');
      }

      animFrameId = requestAnimationFrame(animateBeam);
    };

    animFrameId = requestAnimationFrame(animateBeam);

    return () => {
      window.removeEventListener('resize', updateBeamPath);
      cancelAnimationFrame(animFrameId);
      document.body.style.overflow = '';
    };
  }, []);

  return (
    <div className="xero-wrapper">
      
      {/* ── 1. NAVBAR ────────────────────────────────────────── */}
      <nav className="xero-nav">
        <div className="nav-logo">
          <div className="w-8 h-8 rounded-xl bg-[#b04090]/20 border border-[#b04090]/50 flex items-center justify-center text-[#c8a0e0]">
            <Activity className="w-5 h-5 text-white animate-pulse" />
          </div>
          <span>SepsisCDSS <span className="text-[10px] font-mono text-[#c8a0e0] px-1.5 py-0.5 rounded bg-white/10 uppercase">v2.0 Pro</span></span>
        </div>

        <button
          className={`menu-toggle ${mobileMenuOpen ? 'active' : ''}`}
          onClick={toggleMobileMenu}
          aria-label="Toggle Navigation"
        >
          <span />
          <span />
        </button>

        <div className={`nav-menu ${mobileMenuOpen ? 'active' : ''}`}>
          <ul className="nav-links">
            <li><a href="#method" onClick={() => setMobileMenuOpen(false)}>CDSS Method</a></li>
            <li><a href="#benchmarks" onClick={() => setMobileMenuOpen(false)}>ML Benchmarks</a></li>
            <li><a href="#docs" onClick={() => setMobileMenuOpen(false)}>Clinical Docs</a></li>
          </ul>

          <div className="nav-actions flex items-center space-x-2">
            <button className="btn-login" onClick={() => { setMobileMenuOpen(false); onSignIn('doctor'); }}>
              Doctor Portal
            </button>
            <button className="btn-login text-purple-300 border border-purple-500/30 hover:border-purple-400" onClick={() => { setMobileMenuOpen(false); onSignIn('nurse'); }}>
              Nurse Station
            </button>
            <button className="btn-signup" onClick={() => { setMobileMenuOpen(false); onAction(); }}>
              Launch CDSS
            </button>
          </div>
        </div>
      </nav>

      {/* ── 2. HERO CARD WITH SIGNATURE RADIAL ARC ───────────── */}
      <section className="hero-card">
        {/* Crosshatch Grid Overlay */}
        <div className="hero-grid" />

        {/* Floating Ambient Orbs */}
        <div className="hero-orbs">
          <div className="hero-orb hero-orb-1" />
          <div className="hero-orb hero-orb-2" />
          <div className="hero-orb hero-orb-3" />
        </div>

        {/* ── ICON PIPELINE (Centerpiece Beam Animation) ────── */}
        <div className="icon-pipeline" ref={pipelineRef}>
          <svg className="beam-svg">
            <defs>
              <filter id="glow">
                <feGaussianBlur stdDeviation="2" />
                <feComposite operator="over" in="SourceGraphic" />
              </filter>
              <linearGradient id="beam-gradient" ref={gradientRef} gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#b04090" stopOpacity="0" />
                <stop offset="20%" stopColor="#b04090" stopOpacity="0.8" />
                <stop offset="50%" stopColor="#ffffff" stopOpacity="1" />
                <stop offset="80%" stopColor="#c8a0e0" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#c8a0e0" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path ref={glowBeamRef} stroke="url(#beam-gradient)" strokeWidth="2" filter="url(#glow)" opacity="0.6" fill="none" />
            <path ref={coreBeamRef} stroke="url(#beam-gradient)" strokeWidth="0.8" fill="none" />
          </svg>

          {/* Left Node (Layers SVG) */}
          <div className="icon-node node-light-right" id="node-stack" ref={nodeStackRef}>
            <svg viewBox="0 0 24 24" width="20" height="20" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="12 2 2 7 12 12 22 7 12 2" />
              <polyline points="2 17 12 22 22 17" />
              <polyline points="2 12 12 17 22 12" />
            </svg>
          </div>

          <div className="pipeline-line" />

          {/* Center Wrapper with Splash & Xero Center Logo */}
          <div className="center-node-wrapper">
            <div className="splash" ref={splashRef} />
            <div className="icon-node-center" id="node-x" ref={nodeXRef}>
              {/* Xero Multi-Cut Path Logoipsum SVG */}
              <svg viewBox="0 0 40 40" width="28" height="28" fill="white">
                <path d="M12 8 L28 32 M28 8 L12 32" stroke="white" strokeWidth="4" strokeLinecap="round" />
                <circle cx="20" cy="20" r="3" fill="#b04090" />
              </svg>
            </div>
          </div>

          <div className="pipeline-line right" />

          {/* Right Node (Shield Check SVG) */}
          <div className="icon-node node-light-left" id="node-shield" ref={nodeShieldRef}>
            <svg viewBox="0 0 24 24" width="20" height="20" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <polyline points="9 12 11 14 15 10" />
            </svg>
          </div>
        </div>

        {/* ── HERO TEXT CONTENT ───────────────────────────── */}
        <div className="hero-content">
          <div className="hero-badge-xero hero-fade-in hero-fade-in-d2">
            <Sparkles className="w-3.5 h-3.5 text-[#c8a0e0] animate-spin" />
            <span>Research-Model & Clinical Review Support</span>
          </div>

          <h1 className="hero-heading hero-fade-in hero-fade-in-d3">
            Understand clinical reports
            <strong>with transparent research-model outputs</strong>
          </h1>

          <p className="hero-sub hero-fade-in hero-fade-in-d4">
            Clinical report review and research-model decision support for care teams.<br />
            When its trained artifact is available, the PhysioNet Challenge 2019 Logistic Regression model runs on reviewed measurements; SHAP explains model behavior, not medical causation.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 hero-fade-in hero-fade-in-d5 mt-4">
            <button className="btn-cta-shimmer" onClick={() => onSignIn('doctor')}>
              Physician CDSS Portal →
            </button>
            <button
              onClick={() => onSignIn('nurse')}
              className="px-6 py-3 rounded-2xl bg-purple-900/60 hover:bg-purple-800/80 border border-purple-400/40 text-purple-200 font-bold text-xs transition-all shadow-lg flex items-center space-x-2 cursor-pointer"
            >
              <span>Bedside Nursing Station →</span>
            </button>
          </div>

          {/* ── Current implementation status ─────────── */}
          <div className="stats-bar hero-fade-in hero-fade-in-d6">
            <div className="stat-item">
              <span className="stat-value accent-pink">Benchmark</span>
              <span className="stat-label">PhysioNet 2019 task</span>
            </div>
            <div className="stat-item">
              <span className="stat-value accent-purple">Not validated</span>
              <span className="stat-label">For clinical decisions</span>
            </div>
            <div className="stat-item">
              <span className="stat-value accent-green">Logistic Regression</span>
              <span className="stat-label">Baseline model family</span>
            </div>
            <div className="stat-item">
              <span className="stat-value">Artifact required</span>
              <span className="stat-label">For model analysis</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── 3. TRUST BADGES ─────────────────────────────────── */}
      <div className="trust-badges hero-fade-in hero-fade-in-d6">
        <div className="trust-badge">
          <FlaskConical className="trust-badge-icon" />
          <span>PhysioNet 2019 benchmark</span>
        </div>
        <div className="trust-badge">
          <Brain className="trust-badge-icon" />
          <span>Logistic Regression</span>
        </div>
        <div className="trust-badge">
          <BarChart2 className="trust-badge-icon" />
          <span>SHAP Explainable AI</span>
        </div>
        <div className="trust-badge">
          <Zap className="trust-badge-icon" />
          <span>FastAPI Backend</span>
        </div>
        <div className="trust-badge">
          <Heart className="trust-badge-icon" />
          <span>Clinician review required</span>
        </div>
      </div>

      {/* ── 4. HOW IT WORKS ─────────────────────────────────── */}
      <div className="how-it-works hero-fade-in hero-fade-in-d7">
        <span className="how-it-works-title">How It Works</span>
        <div className="steps-row">
          <div className="step-card">
            <div className="step-number">1</div>
            <div className="step-icon">
              <Stethoscope className="w-5 h-5" />
            </div>
            <span className="step-title">Review Clinical Measurements</span>
            <span className="step-desc">Review extracted report values and units, including heart rate, oxygen saturation, lactate, WBC, and creatinine.</span>
          </div>

          <div className="step-connector">→</div>

          <div className="step-card">
            <div className="step-number">2</div>
            <div className="step-icon">
              <Brain className="w-5 h-5" />
            </div>
            <span className="step-title">Run Research Model</span>
            <span className="step-desc">When the trained artifact and complete reviewed inputs are available, the benchmark model returns a dataset-label classification and probability—not a diagnosis.</span>
          </div>

          <div className="step-connector">→</div>

          <div className="step-card">
            <div className="step-number">3</div>
            <div className="step-icon">
              <BarChart2 className="w-5 h-5" />
            </div>
            <span className="step-title">Review SHAP Factors</span>
            <span className="step-desc">Model-derived SHAP shows feature contributions to the benchmark output; it does not explain medical causation.</span>
          </div>
        </div>
      </div>

    </div>
  );
};
