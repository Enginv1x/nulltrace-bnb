import { getAddress } from "viem";
import deployment from "@/config/deployment.json";

export type Deployment = {
  chainId: number;
  network: string;
  rpc: string;
  fallbackRpcs: string[];
  mockUsdt: `0x${string}`;
  nullTraceVault: `0x${string}`;
  deployer: `0x${string}`;
  deployed: boolean;
  deployedAt: string | null;
};

export const DEPLOYMENT: Deployment = {
  ...(deployment as Deployment),
  mockUsdt: getAddress(deployment.mockUsdt),
  nullTraceVault: getAddress(deployment.nullTraceVault),
  deployer: getAddress(deployment.deployer),
};

export function isDeployed() {
  return (
    DEPLOYMENT.deployed &&
    DEPLOYMENT.mockUsdt !== "0x0000000000000000000000000000000000000000" &&
    DEPLOYMENT.nullTraceVault !== "0x0000000000000000000000000000000000000000"
  );
}
