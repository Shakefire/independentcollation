import { redirect } from "next/navigation";
import { fetchPublishedElections } from "@/lib/public-api";
import { rethrowNextRedirect } from "@/lib/redirect";

export default async function ResultsIndexPage() {
  try {
    const list = await fetchPublishedElections();
    const election = list.items[0];
    if (!election) redirect("/results/unavailable");
    redirect(`/results/${election.id}`);
  } catch (error) {
    rethrowNextRedirect(error);
    redirect("/results/unavailable");
  }
}
