import { notFound } from "next/navigation";
import { SponsoredDetail } from "@/components/v4/SponsoredWorkspace";
import { v4DirectoryKind, v4Id } from "@/lib/v4-config";

export default async function V4RequestPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  let directory;
  try { directory = v4DirectoryKind(kind); v4Id(id); } catch { notFound(); }
  return <SponsoredDetail kind={directory} id={id} />;
}
