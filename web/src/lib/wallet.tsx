// The address is kept in memory only: after a reload the user connects again,
// which also re-selects the wallet that will sign.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { defaultModules } from "@creit.tech/stellar-wallets-kit/modules/utils";
import { Networks } from "@creit.tech/stellar-wallets-kit/types";
import { NETWORK_PASSPHRASE } from "../config";
import type { Signer } from "./chain";

interface WalletState {
  address: string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  signer: Signer;
  error: string | null;
}

const WalletContext = createContext<WalletState | null>(null);

let initialised = false;
function init() {
  if (initialised) return;
  StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });
  initialised = true;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(init, []);

  const connect = useCallback(async () => {
    setError(null);
    try {
      init();
      const { address } = await StellarWalletsKit.authModal();
      setAddress(address);
    } catch (e) {
      const message = (e as { message?: string }).message ?? "";
      setError(/close|cancel|reject/i.test(message) ? null : message || "The wallet could not connect.");
    }
  }, []);

  const disconnect = useCallback(async () => {
    setAddress(null);
    try {
      await StellarWalletsKit.disconnect();
    } catch {
      // The wallet may already be gone; the page forgets the address either way.
    }
  }, []);

  const signer = useCallback<Signer>(
    (xdr, opts) =>
      StellarWalletsKit.signTransaction(xdr, {
        networkPassphrase: opts?.networkPassphrase ?? NETWORK_PASSPHRASE,
        address: opts?.address ?? address ?? undefined,
      }),
    [address],
  );

  const value = useMemo(() => ({ address, connect, disconnect, signer, error }), [address, connect, disconnect, signer, error]);
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet needs WalletProvider");
  return ctx;
}
