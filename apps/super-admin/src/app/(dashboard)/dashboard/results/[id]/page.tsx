import { ResultDetailPage } from "@/features/results/result-detail-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResultDetailPage resultId={id} />;
}