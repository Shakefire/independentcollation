import { EmptyState } from "@/components/ui/empty-state";

export default function NoResultsFoundPage() {
  return (
    <EmptyState
      title="No results found"
      description="No matching published results were found for your selection. Check the election and contest, or return to the homepage to browse published elections."
      actionHref="/"
      actionLabel="Back to homepage"
    />
  );
}
