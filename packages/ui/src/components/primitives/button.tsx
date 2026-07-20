import { Slot } from '@radix-ui/react-slot';
import { type VariantProps, cva } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-default text-body font-semibold ring-offset-transparent transition-all duration-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        // Signature aurora gradient with a soft teal glow.
        primary:
          'bg-gradient-primary text-white shadow-glow-primary hover:brightness-110 hover:-translate-y-0.5 active:translate-y-0 active:brightness-95',
        secondary:
          'glass text-text-primary hover:shadow-medium hover:-translate-y-0.5 active:translate-y-0',
        outline:
          'border border-accent-primary bg-transparent text-accent-primary hover:bg-accent-primary-subtle active:scale-[0.98]',
        ghost: 'bg-transparent text-accent-primary hover:bg-accent-primary-subtle active:scale-[0.98]',
        destructive:
          'bg-accent-danger text-white hover:brightness-110 active:scale-[0.98]',
      },
      size: {
        sm: 'h-9 px-4 text-body-s',
        md: 'h-11 px-5 text-body',
        lg: 'h-[52px] px-7 text-body-l',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  isLoading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, isLoading, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={isLoading || props.disabled}
        {...props}
      >
        {isLoading ? (
          <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : null}
        {props.children}
      </Comp>
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
