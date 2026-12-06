import { Suspense } from "react";
import { CreateUserExportPage } from "@/features/users/exports/create-user-export-page";
import { PageLoading } from "@/components/ui/loading";

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading export wizard..." />}>
      <CreateUserExportPage />
    </Suspense>
  );
}
