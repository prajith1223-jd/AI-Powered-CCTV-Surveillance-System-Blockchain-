import React from 'react';

/**
 * Monochrome geometric brand mark: hexagonal blockchain frame + CCTV optical aperture.
 * Adapts automatically across Dark, Light, Midnight, and High Contrast themes via CSS vars.
 */
export default function BrandLogo({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-label="SentinelChain logo"
      style={{ flexShrink: 0, display: 'block' }}
    >
      <rect width="64" height="64" rx="16" fill="var(--btn-primary-bg)" />
      <path
        d="M32 13L48.5 22.5V41.5L32 51L15.5 41.5V22.5L32 13Z"
        stroke="var(--btn-primary-text)"
        strokeWidth="3.4"
        strokeLinejoin="round"
      />
      <circle
        cx="32"
        cy="32"
        r="8.2"
        stroke="var(--btn-primary-text)"
        strokeWidth="2.8"
      />
      <circle cx="32" cy="32" r="3.1" fill="var(--btn-primary-text)" />
      <line
        x1="32"
        y1="13"
        x2="32"
        y2="23.8"
        stroke="var(--btn-primary-text)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
