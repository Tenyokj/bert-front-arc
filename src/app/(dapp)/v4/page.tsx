import type { Metadata } from "next";
import { SponsoredDirectory } from "@/components/v4/SponsoredWorkspace";

export const metadata: Metadata = { title: "Sponsored Requests | BERT V4", description: "Prefunded briefs, three decision modes and milestone delivery. Local V4 client integration; public roots are not yet published." };

export default function V4Page() { return <SponsoredDirectory />; }
