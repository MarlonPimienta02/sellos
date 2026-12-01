import * as React from 'react';
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Checkbox: React.FC<BaseCheckbox.Root.Props> = ({ className, ...props }) => (
  <BaseCheckbox.Root
    className={cn(
      'peer flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-white/20 bg-[#151515] text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF]/70 data-[checked]:border-[#2F6BFF] data-[checked]:bg-[#2F6BFF] cursor-pointer',
      className
    )}
    {...props}
  >
    <BaseCheckbox.Indicator className="flex items-center justify-center text-current">
      <Check className="size-3 stroke-[2.5]" />
    </BaseCheckbox.Indicator>
  </BaseCheckbox.Root>
);
