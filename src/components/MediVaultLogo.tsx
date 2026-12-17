import React from 'react';

interface MediVaultLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  inverted?: boolean;
}

export const MediVaultLogo: React.FC<MediVaultLogoProps> = ({
  size = 'md',
  showWordmark = true,
  inverted = false,
}) => {
  const dim = size === 'sm' ? 28 : size === 'lg' ? 42 : 34;

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width={dim}
        height={dim}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="mvShieldGrad" x1="4" y1="3" x2="36" y2="37" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={inverted ? '#38BDF8' : '#0284C7'} />
            <stop offset="100%" stopColor={inverted ? '#34D399' : '#059669'} />
          </linearGradient>
        </defs>
        <path
          d="M20 3L34 8.5V19.5C34 28.1 28.1 34.9 20 37.5C11.9 34.9 6 28.1 6 19.5V8.5L20 3Z"
          fill="url(#mvShieldGrad)"
        />
        <rect
          x="10.5"
          y="10.5"
          width="19"
          height="19"
          rx="4"
          fill={inverted ? '#0F172A' : '#FFFFFF'}
          fillOpacity={inverted ? '0.92' : '0.96'}
        />
        {/* QR Corner Finders */}
        <path d="M13 16V13.5C13 13.22 13.22 13 13.5 13H16" stroke={inverted ? '#38BDF8' : '#0284C7'} strokeWidth="2" strokeLinecap="round" />
        <path d="M24 13H26.5C26.78 13 27 13.22 27 13.5V16" stroke={inverted ? '#34D399' : '#059669'} strokeWidth="2" strokeLinecap="round" />
        <path d="M13 24V26.5C13 26.78 13.22 27 13.5 27H16" stroke={inverted ? '#34D399' : '#059669'} strokeWidth="2" strokeLinecap="round" />
        <path d="M24 27H26.5C26.78 27 27 26.78 27 26.5V24" stroke={inverted ? '#38BDF8' : '#0284C7'} strokeWidth="2" strokeLinecap="round" />
        {/* Precision Medical Cross + Pulse */}
        <path
          d="M20 15.2V24.8M15.2 20H24.8"
          stroke={inverted ? '#FFFFFF' : '#0F172A'}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="25.2" cy="14.8" r="1.3" fill={inverted ? '#34D399' : '#059669'} />
      </svg>
      {showWordmark && (
        <span
          className={`font-display font-bold tracking-tight ${
            size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg'
          } ${inverted ? 'text-white' : 'text-slate-900 dark:text-white'}`}
        >
          Medi<span className={inverted ? 'text-emerald-300' : 'text-emerald-600 dark:text-emerald-400'}>Vault</span>
        </span>
      )}
    </span>
  );
};
