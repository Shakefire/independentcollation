import type { Metadata } from "next";
import { ElectionTypePage } from "@/features/home/election-type-page";
import { findElectionTypeGroup } from "@/lib/public-api";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ type: string }>;
}): Promise<Metadata> {
  const { type } = await params;
  const group = findElectionTypeGroup(type);
  return {
    title: group ? `${group.label} · Independent Collation` : "Election Type · Independent Collation",
  };
}

export default async function ElectionTypeRoute({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  return <ElectionTypePage slug={type} />;
}
