'use client';

import { Button, type buttonVariants } from '@seawatts/ui/button';
import type { VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { captureBrowserEvent } from '../browser-event';

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  };

export interface MetricButtonProps extends Omit<ButtonProps, 'onClick'> {
  /** Which control this is, a fixed name: `usage_card_upgrade_clicked`. */
  metric: string;
  /** Where on the page it is, a fixed name. */
  location?: string;
  /** Optional children to render */
  children: React.ReactNode;
  /** Optional className for styling */
  className?: string;
  /** Optional onClick handler */
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * A Button component that automatically records an event when clicked.
 * Wraps the shadcn Button with analytics capabilities.
 */
export const MetricButton = ({
  metric,
  location,
  children,
  className,
  onClick,
  ...buttonProps
}: MetricButtonProps) => {
  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    captureBrowserEvent('control_clicked', { control: metric, location });

    // Call the original onClick handler if provided
    if (onClick) {
      onClick(event);
    }
  };

  return (
    <Button className={className} onClick={handleClick} {...buttonProps}>
      {children}
    </Button>
  );
};

MetricButton.displayName = 'MetricButton';
