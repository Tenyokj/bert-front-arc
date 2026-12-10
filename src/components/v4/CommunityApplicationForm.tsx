"use client";

import { useState } from "react";
import type { ApplicationInput } from "@/lib/v4-actions";
import styles from "./sponsored.module.css";

export function CommunityApplicationForm({ disabled, onPreview }: { disabled: boolean; onPreview: (input: ApplicationInput) => void }) {
  const [input, setInput] = useState<ApplicationInput>({ approach: "", agreement: "", milestones: [{ requirements: "", amount: "", hours: "72" }] });
  return <form aria-label="Community executor application" onSubmit={(event) => { event.preventDefault(); onPreview(input); }}>
    <h3>Propose a solution. Define the milestones.</h3>
    <p>Submit an approach and acceptance agreement, not the finished project. Applying costs network gas but has no USDC payment, stake or token approval. Selection and payment are not guaranteed.</p>
    <p className={styles.source}>Applying excludes this wallet from Member selection and milestone votes for the entire order, even after withdrawal or losing. The exclusion is finalized during complete applicant processing. One application slot per wallet; withdrawal does not free it.</p>
    <fieldset disabled={disabled} className={styles.formGrid}>
      <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor="v4-community-approach">Your approach</label><textarea id="v4-community-approach" required minLength={20} maxLength={20000} rows={4} value={input.approach} onChange={(e) => setInput({ ...input, approach: e.target.value })} /></div>
      <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor="v4-community-agreement">Delivery agreement and acceptance criteria</label><textarea id="v4-community-agreement" required minLength={20} maxLength={20000} rows={4} value={input.agreement} onChange={(e) => setInput({ ...input, agreement: e.target.value })} /></div>
      {input.milestones.map((stage, index) => <div key={index} className={`${styles.fullWidth} ${styles.panel}`}>
        <h3>Milestone {index + 1}</h3>
        <div className={styles.formGrid}>
          <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor={`v4-community-stage-${index}`}>Milestone {index + 1} requirements</label><textarea id={`v4-community-stage-${index}`} required minLength={10} maxLength={10000} rows={3} value={stage.requirements} onChange={(e) => setInput({ ...input, milestones: input.milestones.map((value, i) => i === index ? { ...value, requirements: e.target.value } : value) })} /></div>
          <label>Milestone {index + 1} gross USDC<input required inputMode="decimal" value={stage.amount} onChange={(e) => setInput({ ...input, milestones: input.milestones.map((value, i) => i === index ? { ...value, amount: e.target.value } : value) })} /></label>
          <label>Milestone {index + 1} delivery hours<input required type="number" min="1" max="2160" step="1" value={stage.hours} onChange={(e) => setInput({ ...input, milestones: input.milestones.map((value, i) => i === index ? { ...value, hours: e.target.value } : value) })} /></label>
        </div>
        <button type="button" className={styles.button} disabled={input.milestones.length === 1} onClick={() => setInput({ ...input, milestones: input.milestones.filter((_, i) => i !== index) })}>Remove milestone {index + 1}</button>
      </div>)}
      <button type="button" className={styles.button} disabled={input.milestones.length >= 8} onClick={() => setInput({ ...input, milestones: [...input.milestones, { requirements: "", amount: "", hours: "72" }] })}>Add milestone</button>
    </fieldset>
    <p className={styles.source}>The gross total must fit the fixed budget. The 3% commission is withheld only from accepted stages. Save the exact exported proposal/agreement and share it with reviewers: hashes alone do not restore the text. No built-in arbitration.</p>
    <button type="submit" className={styles.button} disabled={disabled}>Preview Community application</button>
  </form>;
}
