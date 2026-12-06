export function SystemMark({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex h-9 w-9 items-center justify-center rounded bg-pine-soft text-sm font-bold text-pine ${className}`}
      aria-hidden="true"
    >
      <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-pine text-white">I</span>
    </span>
  );
}
