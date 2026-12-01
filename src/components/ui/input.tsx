import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex min-h-[42px] w-full rounded-lg border border-white/10 bg-[#1A1A1E] px-3.5 py-2 text-sm text-white placeholder:text-[#6E6E6E] focus-visible:outline-none focus-visible:border-[#2F6BFF] focus-visible:ring-2 focus-visible:ring-[#2F6BFF]/30 disabled:cursor-not-allowed disabled:opacity-50 transition-colors',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';
