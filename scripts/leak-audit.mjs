#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TARGET = process.env.LEAK_AUDIT_URL ?? "http://127.0.0.1:3000";
const BSC_RPC_HOSTS = new Set([
  "bsc-testnet-rpc.publicnode.com",
  "data-seed-prebsc-1-s1.bnbchain.org",
  "bsc-testnet.drpc.org",
  "bsc-dataseed.bnbchain.org",
]);

function classify(host, targetHost) {
  if (!host) return "other";
  if (host === targetHost || host.startsWith("127.0.0.1") || host.startsWith("localhost")) return "own origin";
  if (host === "api.ipify.org") return "ipify comparison";
  if (BSC_RPC_HOSTS.has(host)) return "BSC RPC";
  if (
    host.includes("nymtech") ||
    host.includes("nym.") ||
    host.includes("nym-") ||
    host.startsWith("gateway") ||
    host.includes("validator") ||
    host.endsWith(":9001")
  ) {
    return "Nym bootstrap/gateway";
  }
  return "other";
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function summarizeHar(har, targetHost) {
  const counts = new Map();
  for (const entry of har.log.entries) {
    const host = hostOf(entry.request.url);
    counts.set(host, (counts.get(host) ?? 0) + 1);
  }
  const hosts = [...counts.entries()]
    .map(([host, count]) => ({ host, class: classify(host, targetHost), count }))
    .sort((a, b) => a.host.localeCompare(b.host));
  const bscRpcRequests = hosts.filter((row) => row.class === "BSC RPC").reduce((sum, row) => sum + row.count, 0);
  return { hosts, bscRpcRequests };
}

function markdown(result) {
  const lines = [
    "# Leak audit",
    "",
    `Recorded: ${result.recordedAt}`,
    `Target: ${result.target}`,
    `Browser-direct BSC RPC requests: ${result.bscRpcRequests}`,
    "",
    "| Host | Class | Count |",
    "| --- | --- | ---: |",
    ...result.hosts.map((row) => `| ${row.host} | ${row.class} | ${row.count} |`),
    "",
    "## CSP",
    "",
  ];
  if (result.cspViolations.length === 0) {
    lines.push("No CSP violation was recorded.");
  } else {
    for (const violation of result.cspViolations) {
      lines.push(`- ${violation.violatedDirective} blocked ${violation.blockedUri}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

async function writeEvidence(result, har) {
  const json = `${JSON.stringify(result, null, 2)}\n`;
  const md = markdown(result);
  for (const dir of [path.join(ROOT, "docs/evidence"), path.join(ROOT, "web/public/evidence")]) {
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "leak-audit.json"), json);
    await writeFile(path.join(dir, "leak-audit.md"), md);
    await writeFile(path.join(dir, "leak-audit.har.json"), `${JSON.stringify(har, null, 2)}\n`);
  }
}

async function main() {
  const targetHost = new URL(TARGET).host;
  const harPath = path.join(ROOT, "docs/evidence/.leak-audit.har.tmp.json");
  await mkdir(path.dirname(harPath), { recursive: true });

  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({
    recordHar: { path: harPath, content: "omit" },
  });
  const page = await context.newPage();
  await page.goto(new URL("/console", TARGET).toString(), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.getByText("Protected via Nym").waitFor({ timeout: 90_000 });
  await page.getByRole("button", { name: "Inject direct RPC" }).click();
  await page.getByText("BLOCKED LEAK: the guard intercepted").waitFor({ timeout: 15_000 });
  const csp = await page.evaluate(async () => {
    if (!window.__nulltraceAudit) return { violations: [] };
    return window.__nulltraceAudit.probeCspDirectRpc();
  });
  await page.waitForTimeout(1000);
  await context.close();
  await browser.close();

  const har = JSON.parse(await (await import("node:fs/promises")).readFile(harPath, "utf8"));
  const summary = summarizeHar(har, targetHost);
  const result = {
    recordedAt: new Date().toISOString(),
    target: TARGET,
    bscRpcRequests: summary.bscRpcRequests,
    hosts: summary.hosts,
    cspViolations: Array.isArray(csp?.violations) ? csp.violations : [],
    injectBlocked: true,
  };
  await writeEvidence(result, har);
  process.stdout.write(markdown(result));
  if (result.bscRpcRequests !== 0) {
    throw new Error(`BSC RPC requests were observed: ${result.bscRpcRequests}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
