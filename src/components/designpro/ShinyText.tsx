/**
 * ShinyText — Animated gradient sweep text effect
 * Uses framer-motion to continuously sweep a white shine
 * across a gradient-filled text from left to right.
 */
import React from 'react';
import { motion } from 'framer-motion';

interface ShinyTextProps {
  text: string;
  className?: string;
  speed?: number;
  baseColor?: string;
  shineColor?: string;
  spread?: number;
}

export const ShinyText: React.FC<ShinyTextProps> = ({
  text,
  className = '',
  speed = 3,
  baseColor = '#64CEFB',
  shineColor = '#ffffff',
  spread = 100,
}) => {
  return (
    <motion.span
      className={className}
      style={{
        display: 'inline-block',
        backgroundImage: `linear-gradient(
          ${spread}deg,
          ${baseColor} 0%,
          ${baseColor} 35%,
          ${shineColor} 50%,
          ${baseColor} 65%,
          ${baseColor} 100%
        )`,
        backgroundSize: '250% 100%',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        color: 'transparent',
      }}
      animate={{
        backgroundPosition: ['200% center', '-200% center'],
      }}
      transition={{
        duration: speed,
        repeat: Infinity,
        ease: 'linear',
      }}
    >
      {text}
    </motion.span>
  );
};
