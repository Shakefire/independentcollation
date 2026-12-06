import { EmptyState } from "@/components/ui/empty-state";

export default function ResultsUnavailablePage() {
  return (
    <EmptyState
      title="Results not available"
      description="Published results are not available for this election or contest. When an official release is approved, it will appear here."
      actionHref="/"
      actionLabel="Back to homepage"
    />
  );
}
