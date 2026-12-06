import { Suspense } from "react";
import { ExportDetailPage } from "@/features/users/exports/export-detail-page";
import { PageLoading } from "@/components/ui/loading";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<PageLoading label="Loading export details..." />}>
      <ExportDetailPage exportId={id} />
    </Suspense>
  );
}
