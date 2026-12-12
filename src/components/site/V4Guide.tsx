import Link from "next/link";
import { FiLayers, FiBookOpen } from "react-icons/fi";

const content = {
  architecture: [
    ["A separate order, not a Pool upgrade", "RevenueRequestRegistry deploys registered request children bound to the fee router and token. Requests store applications and select isolated delivery escrows. V2 FundingPool is not the sponsor's spendable balance."],
    ["Authority is an explicit choice", "Organizer, fixed Jury or authenticated Community select an executor and review proofs. Community mode adds historical membership, current Admin consent and a frozen conflict-adjusted electorate. All modes share the escrow lifecycle."],
    ["History must really exist", "The deployed membership-history/origin extension uses a separate snapshot-capable Factory. It does not reconstruct past Members on old Hubs. Snapshot support must be verified before accepting a Community for V4."],
  ],
  governance: [
    ["Selection and delivery are distinct decisions", "The authority selects an application, then the executor accepts the exact agreement. The configured review mode later decides each proof. An award, an approval ballot, credit vesting and an actual withdrawal are separate transitions."],
    ["A Community must consent first", "Current Admin quorum approves the exact terms, origin and snapshot within the consent deadline. This permits Community governance, not spending its Treasury. The organizer funds the budget."],
    ["No unilateral fallback", "Organizer mode deliberately trusts the organizer. Jury or Community silence does not grant that organizer an override. Expiry returns only the contract-defined unapproved budget; earlier vested credits survive."],
  ],
  voting: [
    ["Do not reuse V2/V3 USDC weights", "V4 Community selection and review use one eligible historical Member address per vote. Approval requires strictly more than half of the full eligible population, at least three approvals. It is not a majority only of participating voters."],
    ["Conflicts change the denominator", "Organizer, fee router/Treasury beneficiaries and all applicants are excluded. Losing or withdrawn applicants never re-enter this order's electorate. All application slots must be processed before sealing; a partial roster cannot silently become the denominator."],
    ["Each proof is a new review", "Ballots bind the exact escrow, stage, monotonic review ID and proof commitment. Correction creates a new review, not reusable approval. Members vote; a separate call executes a quorum decision. No quorum means no automatic payment."],
  ],
  treasury: [
    ["V4 fee is not the V2.4 split", "The approved testnet V4 setting is 300 bps of accepted gross, entirely to existing RevenueTreasury: 100 USDC approved means 97 executor credit and 3 fee credit. V2.4's 20% share of eligible fees is separate and is not applied again."],
    ["Credits are not transfers", "Approval vests amounts; the executor withdraws to the fixed executor address. Earned fees are collected by the router, then forwarded to Treasury; beneficiary payout is another action. No application or refund fee is charged."],
    ["The human organizer receives refunds", "Community policy may hold child-request refund credits as a relay. Its cumulative refund entitlement minus the amount already forwarded determines the human organizer's withdrawal. This is not team earnings or Community stake."],
  ],
  security: [
    ["No arbitration or quality oracle", "Commitments constrain the process, not the fairness of a subjective verdict. Reviewers can reject good work. Deadlines prevent indefinite waiting but do not guarantee payment. Arbitration is a possible future design, not an available safeguard."],
    ["No proxy rescue for an old order", "V4 remains immutable on testnet, with no global owner pause. A new release does not patch existing escrows. Community pause blocks relevant decisions but V4 wall-clock deadlines keep running; vested claims must remain usable."],
    ["Evidence has a boundary", "Local tests and browser rehearsals are not independent audits or public-pilot evidence. Slither results need per-finding review; mitigation is not proof every alert is false. Dependency advisories are tracked separately."],
  ],
  developer: [
    ["Read the architecture before copying an ABI", "Start with Core README, docs/ARCHITECTURE.md, docs/AUTHORITY-MAP.md and contracts/BERT/docs_contracts/README.md. The catalogue covers current V2/V3/V4 sources and interfaces. CURRENT-RELEASE.md distinguishes source from actual deployments."],
    ["Use exact identity and evidence", "V3 references need Factory plus local ID. V4 Community IDs can differ from underlying revenue-registry IDs: resolve the actual policy child. Local writers require reviewed registry/token/Community/origin runtime pins and chain 31337; arbitrary RPC getters never enable public writes."],
    ["Observe every transition separately", "Read exact allowances before funding. Verify canonical receipt, original sender/target/calldata and matching events/effects. Store intent before opening the wallet; unknown results block duplicate sends until read-only recovery. Simulation, a hash or approval is not payment."],
  ],
};

export function V4Guide({ topic }: { topic: keyof typeof content }) {
  return <section id="v4-scope" className="space-y-5 rounded-3xl border border-violet-300/25 bg-gradient-to-br from-blue-400/5 to-violet-400/10 p-6 md:p-8">
    <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-violet-300"><FiLayers aria-hidden /> V4 · ARC TESTNET / TEST ASSETS ONLY</p>
    <h2 className="text-2xl font-semibold">Sponsored briefs, explicit review and isolated delivery.</h2>
    <div className="grid gap-6 lg:grid-cols-3">{content[topic].map(([heading, copy]) => <article key={heading}><h3 className="font-semibold">{heading}</h3><p className="mt-3 text-sm leading-7 text-slate-300">{copy}</p></article>)}</div>
    <div className="flex flex-wrap gap-5 text-sm text-cyan-200"><Link href="/how-it-works#v4">Follow the V4 workflow</Link><a href="/docs/V4-SPONSORED-REQUESTS-SPEC.md" className="inline-flex items-center gap-2"><FiBookOpen aria-hidden /> Full source specification</a><Link href="/v4">Explore sponsored requests</Link></div>
  </section>;
}
