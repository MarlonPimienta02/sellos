import * as React from 'react';
import { cn } from '@/lib/utils';

export const FieldGroup: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => <div className={cn('flex flex-col gap-4', className)} {...props} />;

export const Field: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => <div className={cn('flex flex-col gap-1.5', className)} {...props} />;

export const FieldLabel: React.FC<React.LabelHTMLAttributes<HTMLLabelElement>> = ({
  className,
  ...props
}) => (
  <label
    className={cn('text-xs font-medium text-[#B8B8C2] leading-none', className)}
    {...props}
  />
);
