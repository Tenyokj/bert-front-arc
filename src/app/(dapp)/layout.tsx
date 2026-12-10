import { DappShell } from "@/components/DappShell";
import { TestnetFaucet } from "@/components/dapp/TestnetFaucet";

const navItems = [
  { href: "/app", label: "Dashboard" },
  { href: "/rounds", label: "Rounds" },
  { href: "/ideas", label: "Ideas" },
  { href: "/v3", label: "BERT V3.2", variant: "demo" as const },
  { href: "/v4", label: "V4 Requests", variant: "demo" as const },
  { href: "/pool", label: "Pool" },
  { href: "/profile", label: "Profile" },
  { href: "/ideas/new", label: "Create Idea" },
  { href: "/admin", label: "Admin" },
  { href: "/demo", label: "Demo", variant: "demo" as const },
];

export default function DappLayout({ children }: { children: React.ReactNode }) {
  return (
    <DappShell brandHref="/" navItems={navItems} searchAction="/search">
      {children}
      <TestnetFaucet />
    </DappShell>
  );
}
