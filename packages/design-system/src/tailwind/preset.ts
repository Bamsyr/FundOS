/**
 * FundOS Tailwind Preset
 * Source of truth: FRONTEND_DESIGN_SYSTEM.md
 *
 * Usage in apps/web/tailwind.config.ts:
 *   import fundosPreset from '@fundos/design-system/tailwind/preset'
 *   export default { presets: [fundosPreset], content: [...] }
 */
import type { Config } from 'tailwindcss';
import { fundosPreset } from '../themes/tailwind.preset';

const preset: Partial<Config> = fundosPreset;

export default preset;
