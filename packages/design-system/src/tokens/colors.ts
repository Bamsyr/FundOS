/**
 * FundOS Design System – Color Tokens
 * Direction: "Glass Aurora" — light futurism, calm & professional, AA-legible.
 * Signature gradient: teal (#0EA5A4) → violet (#7C5CFC).
 */
export const colors = {
  // Surfaces — light, airy "brume" base. Glass surfaces use rgba in utilities.
  surface: {
    app: '#F7F9FC', // page background mist
    default: '#FFFFFF',
    elevated: '#FFFFFF',
    muted: '#EEF2F8',
  },
  border: {
    default: '#E3E8F0',
    strong: '#CDD5E3',
  },
  text: {
    primary: '#0B1220', // near-black ink, high contrast
    secondary: '#5B6678',
    tertiary: '#99A2B2',
  },
  // Accents — teal primary + violet secondary form the aurora gradient.
  accent: {
    primary: '#0EA5A4',
    'primary-hover': '#0C8E8D',
    'primary-subtle': '#E5F7F6',
    secondary: '#7C5CFC',
    'secondary-hover': '#6A48F0',
    'secondary-subtle': '#EEE9FF',
    info: '#3B82F6',
    success: '#10B981',
    warning: '#F59E0B',
    danger: '#EF4444',
    lavender: '#7C5CFC',
  },
  // Raw gradient stops (consumed by Tailwind backgroundImage tokens).
  gradient: {
    from: '#0EA5A4',
    via: '#3AA8C9',
    to: '#7C5CFC',
  },
} as const;

export type ColorToken = typeof colors;
