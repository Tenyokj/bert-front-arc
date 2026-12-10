import type { Metadata } from "next";
import { SponsoredCreate } from "@/components/v4/SponsoredCreate";

export const metadata: Metadata = { title: "Create a sponsored brief | BERT V4" };

export default function CreateSponsoredPage() {
  return <SponsoredCreate />;
}
