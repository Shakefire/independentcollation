import { redirect } from "next/navigation";
import { fetchPublishedElections } from "@/lib/public-api";

export default async function ResultsIndexPage() {
  try {
    const list = await fetchPublishedElections();
    const election = list.items[0];
    if (!election) redirect("/results/unavailable");
    redirect(`/results/${election.id}`);
  } catch {
    redirect("/results/unavailable");
  }
}
