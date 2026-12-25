import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResultsWorkspace } from "@/features/results/results-workspace";
import { EmptyState } from "@/components/ui/empty-state";
import {
  cleanElectionTitle,
  describePublicFailure,
  encodePublicLocation,
  fetchElectionDetail,
  isUnpublishedResultError,
} from "@/lib/public-api";
import { rethrowNextRedirect } from "@/lib/redirect";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ electionId: string }>;
}): Promise<Metadata> {
  const { electionId } = await params;
  try {
    const detail = await fetchElectionDetail(electionId);
    const title = cleanElectionTitle(detail.election.name);
    return {
      title: `${title} · Published results`,
      description: `Officially published results for ${title}.`,
    };
  } catch (error) {
    rethrowNextRedirect(error);
    return { title: "Published results" };
  }
}

export default async function ElectionResultsPage({
  params,
  searchParams,
}: {
  params: Promise<{ electionId: string }>;
  searchParams: Promise<{ contest?: string; loc?: string }>;
}) {
  const { electionId } = await params;
  const query = await searchParams;

  try {
    const detail = await fetchElectionDetail(electionId);
    if (detail.contests.length === 0) {
      redirect("/results/unavailable");
    }
    const contest =
      detail.contests.find((item) => item.id === query.contest) ?? detail.contests[0]!;
    const defaultLocObj = contest.defaultLocation ?? detail.election.summary?.defaultLocation;
    const defaultLoc = defaultLocObj ? encodePublicLocation(defaultLocObj) : "national";

    if (query.contest && contest.id !== query.contest) {
      redirect(`/results/${electionId}?contest=${contest.id}&loc=${query.loc ?? defaultLoc}`);
    }
    return (
      <ResultsWorkspace
        election={detail.election}
        contests={detail.contests}
        contestId={contest.id}
        loc={query.loc ?? defaultLoc}
      />
    );
  } catch (error) {
    rethrowNextRedirect(error);
    if (isUnpublishedResultError(error)) {
      redirect("/results/unavailable");
    }
    const failure = describePublicFailure(error);
    return (
      <EmptyState
        title={failure.title}
        description={failure.description}
        actionHref="/"
        actionLabel="Back to Election Results"
      />
    );
  }
}
