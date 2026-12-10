import assert from "node:assert/strict";
import fs from "node:fs";

/** Deterministic contract-only Graph fixture; never represents browser acceptance. */
export async function settleGraphFixture({
  provider,
  token,
  registry,
  directory,
  router,
  treasury,
  accounts,
  hubAddress,
  cutoff,
  Contract,
  id,
}) {
  assert.equal((await provider.getNetwork()).chainId, 31337n);
  const abi = JSON.parse(
    fs.readFileSync(
      new URL("../../src/abi/v4/contracts.json", import.meta.url),
    ),
  ).contracts;
  const signer = (index) => provider.getSigner(accounts[index]);
  const send = async (tx) => (await tx).wait();
  const now = BigInt((await provider.getBlock("latest")).timestamp);
  const terms = {
    token: token.target,
    feeReceiver: router.target,
    feeBps: 300n,
    briefHash: id("Graph-only fixture brief"),
    mode: 2,
    budget: 1000000000n,
    applicationDeadline: now + 2000n,
    selectionDeadline: now + 4000n,
    acceptanceWindow: 1000n,
    reviewWindow: 1000n,
    reviewGraceWindow: 500n,
    correctionWindow: 1000n,
    nextMilestoneStartWindow: 1000n,
  };
  await send(
    directory
      .connect(await signer(3))
      .createRequest(hubAddress, cutoff, now + 1500n, terms),
  );
  const policy = new Contract(
    await directory.requests(1),
    abi.SponsoredCommunityRequest,
    await signer(0),
  );
  const request = new Contract(
    await policy.request(),
    abi.SponsoredRequest,
    await signer(0),
  );
  const consent = new Contract(
    await policy.consent(),
    abi.SponsoredCommunityConsent,
    await signer(0),
  );
  await send(consent.approve());
  await send(consent.connect(await signer(1)).approve());
  await send(
    token.connect(await signer(3)).approve(policy.target, terms.budget),
  );
  await send(
    policy
      .connect(await signer(3))
      .fund(
        accounts.slice(0, 2).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)),
      ),
  );
  const milestones = [0, 1].map((stage) => ({
    requirementsHash: id(`graph-stage-${stage}`),
    grossAmount: 400000000n,
    deliveryWindow: 1000n,
  }));
  await send(
    request
      .connect(await signer(8))
      .submitApplication(
        id("withdrawn approach"),
        id("withdrawn agreement"),
        milestones,
      ),
  );
  await send(request.connect(await signer(8)).withdrawApplication(1));
  await send(
    request
      .connect(await signer(16))
      .submitApplication(
        id("selected approach"),
        id("selected agreement"),
        milestones,
      ),
  );
  await provider.send("evm_setNextBlockTimestamp", [
    Number(terms.applicationDeadline),
  ]);
  await provider.send("evm_mine", []);
  await send(policy.processApplications(64));
  assert.equal(await policy.eligiblePopulation(), 7n);
  assert.equal(await policy.threshold(), 4n);
  for (const index of [9, 10, 11, 12])
    await send(
      policy
        .connect(await signer(index))
        .castSelectionVote(2, id("selection reason")),
    );
  await send(policy.executeSelection(2));
  const escrow = new Contract(
    await request.deliveryEscrow(),
    abi.SponsoredMilestoneEscrow,
    await signer(16),
  );
  await send(escrow.accept(await escrow.configurationHash()));
  const review = async (decision) => {
    const stage = await escrow.currentMilestone(),
      reviewId = await escrow.reviewId();
    for (const index of [9, 10, 11, 12])
      await send(
        policy
          .connect(await signer(index))
          .castMilestoneVote(
            stage,
            reviewId,
            decision,
            id(`review-${reviewId}`),
          ),
      );
    await send(policy.executeMilestoneDecision(stage, reviewId));
  };
  await send(escrow.submitProof(id("initial proof")));
  await review(1);
  await send(escrow.submitProof(id("corrected proof")));
  await review(0);
  await send(escrow.withdraw(accounts[16]));
  await send(router.collect(1));
  await send(router.forward(12000000n));
  await send(policy.withdrawOrganizerRefund());
  await send(escrow.startNextMilestone());
  await send(escrow.submitProof(id("final proof")));
  await review(0);
  await send(escrow.withdraw(accounts[16]));
  await send(router.collect(1));
  await send(router.forward(12000000n));
  assert.equal(await token.balanceOf(accounts[16]), 776000000n);
  assert.equal(await token.balanceOf(treasury.target), 24000000n);
  assert.equal(await token.balanceOf(accounts[3]), 200000000n);
  assert.equal(await escrow.totalCredits(), 0n);
  console.log(
    "Contract-only Graph fixture settled: 776 executor, 24 Treasury, 200 sponsor. Not a browser pass.",
  );
  return { escrow, policy };
}
