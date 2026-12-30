import { NextResponse } from "next/server";
import { NYM_DESCRIBED_NODES_URL } from "@/lib/constants";
import type { ExitAttribution, IpInfo, NymExitNode } from "@/lib/exit-attribution";

export const runtime = "nodejs";

type DescribedNode = {
  node_id?: number;
  description?: {
    host_information?: {
      ip_address?: string[];
      keys?: { ed25519?: string };
    };
    declared_role?: {
      mixnode?: boolean;
      entry?: boolean;
      exit_nr?: boolean;
      exit_ipr?: boolean;
    };
    auxiliary_details?: { location?: string };
  };
};

let cachedNodes: DescribedNode[] | null = null;
let cachedAt = 0;
const CACHE_MS = 10 * 60_000;

async function loadDescribedNodes(): Promise<DescribedNode[]> {
  if (cachedNodes && Date.now() - cachedAt < CACHE_MS) return cachedNodes;
  const response = await fetch(NYM_DESCRIBED_NODES_URL, { cache: "no-store" });
  if (!response.ok) throw new Error(`Nym API returned ${response.status}`);
  const payload = (await response.json()) as { data?: DescribedNode[] };
  cachedNodes = Array.isArray(payload.data) ? payload.data : [];
  cachedAt = Date.now();
  return cachedNodes;
}

function matchExitNode(nodes: DescribedNode[], exitIp: string): NymExitNode | null {
  for (const node of nodes) {
    const ips = node.description?.host_information?.ip_address ?? [];
    if (!ips.includes(exitIp)) continue;
    const role = node.description?.declared_role ?? {};
    return {
      identityKey: node.description?.host_information?.keys?.ed25519 ?? "",
      nodeId: typeof node.node_id === "number" ? node.node_id : null,
      country: node.description?.auxiliary_details?.location ?? null,
      exitIpr: Boolean(role.exit_ipr),
      exitNr: Boolean(role.exit_nr),
      entry: Boolean(role.entry),
      ipAddresses: ips,
    };
  }
  return null;
}

async function lookupIp(ip: string): Promise<IpInfo> {
  try {
    const response = await fetch(`https://ipinfo.io/${encodeURIComponent(ip)}/json`, { cache: "no-store" });
    if (!response.ok) {
      return { ip, org: null, asn: null, country: null, city: null, lat: null, lon: null };
    }
    const body = (await response.json()) as {
      ip?: string;
      org?: string;
      country?: string;
      city?: string;
      loc?: string;
    };
    const org = body.org ?? null;
    const asn = org?.match(/^(AS\d+)/)?.[1] ?? null;
    const [latRaw, lonRaw] = (body.loc ?? "").split(",");
    const lat = Number(latRaw);
    const lon = Number(lonRaw);
    return {
      ip: body.ip ?? ip,
      org,
      asn,
      country: body.country ?? null,
      city: body.city ?? null,
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
    };
  } catch {
    return { ip, org: null, asn: null, country: null, city: null, lat: null, lon: null };
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const exitIp = url.searchParams.get("exitIp");
  const directIp = url.searchParams.get("directIp");

  try {
    const nodes = exitIp ? await loadDescribedNodes() : [];
    const attribution: ExitAttribution = {
      direct: directIp ? await lookupIp(directIp) : null,
      exit: exitIp ? await lookupIp(exitIp) : null,
      nym: exitIp ? matchExitNode(nodes, exitIp) : null,
      source: NYM_DESCRIBED_NODES_URL,
    };
    return NextResponse.json(attribution);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "exit attribution failed" },
      { status: 502 },
    );
  }
}
