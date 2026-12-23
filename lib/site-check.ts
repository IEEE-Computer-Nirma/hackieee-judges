import "server-only";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { allowsEmbedding, safeHttpUrl } from "@/lib/links";

export type SiteStatus = "ok" | "blocked" | "insecure" | "unreachable";

/** Private and reserved ranges: team links must never make our server call inside a network. */
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96]] as const) {
  PRIVATE.addSubnet(net, bits, "ipv6");
}

export function isPrivateAddress(address: string): boolean {
  const mapped = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  const ip = mapped ?? address;
  const version = isIP(ip);
  return version === 0 || PRIVATE.check(ip, version === 6 ? "ipv6" : "ipv4");
}

async function isPublicHost(hostname: string): Promise<boolean> {
  const addresses = await lookup(hostname.replace(/^\[|\]$/g, ""), { all: true });
  return addresses.length > 0 && addresses.every((a) => !isPrivateAddress(a.address));
}

/** Can the team's site be shown inside the portal? Reads headers only, never the page. */
export async function checkSite(rawUrl: string): Promise<SiteStatus> {
  let url = safeHttpUrl(rawUrl);
  if (!url) return "unreachable";
  if (url.startsWith("http:")) return "insecure";

  try {
    for (let hop = 0; hop < 5 && url; hop++) {
      if (!(await isPublicHost(new URL(url).hostname))) return "unreachable";
      const res: Response = await fetch(url, {
        redirect: "manual",
        headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0 (compatible; judges-portal)" },
        signal: AbortSignal.timeout(7000),
        cache: "no-store",
      });
      await res.body?.cancel();
      const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!next) return allowsEmbedding(res.headers) ? "ok" : "blocked";
      url = safeHttpUrl(new URL(next, url).href);
      if (url?.startsWith("http:")) return "insecure";
    }
    return "unreachable";
  } catch {
    return "unreachable";
  }
}
