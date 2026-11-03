import React, { useEffect, useRef } from 'react';

interface VitalsWaveformProps {
  type: 'ecg' | 'spo2';
  bpm?: number;
  height?: number;
}

export const VitalsWaveform: React.FC<VitalsWaveformProps> = ({ type, bpm = 80, height = 70 }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let x = 0;
    const width = canvas.width;
    const canvasHeight = canvas.height;
    const midY = canvasHeight / 2;

    const draw = () => {
      ctx.fillStyle = 'rgba(6, 8, 16, 0.2)';
      ctx.fillRect(x, 0, 4, canvasHeight);

      ctx.beginPath();
      ctx.strokeStyle = type === 'ecg' ? '#00E5FF' : '#A855F7';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 8;
      ctx.shadowColor = type === 'ecg' ? '#00E5FF' : '#A855F7';

      // Waveform calculation
      let y = midY;
      const cycle = (x % 60) / 60;

      if (type === 'ecg') {
        if (cycle > 0.4 && cycle < 0.45) y = midY - 5; // P wave
        else if (cycle >= 0.45 && cycle < 0.48) y = midY + 8; // Q wave
        else if (cycle >= 0.48 && cycle < 0.52) y = midY - 24; // R peak
        else if (cycle >= 0.52 && cycle < 0.55) y = midY + 12; // S wave
        else if (cycle >= 0.65 && cycle < 0.75) y = midY - 8; // T wave
      } else {
        // SpO2 wave
        if (cycle > 0.3 && cycle < 0.7) {
          y = midY - Math.sin((cycle - 0.3) * Math.PI * 2.5) * 15;
        }
      }

      ctx.moveTo(x, midY);
      ctx.lineTo(x + 1, y);
      ctx.stroke();

      x = (x + 1) % width;
      animationFrameId = requestAnimationFrame(draw);
    };

    draw();

    return () => cancelAnimationFrame(animationFrameId);
  }, [type, bpm]);

  return (
    <div className="w-full bg-black/60 border border-cyan-500/30 rounded-xl overflow-hidden p-2">
      <div className="flex items-center justify-between px-2 text-[10px] font-mono mb-1">
        <span className={type === 'ecg' ? 'text-[#00E5FF] font-bold' : 'text-purple-400 font-bold'}>
          {type === 'ecg' ? 'ECG Lead II Waveform' : 'SpO₂ Plethysmogram Wave'}
        </span>
        <span className="text-slate-400">{type === 'ecg' ? `${bpm} BPM` : '98% SpO₂'}</span>
      </div>
      <canvas ref={canvasRef} width={400} height={height} className="w-full h-14" />
    </div>
  );
};
