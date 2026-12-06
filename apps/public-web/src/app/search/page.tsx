import { SearchPage } from "@/features/search/search-page";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  return <SearchPage query={params.q ?? ""} />;
}
