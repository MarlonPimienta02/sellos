import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0E0E0E] disabled:pointer-events-none disabled:opacity-50 shrink-0 cursor-pointer active:scale-[0.98]',
  {
    variants: {
      variant: {
        default:
          'bg-[#1D1D1D] text-white border border-white/10 hover:bg-[#262629] hover:border-white/20',
        accent:
          'bg-gradient-to-b from-[#2F6BFF] to-[#5A4CF5] text-white hover:brightness-110 ring-1 ring-white/15 shadow-[inset_0_1px_1px_rgba(255,255,255,0.24),0_2px_12px_rgba(47,107,255,0.28)]',
        destructive:
          'bg-[#3B1645] text-[#E9D5FF] border border-[#7C48F0]/40 hover:bg-[#4C1D59]',
        outline:
          'border border-white/10 bg-[#151515] text-white hover:bg-[#1D1D1D] hover:border-white/20',
        secondary:
          'bg-[#1D1D1D] text-[#E5E7EB] hover:bg-[#27272A]',
        ghost: 'text-[#8C8C8C] hover:bg-white/[0.06] hover:text-white',
        link: 'text-[#7AA2FF] underline-offset-4 hover:underline hover:text-white',
      },
      size: {
        default: 'min-h-[40px] px-4 py-2',
        sm: 'min-h-[36px] rounded-md px-3 text-xs',
        lg: 'min-h-[44px] rounded-lg px-6 text-sm',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { buttonVariants };
