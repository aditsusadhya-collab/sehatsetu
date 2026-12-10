import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Institutional Sehat Safe emblem: warm olive shield, cream clinical cross,
 * and saffron continuity arch uniting village care and clinic visits.
 */
export function BrandLogo({ size = 36, className = 'shrink-0' }: BrandLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      {/* Protective olive shield */}
      <path
        d="M32 4 L54 11 V30 C54 44.5 44.5 54.5 32 60 C19.5 54.5 10 44.5 10 30 V11 Z"
        fill="#3C4818"
      />
      {/* Warm canvas interior */}
      <path
        d="M32 8.5 L49.5 14 V29.5 C49.5 41.5 41.8 50 32 54.8 C22.2 50 14.5 41.5 14.5 29.5 V14 Z"
        fill="#FBF8F0"
      />
      {/* Saffron continuity bridge arch */}
      <path
        d="M19 22 C23 16.5 41 16.5 45 22"
        fill="none"
        stroke="#D9730D"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Institutional medical cross */}
      <path
        d="M28 24 H36 V31 H43 V39 H36 V46 H28 V39 H21 V31 H28 Z"
        fill="#4F5E22"
      />
      {/* Warm center pulse */}
      <circle cx="32" cy="35" r="2.4" fill="#FBF8F0" />
    </svg>
  );
}
