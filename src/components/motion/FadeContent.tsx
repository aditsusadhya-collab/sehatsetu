'use client';

import React, { useEffect, useState } from 'react';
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
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setMounted(true);
    });
    return () => {
      active = false;
    };
  }, []);

  void yOffset;

  if (!mounted || disableMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={false}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: Math.min(0.4, Math.max(0.15, duration)), delay, ease: EASE_OUT }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
