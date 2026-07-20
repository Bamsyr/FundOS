/**
 * FundOS Design System – Shadow Tokens
 * Glass Aurora: soft, diffuse elevation + signature colored glows/halos.
 * Base ink: #0B1220 (text-primary).
 */
export const shadows = {
  none: 'none',
  subtle: '0px 1px 3px 0px rgba(11, 18, 32, 0.04)',
  small: '0px 4px 16px 0px rgba(11, 18, 32, 0.05)',
  medium: '0px 8px 30px 0px rgba(11, 18, 32, 0.08)',
  large: '0px 20px 50px -12px rgba(11, 18, 32, 0.12)',
  // Glass card: soft drop + inner top highlight for the "frosted" feel.
  glass: '0px 8px 32px 0px rgba(11, 18, 32, 0.08), inset 0px 1px 0px 0px rgba(255, 255, 255, 0.6)',
  // Signature colored halos.
  'glow-primary': '0px 8px 28px -6px rgba(14, 165, 164, 0.45)',
  'glow-violet': '0px 8px 28px -6px rgba(124, 92, 252, 0.45)',
} as const;
