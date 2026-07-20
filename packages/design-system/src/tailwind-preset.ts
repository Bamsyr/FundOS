import type { Config } from 'tailwindcss';
import { colors } from './tokens/colors';
import { motion } from './tokens/motion';
import { radius } from './tokens/radius';
import { shadows } from './tokens/shadows';
import { typography } from './tokens/typography';

/**
 * FundOS "Glass Aurora" theme — light futurism.
 * Wire into a Tailwind v3 config via `theme: fundosTheme`.
 */
export const fundosTheme = {
  extend: {
    colors: {
      surface: colors.surface,
      border: colors.border,
      text: colors.text,
      accent: colors.accent,
    },
    fontFamily: {
      display: [typography.fonts.display],
      body: [typography.fonts.body],
      mono: [typography.fonts.mono],
    },
    fontSize: {
      'display-xl': typography.sizes['display-xl'],
      'display-l': typography.sizes['display-l'],
      h1: typography.sizes.h1,
      h2: typography.sizes.h2,
      h3: typography.sizes.h3,
      h4: typography.sizes.h4,
      'body-l': typography.sizes['body-l'],
      body: typography.sizes.body,
      'body-s': typography.sizes['body-s'],
      caption: typography.sizes.caption,
      'numeric-kpi-xl': typography.sizes['numeric-kpi-xl'],
      'numeric-kpi-l': typography.sizes['numeric-kpi-l'],
    },
    borderRadius: {
      tight: radius.tight,
      small: radius.small,
      default: radius.default,
      large: radius.large,
      xl: radius.xl,
      full: radius.full,
    },
    boxShadow: {
      subtle: shadows.subtle,
      small: shadows.small,
      medium: shadows.medium,
      large: shadows.large,
      glass: shadows.glass,
      'glow-primary': shadows['glow-primary'],
      'glow-violet': shadows['glow-violet'],
    },
    // Signature aurora gradients.
    backgroundImage: {
      'gradient-primary': `linear-gradient(135deg, ${colors.gradient.from} 0%, ${colors.gradient.via} 50%, ${colors.gradient.to} 100%)`,
      'gradient-primary-soft': `linear-gradient(135deg, ${colors.accent['primary-subtle']} 0%, ${colors.accent['secondary-subtle']} 100%)`,
      // Ambient page background: two soft aurora blobs over the mist base.
      aurora: `radial-gradient(60% 50% at 15% 0%, rgba(14,165,164,0.10) 0%, rgba(14,165,164,0) 70%), radial-gradient(55% 45% at 100% 10%, rgba(124,92,252,0.10) 0%, rgba(124,92,252,0) 70%)`,
    },
    backdropBlur: {
      glass: '16px',
    },
    ringColor: {
      primary: colors.accent.primary,
    },
    transitionDuration: {
      fast: motion.durations.fast,
      normal: motion.durations.normal,
      slow: motion.durations.slow,
    },
    transitionTimingFunction: {
      momentum: motion.easings.momentum,
      spring: motion.easings.spring,
    },
    keyframes: {
      'aurora-shift': {
        '0%, 100%': { transform: 'translate3d(0,0,0) scale(1)' },
        '50%': { transform: 'translate3d(0,-12px,0) scale(1.05)' },
      },
      'fade-up': {
        '0%': { opacity: '0', transform: 'translateY(8px)' },
        '100%': { opacity: '1', transform: 'translateY(0)' },
      },
      shimmer: {
        '0%': { backgroundPosition: '-200% 0' },
        '100%': { backgroundPosition: '200% 0' },
      },
    },
    animation: {
      'aurora-shift': 'aurora-shift 12s ease-in-out infinite',
      'fade-up': 'fade-up 0.5s cubic-bezier(0.16, 1, 0.3, 1) both',
      shimmer: 'shimmer 2s linear infinite',
    },
  },
} satisfies Config['theme'];
