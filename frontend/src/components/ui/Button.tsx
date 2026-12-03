import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: [
    'ui-btn-primary text-white border border-transparent',
    'focus-visible:ring-2 focus-visible:ring-passbook focus-visible:ring-offset-2',
  ].join(' '),

  secondary: [
    'bg-white text-passbook border border-passbook/40 shadow-sm',
    'hover:bg-passbook-pale hover:border-passbook',
    'focus-visible:ring-2 focus-visible:ring-passbook focus-visible:ring-offset-2',
  ].join(' '),

  ghost: [
    'bg-transparent text-ink border border-transparent',
    'hover:bg-[#EAEBE3]',
    'focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2',
  ].join(' '),

  danger: [
    'bg-margin text-white border border-margin shadow-sm',
    'hover:bg-[#8E2A23] hover:border-[#8E2A23]',
    'focus-visible:ring-2 focus-visible:ring-margin focus-visible:ring-offset-2',
  ].join(' '),
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-lg',
  md: 'px-4 py-[9px] text-[13px] gap-2 rounded-xl',
  lg: 'px-5 py-3 text-sm gap-2.5 rounded-xl',
};

function Spinner({ size }: { size: ButtonSize }) {
  const dim = size === 'sm' ? 'w-3 h-3' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';
  return (
    <svg
      className={`${dim} animate-spin`}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  );
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled = false,
      children,
      className = '',
      onClick,
      type = 'button',
      ...rest
    },
    ref,
  ) => {
    const isDisabled = disabled || loading;

    function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
      if (isDisabled) {
        e.preventDefault();
        return;
      }
      onClick?.(e);
    }

    return (
      <button
        ref={ref}
        type={type}
        aria-disabled={isDisabled}
        disabled={isDisabled}
        onClick={handleClick}
        className={[
          'inline-flex items-center justify-center font-medium transition-colors duration-150 outline-none',
          'ui-btn disabled:opacity-50 disabled:cursor-not-allowed',
          variantClasses[variant],
          sizeClasses[size],
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      >
        {loading ? <Spinner size={size} /> : children}
      </button>
    );
  },
);

Button.displayName = 'Button';

export default Button;
