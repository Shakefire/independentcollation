"use client";

import { useId, useState } from "react";

export function FileUpload({
  label,
  hint = "PNG or JPG up to 2 MB",
  accept = "image/png,image/jpeg",
  onChange,
  onFileChange,
}: {
  label: string;
  hint?: string;
  accept?: string;
  onChange?: (fileName: string | null) => void;
  onFileChange?: (file: File | null) => void;
}) {
  const id = useId();
  const [fileName, setFileName] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-semibold text-ink" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="file"
        accept={accept}
        className="min-h-11 w-full rounded border border-line bg-white px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-pine-soft file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-pine"
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          const next = file?.name ?? null;
          setFileName(next);
          onChange?.(next);
          onFileChange?.(file);
        }}
      />
      <p className="text-sm text-muted">{fileName ? `Selected: ${fileName}` : hint}</p>
    </div>
  );
}
