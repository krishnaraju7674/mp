import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RiskTier } from '../types';

interface ThreeVitalsOrbProps {
  riskScore: number; // 0 - 100
  heartRate?: number; // e.g. 75 bpm
  riskTier?: RiskTier;
}

export const ThreeVitalsOrb: React.FC<ThreeVitalsOrbProps> = ({
  riskScore,
  heartRate = 75,
  riskTier = 'Low'
}) => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 240;
    const height = container.clientHeight || 240;

    let renderer: THREE.WebGLRenderer;
    let animationFrameId: number;

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 100);
      camera.position.z = 8;

      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      container.appendChild(renderer.domElement);

      // Color indicates the classifier output, not a clinical stage.
      let orbColorHex = 0x2DD4BF; // Teal (Low)
      if (riskTier === 'Critical' || riskTier === 'High') {
        orbColorHex = 0xE11D48; // Rose/Red (Critical)
      } else if (riskTier === 'Moderate') {
        orbColorHex = 0xF59E0B; // Amber (Moderate)
      }

      // 1. Core Sphere
      const geometry = new THREE.IcosahedronGeometry(2, 3);
      const material = new THREE.MeshBasicMaterial({
        color: orbColorHex,
        wireframe: true,
        transparent: true,
        opacity: 0.65
      });
      const orbMesh = new THREE.Mesh(geometry, material);
      scene.add(orbMesh);

      // 2. Outer Halo Ring
      const ringGeometry = new THREE.TorusGeometry(2.8, 0.04, 16, 100);
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: orbColorHex,
        transparent: true,
        opacity: 0.8
      });
      const ringMesh = new THREE.Mesh(ringGeometry, ringMaterial);
      ringMesh.rotation.x = Math.PI / 3;
      scene.add(ringMesh);

      // Pulse animation based on Heart Rate
      const pulseInterval = (60 / Math.max(40, Math.min(180, heartRate))) * 1000;
      const startTime = Date.now();

      const animate = () => {
        animationFrameId = requestAnimationFrame(animate);
        const elapsed = Date.now() - startTime;
        const cycle = (elapsed % pulseInterval) / pulseInterval;
        const pulseScale = 1.0 + Math.sin(cycle * Math.PI * 2) * 0.08;
        orbMesh.scale.set(pulseScale, pulseScale, pulseScale);

        orbMesh.rotation.y += 0.008;
        orbMesh.rotation.x += 0.004;
        ringMesh.rotation.z += 0.005;

        renderer.render(scene, camera);
      };

      animate();

      const handleResize = () => {
        if (!container || !renderer) return;
        const w = container.clientWidth || 240;
        const h = container.clientHeight || 240;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };

      window.addEventListener('resize', handleResize);

      return () => {
        window.removeEventListener('resize', handleResize);
        cancelAnimationFrame(animationFrameId);
        if (container && renderer.domElement && container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement);
        }
        geometry.dispose();
        material.dispose();
        ringGeometry.dispose();
        ringMaterial.dispose();
        renderer.dispose();
      };
    } catch (e) {
      console.warn('ThreeJS WebGL context creation fallback:', e);
    }
  }, [riskScore, heartRate, riskTier]);

  return (
    <div className="relative flex flex-col items-center justify-center">
      <div ref={mountRef} className="w-48 h-48 sm:w-60 sm:h-60 flex items-center justify-center">
        {/* CSS 3D Glowing Fallback Orb */}
        <div
          className={`w-36 h-36 rounded-full animate-pulse blur-xl opacity-40 absolute ${
            riskTier === 'High' || riskTier === 'Critical' ? 'bg-red-500 shadow-[0_0_50px_#EF4444]' : riskTier === 'Moderate' ? 'bg-amber-500 shadow-[0_0_50px_#F59E0B]' : 'bg-cyan-400 shadow-[0_0_50px_#00E5FF]'
          }`}
        />
      </div>

      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
        <span className="text-xs uppercase font-mono tracking-wider text-[#A0AEC0]">Benchmark score</span>
        <span className={`text-4xl font-extrabold font-mono mt-1 ${
          riskTier === 'High' || riskTier === 'Critical' ? 'text-red-500 drop-shadow-[0_0_10px_rgba(239,68,68,0.8)]' : riskTier === 'Moderate' ? 'text-amber-400' : 'text-[#00E5FF]'
        }`}>
          {riskScore.toFixed(1)}%
        </span>
        <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold uppercase mt-2 tracking-wide border ${
          riskTier === 'High' || riskTier === 'Critical' ? 'bg-red-500/20 text-red-400 border-red-500/40' :
          riskTier === 'Moderate' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' :
          'bg-cyan-500/20 text-[#00E5FF] border-cyan-400/40'
        }`}>
          {riskTier === 'High' || riskTier === 'Critical' ? 'Positive label' : riskTier === 'Low' ? 'Negative label' : riskTier}
        </span>
      </div>
    </div>
  );
};
