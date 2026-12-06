"use client";

import { useId, useState, type InputHTMLAttributes } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
  showPasswordToggle?: boolean;
};

export function Input({
  label,
  error,
  hint,
  showPasswordToggle = false,
  className = "",
  type = "text",
  id,
  ...props
}: Props) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
  const resolvedType = showPasswordToggle ? (visible ? "text" : "password") : type;
  const describedBy = [error ? `${inputId}-error` : null, hint ? `${inputId}-hint` : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-semibold text-ink" htmlFor={inputId}>
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          type={resolvedType}
          className={`min-h-11 w-full rounded border bg-white px-3 text-[15px] outline-none transition-colors placeholder:text-muted focus:border-pine ${
            error ? "border-danger" : "border-line"
          } ${showPasswordToggle ? "pr-12" : ""} ${className}`}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy || undefined}
          {...props}
        />
        {showPasswordToggle ? (
          <button
            type="button"
            className="absolute inset-y-0 right-0 inline-flex min-w-11 items-center justify-center px-3 text-sm text-muted hover:text-ink"
            onClick={() => setVisible((value) => !value)}
            aria-label={visible ? "Hide password" : "Show password"}
          >
            {visible ? "Hide" : "Show"}
          </button>
        ) : null}
      </div>
      {hint && !error ? (
        <p id={`${inputId}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${inputId}-error`} className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
