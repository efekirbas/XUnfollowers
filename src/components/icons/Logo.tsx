import React from 'react';

interface LogoProps {
  readonly size?: number;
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
    <rect
      x='2'
      y='2'
      width='60'
      height='60'
      rx='16'
      fill='var(--iu-logo-bg, #16181c)'
      stroke='var(--iu-logo-border, rgba(239,243,244,0.22))'
      strokeWidth='2'
    />
    <g transform='translate(14.6 17.6) scale(1.28)'>
      <path
        d='M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z'
        fill='var(--iu-logo-dash, #eff3f4)'
      />
    </g>
    <circle cx='48' cy='16' r='9.5' fill='var(--iu-logo-bg, #16181c)' />
    <circle cx='48' cy='16' r='7' fill='var(--iu-danger-solid, #f4212e)' />
    <rect x='43.8' y='14.7' width='8.4' height='2.6' rx='1.3' fill='#ffffff' />
  </svg>
);
