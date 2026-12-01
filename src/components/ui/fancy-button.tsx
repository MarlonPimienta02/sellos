import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Button as BaseButton } from '@base-ui/react/button';
import { cn } from '@/lib/utils';

const fancyButtonVariants = cva(
  "relative inline-flex cursor-pointer items-center justify-center whitespace-nowrap text-sm font-medium transition-[color,background-color,--tw-gradient-from,--tw-gradient-via,--tw-gradient-to,transform,scale,opacity,outline-width,outline-offset,outline-color] outline-0 outline-offset-0 outline-transparent disabled:pointer-events-none disabled:opacity-60 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 rounded-lg active:scale-[0.98] focus-visible:outline-[#2F6BFF]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid",
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-b from-[#2F6BFF] to-[#5A4CF5] hover:brightness-110 text-white ring-1 ring-white/15 shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),0_4px_16px_rgba(47,107,255,0.28)]',
        obsidian:
          'bg-[oklch(0.24_0_0)] hover:bg-[oklch(0.29_0_0)] text-white ring-1 ring-white/12 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_1px_3px_rgba(0,0,0,0.4)]',
        custom:
          'shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_2px_8px_rgba(0,0,0,0.25),inset_0_-1px_1px_rgba(0,0,0,0.15)] text-white ring-1 hover:opacity-90',
      },
      size: {
        default: 'h-10 sm:h-9 px-3.5 py-2 gap-1.5',
        xs: 'h-8 sm:h-7 px-2.5 py-1.5 gap-1 text-xs rounded-md',
        sm: 'h-9 sm:h-8 px-3 py-1.5 gap-1 text-xs',
        lg: 'h-11 sm:h-10 px-4 py-2.5 gap-1.5',
        icon: 'size-10 sm:size-9',
        icon_xs: 'size-8 sm:size-7 rounded-md',
        icon_sm: 'size-9 sm:size-8',
        icon_lg: 'size-11 sm:size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

type FancyButtonProps = BaseButton.Props &
  VariantProps<typeof fancyButtonVariants> & {
    color?: string;
    leftSection?: React.ReactNode;
    rightSection?: React.ReactNode;
  };

export const FancyButton = ({
  children,
  size,
  variant: variantProp,
  color,
  leftSection,
  rightSection,
  className,
  style,
  ...props
}: FancyButtonProps) => {
  const variant = color ? 'custom' : variantProp ?? 'default';

  let dynamicClasses = '';
  let dynamicStyle: React.CSSProperties = {};

  if (color && variant === 'custom') {
    dynamicStyle = {
      '--btn-from': `color-mix(in oklch, ${color}, black 0%)`,
      '--btn-to': `color-mix(in oklch, ${color}, black 14%)`,
      '--btn-ring': `color-mix(in oklch, ${color}, black 14%)`,
      backgroundColor: color,
    } as React.CSSProperties;

    dynamicClasses =
      'bg-gradient-to-b from-[var(--btn-from)] to-[var(--btn-to)] ring-[var(--btn-ring)]';
  }

  return (
    <BaseButton
      data-slot="fancy-button"
      data-size={size}
      data-variant={variant}
      className={cn(fancyButtonVariants({ variant, size }), dynamicClasses, className)}
      style={{
        ...dynamicStyle,
        ...style,
      }}
      {...props}
    >
      {leftSection}
      <span className="px-0.5 inline-flex items-center gap-1.5">{children}</span>
      {rightSection}
    </BaseButton>
  );
};

export default FancyButton;
