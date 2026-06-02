"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http } from "wagmi";
import { arbitrum, arbitrumSepolia } from "wagmi/chains";
import { injected, walletConnect } from "wagmi/connectors";
import { TurnkeyProvider, type TurnkeyProviderConfig } from "@turnkey/react-wallet-kit";
import {
  IS_MAINNET,
  TURNKEY_ENABLED,
  TURNKEY_PUBLIC,
  WALLETCONNECT_PROJECT_ID,
} from "@/lib/config";

// BYO-wallet path (plan §4.1). Arbitrum is Hyperliquid's signing chain.
const connectors = [
  injected(),
  ...(WALLETCONNECT_PROJECT_ID
    ? [walletConnect({ projectId: WALLETCONNECT_PROJECT_ID, showQrModal: true })]
    : []),
];

const wagmiConfig = createConfig({
  chains: [arbitrum, arbitrumSepolia],
  connectors,
  ssr: true,
  transports: {
    [arbitrum.id]: http(),
    [arbitrumSepolia.id]: http(),
  },
});

const turnkeyConfig: TurnkeyProviderConfig = {
  organizationId: TURNKEY_PUBLIC.organizationId,
  authProxyConfigId: TURNKEY_PUBLIC.authProxyConfigId,
};

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  // Embedded passkey wallet is the default onboarding path when configured.
  // We use the headless hooks (not the prebuilt modal UI) so we don't pull the
  // EWK stylesheet into the Tailwind build.
  const tree = (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );

  if (!TURNKEY_ENABLED) return tree;

  return (
    <TurnkeyProvider
      config={turnkeyConfig}
      callbacks={{ onError: (e) => console.error("Turnkey error:", e) }}
    >
      {tree}
    </TurnkeyProvider>
  );
}

export { IS_MAINNET };
