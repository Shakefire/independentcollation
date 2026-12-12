import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResultsWorkspace } from "@/features/results/results-workspace";
import { EmptyState } from "@/components/ui/empty-state";
import { fetchElectionDetail, publicErrorMessage } from "@/lib/public-api";
import { rethrowNextRedirect } from "@/lib/redirect";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ electionId: string }>;
}): Promise<Metadata> {
  const { electionId } = await params;
  try {
    const detail = await fetchElectionDetail(electionId);
    return {
      title: `${detail.election.name} · Published results`,
      description: `Officially published results for ${detail.election.name}.`,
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
    if (query.contest && contest.id !== query.contest) {
      redirect(`/results/${electionId}?contest=${contest.id}&loc=${query.loc ?? "national"}`);
    }
    return (
      <ResultsWorkspace
        election={detail.election}
        contests={detail.contests}
        contestId={contest.id}
        loc={query.loc ?? "national"}
      />
    );
  } catch (error) {
    rethrowNextRedirect(error);
    const message = publicErrorMessage(error);
    if (message.toLowerCase().includes("not") || message.toLowerCase().includes("published")) {
      redirect("/results/unavailable");
    }
    return (
      <EmptyState
        title="Unable to load election"
        description={message}
        actionHref="/"
        actionLabel="Back home"
      />
    );
  }
}
