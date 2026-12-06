import { EditResultPage } from "@/features/results/edit-result-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditResultPage resultId={id} />;
}