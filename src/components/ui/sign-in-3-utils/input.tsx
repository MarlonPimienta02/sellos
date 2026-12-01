import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn(
      'flex h-10 w-full rounded-lg border border-white/10 bg-[#151515] px-3.5 py-2 text-sm text-white placeholder:text-[#6E6E6E] focus-visible:outline-none focus-visible:border-[#2F6BFF] focus-visible:ring-2 focus-visible:ring-[#2F6BFF]/30 disabled:cursor-not-allowed disabled:opacity-50 transition-colors',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';
