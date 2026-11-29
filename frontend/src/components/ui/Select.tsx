import React, { forwardRef, useId } from "react";

interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: SelectOption[];
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, options, id: idProp, className = "", ...rest }, ref) => {
    const generatedId = useId();
    const id = idProp ?? generatedId;

    return (
      <div className="flex flex-col gap-1">
        {label && (
          <label
            htmlFor={id}
            className="text-[11.5px] font-medium text-slate-500 select-none"
          >
            {label}
          </label>
        )}

        <select
          ref={ref}
          id={id}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          className={[
            "w-full rounded-[2px] border bg-white px-3 py-2.5 text-sm text-ink",
            "outline-none transition appearance-none cursor-pointer",
            "focus:ring-2 focus:ring-passbook/20 focus:border-passbook",
            error
              ? "border-margin focus:ring-margin/20 focus:border-margin"
              : "border-rule-strong hover:border-slate-400",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          {...rest}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {error && (
          <p id={`${id}-error`} role="alert" className="text-xs text-margin">
            {error}
          </p>
        )}
      </div>
    );
  }
);

Select.displayName = "Select";

export default Select;
