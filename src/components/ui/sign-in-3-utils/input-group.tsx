import * as React from 'react';
import { cn } from '@/lib/utils';

export const InputGroup: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => (
  <div
    className={cn(
      'relative flex items-center w-full rounded-lg border border-white/10 bg-[#151515] focus-within:border-[#2F6BFF] focus-within:ring-2 focus-within:ring-[#2F6BFF]/30 transition-colors',
      className
    )}
    {...props}
  />
);

export const InputGroupInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'flex-1 h-10 w-full bg-transparent px-3.5 py-2 text-sm text-white placeholder:text-[#6E6E6E] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
      className
    )}
    {...props}
  />
));
InputGroupInput.displayName = 'InputGroupInput';

export const InputGroupAddon: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { align?: 'inline-start' | 'inline-end' }
> = ({ className, align = 'inline-end', ...props }) => (
  <div
    className={cn(
      'flex items-center shrink-0',
      align === 'inline-end' ? 'pr-2' : 'pl-2',
      className
    )}
    {...props}
  />
);

export const InputGroupButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { size?: 'icon-xs' | 'sm' }
> = ({ className, size = 'icon-xs', ...props }) => (
  <button
    className={cn(
      'inline-flex items-center justify-center rounded-md text-[#8C8C8C] hover:text-white hover:bg-white/10 transition-colors cursor-pointer',
      size === 'icon-xs' ? 'size-7 [&>svg]:size-4' : 'px-2.5 py-1 text-xs',
      className
    )}
    {...props}
  />
);
