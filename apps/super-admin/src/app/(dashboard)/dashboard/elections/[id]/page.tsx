import { ElectionDetailPage } from "@/features/elections/election-detail-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ElectionDetailPage electionId={id} />;
}