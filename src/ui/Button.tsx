import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from './Icon';

const VARIANTS = {
  /** The one main action of a screen. Never two at once, and never in a dialog. */
  main: 'bg-copper text-white shadow-sm hover:bg-copper-dark',
  primary: 'bg-brand text-white hover:bg-brand-dark',
  secondary: 'border border-stone-300 bg-white text-brand hover:border-field hover:bg-paper',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  quiet: 'text-stone-700 hover:bg-stone-200/70 hover:text-stone-950',
  onDark: 'text-white hover:bg-white/15',
  quietDanger: 'text-red-700 hover:bg-red-50',
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  icon?: IconName;
}

export function Button({
  variant = 'secondary',
  icon,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
