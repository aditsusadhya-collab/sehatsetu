'use client';

import React from 'react';
import { motion } from 'motion/react';
import { useMotionSettings } from '@/components/motion/MotionProvider';

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function AnimatedList({
  children,
  className = 'space-y-3',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { disableMotion } = useMotionSettings();
  const items = React.Children.toArray(children);

  if (disableMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className={className}>
      {items.map((child, idx) => (
        <motion.div
          key={(React.isValidElement(child) && child.key) || idx}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: Math.min(idx * 0.04, 0.24), ease: EASE_OUT }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}
