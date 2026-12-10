import type { Metadata } from "next";
import { SnapshotCommunityCreate } from "@/components/v4/SnapshotCommunityCreate";

export const metadata: Metadata = { title: "Create a snapshot Community | BERT V4" };

export default function SnapshotCommunityPage() {
  return <SnapshotCommunityCreate />;
}
