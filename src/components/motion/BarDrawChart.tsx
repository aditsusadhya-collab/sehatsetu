'use client';

import React from 'react';
import { motion } from 'motion/react';
import { useMotionSettings } from '@/components/motion/MotionProvider';

export function BarDrawChart({
  usableStock,
  predictedNeed,
  reorderQty,
}: {
  usableStock: number;
  predictedNeed: number;
  reorderQty: number;
}) {
  const { disableMotion } = useMotionSettings();
  const maxVal = Math.max(1, usableStock, predictedNeed);
  const stockPct = Math.min(100, Math.round((usableStock / maxVal) * 100));
  const needPct = Math.min(100, Math.round((predictedNeed / maxVal) * 100));

  return (
    <div className="space-y-1.5 rounded border border-border bg-canvas p-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-muted">Usable Stock</span>
        <span className="font-mono font-medium tabular-nums text-status-ok">{usableStock} units</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-border">
        <motion.div
          initial={disableMotion ? false : { width: 0 }}
          animate={{ width: `${stockPct}%` }}
          transition={{ duration: disableMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="h-full bg-status-ok"
        />
      </div>

      <div className="flex items-center justify-between pt-1">
        <span className="text-muted">30d Demand Estimate</span>
        <span className="font-mono font-medium tabular-nums text-primary-dark">{predictedNeed} units</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-border">
        <motion.div
          initial={disableMotion ? false : { width: 0 }}
          animate={{ width: `${needPct}%` }}
          transition={{ duration: disableMotion ? 0 : 0.38, ease: [0.22, 1, 0.36, 1] }}
          className={reorderQty > 0 ? 'h-full bg-gov-saffron' : 'h-full bg-primary'}
        />
      </div>
    </div>
  );
}
