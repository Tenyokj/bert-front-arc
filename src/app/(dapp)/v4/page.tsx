import type { Metadata } from "next";
import { SponsoredDirectory } from "@/components/v4/SponsoredWorkspace";

export const metadata: Metadata = { title: "Sponsored Requests | BERT V4", description: "Prefunded briefs, three decision modes and milestone delivery on Arc Testnet. Compare applications and follow staged delivery; no built-in arbitration." };

export default function V4Page() { return <SponsoredDirectory />; }
