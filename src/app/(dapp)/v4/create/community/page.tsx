import type { Metadata } from "next";
import { SponsoredCommunityCreate } from "@/components/v4/SponsoredCommunityCreate";

export const metadata: Metadata = { title: "Create a Community brief | BERT V4" };

export default function CreateCommunityBriefPage() {
  return <SponsoredCommunityCreate />;
}
