import React from 'react';

interface LogoProps {
  size?: number;
}

export const Logo = ({ size = 32 }: LogoProps) => (
  <svg
    width={size}
    height={size}
    viewBox='0 0 64 64'
    fill='none'
    xmlns='http://www.w3.org/2000/svg'
    aria-hidden='true'
  >
    <circle
      cx='32'
      cy='32'
      r='30.5'
      fill='var(--iu-logo-bg, #161b22)'
      stroke='var(--iu-logo-border, rgba(240,246,252,0.22))'
      strokeWidth='1.5'
    />
    <circle cx='32' cy='21' r='8.5' fill='var(--iu-logo-figure, #9198a1)' />
    <ellipse cx='32' cy='43' rx='13' ry='10.5' fill='var(--iu-logo-figure, #9198a1)' />
    <rect x='43' y='20' width='11' height='3.5' rx='1.75' fill='var(--iu-logo-dash, #f0f6fc)' />
  </svg>
);
