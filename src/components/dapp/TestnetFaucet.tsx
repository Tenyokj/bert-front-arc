import { FiDroplet, FiArrowUpRight } from "react-icons/fi";
import styles from "./testnet-faucet.module.css";

export function TestnetFaucet() {
  return <aside className={styles.island} aria-label="Test token help">
    <a href="https://faucet.circle.com/" target="_blank" rel="noopener noreferrer" title="Circle faucet: choose USDC and Arc Testnet. Test tokens have no monetary value."><FiDroplet aria-hidden /><span>Get test USDC<small>Choose Arc Testnet · Circle faucet</small></span><FiArrowUpRight aria-hidden /></a>
  </aside>;
}
