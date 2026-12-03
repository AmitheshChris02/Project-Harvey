import React, { useState, useRef, useEffect, useId } from 'react';

export interface OrgComboboxProps {
  label?: string;
  value: string;
  onChange: (name: string) => void;
  options: string[];
  error?: string;
  placeholder?: string;
}

/**
 * Returns a fuzzy match score for `option` against `query`, or `null` if
 * `option` does not contain all characters of `query` as a subsequence.
 *
 * Score = consecutiveBonus + wordBoundaryBonus:
 *   +2 for each matched character that immediately follows the previous match
 *   +1 for each matched character at a word boundary (position 0 or preceded by space/hyphen)
 */
export function scoreFuzzy(query: string, option: string): number | null {
  const q = query.toLowerCase();
  const opt = option.toLowerCase();

  if (q.length === 0) return 0;

  let score = 0;
  let optIdx = 0;
  let prevMatchIdx = -2; // start far back so first char never gets consecutive bonus

  for (let qi = 0; qi < q.length; qi++) {
    const ch = q[qi];
    // Find next occurrence of ch in opt starting at optIdx
    const found = opt.indexOf(ch, optIdx);
    if (found === -1) return null; // not a subsequence

    // Consecutive bonus: this match immediately follows the previous
    if (found === prevMatchIdx + 1) {
      score += 2;
    }

    // Word-boundary bonus: at position 0 or preceded by space or hyphen
    if (found === 0 || opt[found - 1] === ' ' || opt[found - 1] === '-') {
      score += 1;
    }

    prevMatchIdx = found;
    optIdx = found + 1;
  }

  return score;
}

/**
 * Filter and rank options by fuzzy match against `query`.
 * Empty query → first 8 options (unfiltered).
 * Non-empty query → subsequence matches sorted descending by score, top 8.
 */
function getFilteredOptions(query: string, options: string[]): string[] {
  if (!query) {
    return options.slice(0, 8);
  }

  const scored: Array<{ option: string; score: number }> = [];
  for (const option of options) {
    const score = scoreFuzzy(query, option);
    if (score !== null) {
      scored.push({ option, score });
    }
  }

  // Sort descending by score (stable: ties keep original order because
  // Array.sort is stable in V8/modern environments)
  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, 8).map((s) => s.option);
}

export function OrgCombobox({
  label,
  value,
  onChange,
  options,
  error,
  placeholder = 'Search…',
}: OrgComboboxProps) {
  const id = useId();
  const listId = `${id}-list`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const filtered = getFilteredOptions(query, options);

  // Close dropdown on outside mousedown
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Keep highlighted index in bounds when filtered list changes
  useEffect(() => {
    setHighlighted(0);
  }, [query]);

  const selectItem = (item: string) => {
    onChange(item);
    setQuery('');
    setOpen(false);
    setHighlighted(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        setOpen(true);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlighted((h) => (h + 1) % (filtered.length || 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlighted((h) =>
          h === 0 ? Math.max(filtered.length - 1, 0) : h - 1
        );
        break;
      case 'Enter':
      case 'Tab':
        if (filtered[highlighted] !== undefined) {
          e.preventDefault();
          selectItem(filtered[highlighted]);
        }
        break;
      case 'Escape':
        setOpen(false);
        break;
    }
  };

  const inputClasses = [
    'w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-ink',
    'placeholder:text-slate-400 outline-none transition',
    'focus:ring-4 focus:ring-passbook/10 focus:border-passbook',
    error
      ? 'border-margin focus:ring-margin/20 focus:border-margin'
      : 'border-rule-strong hover:border-slate-400',
  ].join(' ');

  return (
    <div ref={containerRef} className="flex flex-col gap-1">
      {label && (
        <label
          htmlFor={id}
          className="text-[11.5px] font-medium text-slate-500 select-none"
        >
          {label}
        </label>
      )}

      <div className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && filtered[highlighted] !== undefined
              ? `${listId}-${highlighted}`
              : undefined
          }
          value={query || (open ? '' : value)}
          placeholder={open ? placeholder : value || placeholder}
          className={inputClasses}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />

        {open && filtered.length > 0 && (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-50 mt-1 w-full bg-white shadow-lg rounded-xl max-h-48 overflow-y-auto border border-rule-strong"
          >
            {filtered.map((opt, i) => (
              <li
                key={opt}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === highlighted}
                className={[
                  'px-3.5 py-2 text-sm cursor-pointer',
                  i === highlighted
                    ? 'bg-teal-50 text-teal-800'
                    : 'hover:bg-slate-50',
                ].join(' ')}
                onMouseDown={(e) => {
                  // Prevent input blur before we process the click
                  e.preventDefault();
                  selectItem(opt);
                }}
                onMouseEnter={() => setHighlighted(i)}
              >
                {opt}
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-margin">
          {error}
        </p>
      )}
    </div>
  );
}

export default OrgCombobox;
