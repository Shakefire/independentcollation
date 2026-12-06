import { PartyDetailPage } from "@/features/parties/party-detail-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PartyDetailPage partyId={id} />;
}