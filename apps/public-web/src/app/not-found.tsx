import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      description="The page you requested is not available. Return to the public results homepage to continue browsing."
      actionHref="/"
      actionLabel="Back to homepage"
    />
  );
}
