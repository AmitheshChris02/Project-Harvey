import React, { useRef } from 'react';
import { User, Building2, LucideIcon } from 'lucide-react';

export type AccountType = 'individual' | 'organization';

export interface AccountTypeSelectorProps {
  value: AccountType | null;
  onChange: (type: AccountType) => void;
}

interface CardOption {
  type: AccountType;
  label: string;
  Icon: LucideIcon;
  description: string;
}

const OPTIONS: CardOption[] = [
  {
    type: 'individual',
    label: 'Individual',
    Icon: User,
    description: 'Sign up as a retail investor',
  },
  {
    type: 'organization',
    label: 'Organization',
    Icon: Building2,
    description:
      'Sign up as a business entity',
  },
];

export const AccountTypeSelector: React.FC<AccountTypeSelectorProps> = ({
  value,
  onChange,
}) => {
  const cardRefs = useRef<Array<HTMLDivElement | null>>([null, null]);

  function handleKeyDown(
    e: React.KeyboardEvent<HTMLDivElement>,
    currentIndex: number,
  ) {
    const isForward =
      e.key === 'ArrowRight' || e.key === 'ArrowDown';
    const isBackward =
      e.key === 'ArrowLeft' || e.key === 'ArrowUp';

    if (!isForward && !isBackward) return;

    e.preventDefault();

    const nextIndex = isForward
      ? (currentIndex + 1) % OPTIONS.length
      : (currentIndex - 1 + OPTIONS.length) % OPTIONS.length;

    onChange(OPTIONS[nextIndex].type);
    cardRefs.current[nextIndex]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Account type"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
    >
      {OPTIONS.map(({ type, label, Icon, description }, index) => {
        const isSelected = value === type;

        return (
          <div
            key={type}
            ref={(el) => {
              cardRefs.current[index] = el;
            }}
            role="radio"
            aria-checked={isSelected}
            tabIndex={
              // roving tabindex: selected card (or first card if nothing selected) is reachable
              isSelected || (value === null && index === 0) ? 0 : -1
            }
            onClick={() => onChange(type)}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                onChange(type);
              } else {
                handleKeyDown(e, index);
              }
            }}
            className={[
              // base layout
              'flex flex-col items-center gap-4 rounded-xl border-2 p-6 cursor-pointer',
              'transition-colors duration-150 outline-none',
              'focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-teal',
              // selected vs unselected state
              isSelected
                ? 'border-teal bg-teal/5'
                : 'border-slate-200 bg-white hover:border-teal/50 hover:bg-slate-50',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {/* Icon circle */}
            <div
              className={[
                'flex h-14 w-14 items-center justify-center rounded-full',
                isSelected
                  ? 'bg-teal/10 text-teal'
                  : 'bg-slate-100 text-slate-500',
              ].join(' ')}
              aria-hidden="true"
            >
              <Icon size={28} strokeWidth={1.75} />
            </div>

            {/* Text block */}
            <div className="text-center">
              <p
                className={[
                  'text-base font-semibold',
                  isSelected ? 'text-teal' : 'text-navy',
                ].join(' ')}
              >
                {label}
              </p>
              <p className="mt-1 text-sm leading-snug text-slate-500">
                {description}
              </p>
            </div>

            {/* Selection indicator dot */}
            <span
              className={[
                'mt-auto h-4 w-4 rounded-full border-2 transition-colors duration-150',
                isSelected
                  ? 'border-teal bg-teal'
                  : 'border-slate-300 bg-white',
              ].join(' ')}
              aria-hidden="true"
            />
          </div>
        );
      })}
    </div>
  );
};

export default AccountTypeSelector;
