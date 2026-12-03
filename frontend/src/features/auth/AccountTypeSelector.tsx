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
              'flex flex-col items-start gap-3 rounded-[2px] border p-5 cursor-pointer',
              'transition-colors duration-150 outline-none',
              'focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-passbook',
              // selected vs unselected state
              isSelected
                ? 'border-passbook bg-passbook-pale'
                : 'border-rule bg-white hover:border-slate-400',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {/* Icon tile */}
            <div
              className={[
                'flex h-10 w-10 items-center justify-center rounded-[2px] border',
                isSelected
                  ? 'border-passbook bg-white text-passbook'
                  : 'border-rule bg-paper text-slate-500',
              ].join(' ')}
              aria-hidden="true"
            >
              <Icon size={20} strokeWidth={1.75} />
            </div>

            {/* Text block */}
            <div>
              <p
                className={[
                  'text-[15px] font-semibold tracking-tight',
                  isSelected ? 'text-passbook' : 'text-ink',
                ].join(' ')}
              >
                {label}
              </p>
              <p className="mt-1 text-xs leading-snug text-slate-500">
                {description}
              </p>
            </div>

            {/* Selection indicator */}
            <span
              className={[
                'mt-auto h-3.5 w-3.5 rounded-[2px] border transition-colors duration-150',
                isSelected
                  ? 'border-passbook bg-passbook'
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
