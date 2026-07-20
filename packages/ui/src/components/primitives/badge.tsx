import { type VariantProps, cva } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-caption font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-accent-primary focus:ring-offset-2',
  {
    variants: {
      variant: {
        // Soft tinted chips — calm, legible, AA contrast on light surfaces.
        default: 'bg-surface-muted text-text-secondary',
        lead: 'bg-accent-secondary-subtle text-accent-secondary',
        strong: 'bg-gradient-primary text-white shadow-glow-primary',
        medium: 'bg-amber-50 text-amber-700',
        low: 'bg-red-50 text-accent-danger',
        updated: 'bg-accent-primary-subtle text-accent-primary animate-pulse',
        verified: 'bg-accent-primary-subtle text-accent-primary',
        pending: 'bg-surface-muted text-text-secondary',
        completed: 'bg-emerald-50 text-accent-success',
        error: 'bg-red-50 text-accent-danger',
        outline: 'border border-border-strong text-text-secondary',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
