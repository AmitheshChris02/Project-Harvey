import React, { forwardRef, useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  passwordToggle?: boolean;
  /**
   * `boxed` is the default field used inside the product.
   * `ruled` sits on a bare line, like a field on a printed bank form.
   */
  variant?: "boxed" | "ruled";
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      hint,
      type = "text",
      passwordToggle = false,
      variant = "boxed",
      id: idProp,
      className = "",
      ...rest
    },
    ref
  ) => {
    const generatedId = useId();
    const id = idProp ?? generatedId;

    const [showPassword, setShowPassword] = useState(false);

    const isPassword = type === "password" && passwordToggle;
    const resolvedType = isPassword ? (showPassword ? "text" : "password") : type;

    const ruled = variant === "ruled";

    const fieldClasses = ruled
      ? [
          "w-full rounded-none border-0 border-b border-rule-strong bg-transparent px-0 py-2 text-[14px] text-ink",
          "placeholder:text-[#A9B0A2] outline-none transition",
          "focus:border-passbook focus:shadow-[0_1px_0_0_#16453A]",
          error ? "border-margin" : "",
        ]
      : [
          "w-full rounded-[2px] border bg-white px-3 py-2.5 text-sm text-ink",
          "placeholder:text-slate-400 outline-none transition",
          "focus:ring-2 focus:ring-passbook/20 focus:border-passbook",
          error
            ? "border-margin focus:ring-margin/20 focus:border-margin"
            : "border-rule-strong hover:border-slate-400",
        ];

    return (
      <div className={ruled ? "flex flex-col gap-1.5" : "flex flex-col gap-1"}>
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
            ref={ref}
            id={id}
            type={resolvedType}
            aria-invalid={!!error}
            aria-describedby={
              [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
                .filter(Boolean)
                .join(" ") || undefined
            }
            className={[...fieldClasses, isPassword ? "pr-10" : "", className]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />

          {isPassword && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 transition"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          )}
        </div>

        {hint && !error && (
          <p id={`${id}-hint`} className="text-xs text-slate-500">
            {hint}
          </p>
        )}

        {error && (
          <p id={`${id}-error`} role="alert" className="text-xs text-margin">
            {error}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";

export default Input;
