import Link from "next/link";
import { AlertCircleIcon } from "@/components/icons/lucide-public";

export function EmptyState({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-start gap-4 px-6 py-16">
      <AlertCircleIcon size={28} className="text-pine" />
      <h1 className="font-serif text-3xl tracking-tight text-ink">{title}</h1>
      <p className="text-base leading-7 text-muted">{description}</p>
      {actionHref && actionLabel ? (
        <Link
          href={actionHref}
          className="inline-flex min-h-11 items-center rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-[#183c2e]"
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
