import React from 'react';
import { Check, X, Clock } from 'lucide-react';

export type TimelineStatus = 'pending' | 'in_progress' | 'waiting' | 'complete' | 'failed';

export interface TimelineEvent {
  id: string;
  title: string;
  description?: string;
  timestamp?: string;
  status: TimelineStatus;
}

export interface TimelineProps {
  events: TimelineEvent[];
}

function StatusIcon({ status }: { status: TimelineStatus }) {
  switch (status) {
    case 'complete':
      return (
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-green-100">
          <Check className="w-4 h-4 text-green-600" aria-hidden="true" />
        </div>
      );
    case 'failed':
      return (
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-red-100">
          <X className="w-4 h-4 text-red-600" aria-hidden="true" />
        </div>
      );
    case 'in_progress':
      return (
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-blue-100">
          <svg
            className="w-4 h-4 text-blue-600 animate-spin"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        </div>
      );
    case 'waiting':
      return (
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-amber-100">
          <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" />
        </div>
      );
    case 'pending':
    default:
      return (
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-slate-200">
          <div className="w-2 h-2 rounded-full bg-slate-400" aria-hidden="true" />
        </div>
      );
  }
}

function statusLabel(status: TimelineStatus): string {
  switch (status) {
    case 'complete':
      return 'Complete';
    case 'failed':
      return 'Failed';
    case 'in_progress':
      return 'In progress';
    case 'waiting':
      return 'Waiting';
    case 'pending':
      return 'Pending';
  }
}

export function Timeline({ events }: TimelineProps) {
  return (
    <ol className="relative" aria-label="Timeline">
      {events.map((event, index) => {
        const isLast = index === events.length - 1;

        return (
          <li key={event.id} className="flex gap-4">
            {/* Icon column */}
            <div className="flex flex-col items-center">
              <StatusIcon status={event.status} />
              {!isLast && (
                <div
                  className={[
                    'w-0.5 flex-1 my-1 min-h-[24px]',
                    event.status === 'complete' ? 'bg-green-300' : 'bg-slate-200',
                  ].join(' ')}
                  aria-hidden="true"
                />
              )}
            </div>

            {/* Content column */}
            <div className={`pb-6 flex-1 min-w-0 ${isLast ? 'pb-0' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <p
                  className={[
                    'text-sm font-semibold leading-tight',
                    event.status === 'failed'
                      ? 'text-red-700'
                      : event.status === 'complete'
                        ? 'text-green-700'
                        : 'text-slate-800',
                  ].join(' ')}
                >
                  {event.title}
                </p>
                <span
                  className="text-xs text-slate-400 shrink-0"
                  aria-label={`Status: ${statusLabel(event.status)}`}
                >
                  {event.status === 'complete' && event.timestamp
                    ? event.timestamp
                    : statusLabel(event.status)}
                </span>
              </div>

              {event.description && (
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  {event.description}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default Timeline;
