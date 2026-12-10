'use client';

import React from 'react';
import { motion } from 'motion/react';
import { useMotionSettings } from '@/components/motion/MotionProvider';

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function FadeContent({
  children,
  delay = 0,
  duration = 0.28,
  yOffset = 8,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  yOffset?: number;
  className?: string;
}) {
  const { disableMotion } = useMotionSettings();

  if (disableMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: Math.min(0.4, Math.max(0.15, duration)), delay, ease: EASE_OUT }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
