import { PublicationDetailPage } from "@/features/publication/publication-detail-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PublicationDetailPage publicationId={id} />;
}