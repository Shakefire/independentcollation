import { PageHeader } from "@/components/layout/page-header";

export function UnavailablePanel({
  title,
  description,
  reason,
}: {
  title: string;
  description: string;
  reason: string;
}) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <div className="max-w-2xl border border-line bg-[#fafafa] px-5 py-6">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">
          Backend not available
        </p>
        <p className="mt-3 text-sm leading-6 text-ink">{reason}</p>
        <p className="mt-3 text-sm text-muted">
          This screen remains visible so navigation stays intact. No mock operational data is shown.
        </p>
      </div>
    </div>
  );
}
