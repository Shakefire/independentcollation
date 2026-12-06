"use client";

import { useId } from "react";

export function SearchInput({
  label = "Search",
  value,
  onChange,
  placeholder,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="flex min-w-[12rem] flex-1 flex-col gap-1.5">
      <label className="text-sm font-semibold text-ink" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="min-h-11 w-full rounded border border-line bg-white px-3 text-[15px] outline-none placeholder:text-muted focus:border-pine"
      />
    </div>
  );
}
