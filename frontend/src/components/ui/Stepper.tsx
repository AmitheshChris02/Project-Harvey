import React from 'react';
import { Check } from 'lucide-react';

export interface StepDef {
  id: string;
  label: string;
}

export interface StepperProps {
  steps: StepDef[];
  currentIndex: number;
}

export function Stepper({ steps, currentIndex }: StepperProps) {
  return (
    <nav aria-label="Progress" className="w-full">
      <ol className="flex items-center w-full">
        {steps.map((step, index) => {
          const isCompleted = index < currentIndex;
          const isActive = index === currentIndex;
          const isLast = index === steps.length - 1;

          return (
            <li
              key={step.id}
              className={`flex items-center ${isLast ? 'flex-none' : 'flex-1'}`}
            >
              {/* Step indicator */}
              <div className="flex flex-col items-center">
                {isCompleted ? (
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-passbook shadow-[0_4px_12px_-4px_rgba(22,69,58,0.6)]">
                    <Check className="w-4 h-4 text-white" aria-hidden="true" />
                  </div>
                ) : isActive ? (
                  <div
                    aria-current="step"
                    className="ui-step-active flex items-center justify-center w-8 h-8 rounded-full"
                  >
                    <span className="text-xs font-bold text-[#0b1f18]">{index + 1}</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center w-8 h-8 rounded-full border-2 border-slate-300 bg-white">
                    <span className="text-xs font-medium text-slate-500">{index + 1}</span>
                  </div>
                )}
                <span
                  className={[
                    'mt-2 text-xs font-medium text-center max-w-[80px] leading-tight',
                    isCompleted
                      ? 'text-passbook'
                      : isActive
                        ? 'text-ink font-semibold'
                        : 'text-slate-400',
                  ].join(' ')}
                >
                  {step.label}
                </span>
              </div>

              {/* Connector line */}
              {!isLast && (
                <div
                  className={[
                    'flex-1 h-0.5 mx-2 mt-[-20px]',
                    isCompleted ? 'bg-gradient-to-r from-passbook to-[#c99a3f]' : 'bg-slate-200',
                  ].join(' ')}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default Stepper;
