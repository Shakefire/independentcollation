"use client";

import { useId, type TextareaHTMLAttributes } from "react";

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  error?: string;
};

export function TextareaField({ label, error, className = "", id, ...props }: Props) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-semibold text-ink" htmlFor={fieldId}>
        {label}
      </label>
      <textarea
        id={fieldId}
        className={`min-h-28 w-full rounded border bg-white px-3 py-2 text-[15px] outline-none transition-colors placeholder:text-muted focus:border-pine ${
          error ? "border-danger" : "border-line"
        } ${className}`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        {...props}
      />
      {error ? (
        <p id={`${fieldId}-error`} className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
