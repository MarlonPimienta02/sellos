import * as React from 'react';
import { Button as BaseButton } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const signInButtonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF]/70 disabled:pointer-events-none disabled:opacity-50 shrink-0 cursor-pointer active:scale-[0.98]',
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-b from-[#2F6BFF] to-[#5A4CF5] text-white hover:brightness-110 shadow-[0_2px_12px_rgba(47,107,255,0.28)]',
        outline:
          'border border-white/10 bg-[#151515] text-white hover:bg-[#1D1D1D] hover:border-white/20',
        ghost: 'text-[#8C8C8C] hover:bg-white/5 hover:text-white',
        link: 'text-[#7AA2FF] underline-offset-4 hover:underline hover:text-white',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 rounded-md px-3 text-xs',
        lg: 'h-11 rounded-lg px-5 text-sm',
        icon: 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export type SignInButtonProps = BaseButton.Props & VariantProps<typeof signInButtonVariants>;

export const Button: React.FC<SignInButtonProps> = ({
  className,
  variant,
  size,
  ...props
}) => (
  <BaseButton
    className={cn(signInButtonVariants({ variant, size }), className)}
    {...props}
  />
);
