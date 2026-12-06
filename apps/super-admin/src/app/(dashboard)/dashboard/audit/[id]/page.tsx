import { AuditDetailPage } from "@/features/audit/audit-detail-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AuditDetailPage auditId={id} />;
}