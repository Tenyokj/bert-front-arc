import type { Metadata } from "next";
import { SnapshotMembership } from "@/components/v4/SnapshotMembership";

export const metadata: Metadata = { title: "Snapshot Community membership | BERT V4" };

export default async function SnapshotMembershipPage({ params }: { params: Promise<{ hub: string }> }) {
  const { hub } = await params;
  return <SnapshotMembership key={hub.toLowerCase()} hub={hub} />;
}
