import { useWallet } from "../lib/wallet";
import { shortAddress } from "../lib/format";

export function WalletButton() {
  const { address, connect, disconnect } = useWallet();
  if (!address) {
    return (
      <button type="button" className="button secondary" onClick={connect}>
        Connect wallet
      </button>
    );
  }
  return (
    <button type="button" className="button secondary" onClick={disconnect} title={`Connected as ${address}. Select to disconnect.`}>
      {shortAddress(address)}
      <span className="small muted">Disconnect</span>
    </button>
  );
}
