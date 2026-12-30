export type IpInfo = {
  ip: string;
  org: string | null;
  asn: string | null;
  country: string | null;
  city: string | null;
  lat: number | null;
  lon: number | null;
};

export type NymExitNode = {
  identityKey: string;
  nodeId: number | null;
  country: string | null;
  exitIpr: boolean;
  exitNr: boolean;
  entry: boolean;
  ipAddresses: string[];
};

export type ExitAttribution = {
  direct: IpInfo | null;
  exit: IpInfo | null;
  nym: NymExitNode | null;
  source: string;
};

export async function fetchExitAttribution(exitIp: string | null, directIp: string | null): Promise<ExitAttribution> {
  const params = new URLSearchParams();
  if (exitIp) params.set("exitIp", exitIp);
  if (directIp) params.set("directIp", directIp);
  const response = await fetch(`/api/exit-attribution?${params.toString()}`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("exit attribution lookup failed");
  }
  return (await response.json()) as ExitAttribution;
}
