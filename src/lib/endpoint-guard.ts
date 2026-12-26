// Pure module (no server-only / alias imports) so it can be unit-tested with node --test.

const BLOCKED_ALWAYS = /^(169\.254\.|100\.100\.100\.200$|0\.0\.0\.0$|\[?::\]?$|\[64:ff9b:|metadata\.google\.internal$|\[?fe80:|\[?::ffff:169\.254\.)/i;
const PRIVATE_HOST = /^(100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[fe[89ab]|\[::[0-9a-f]|localhost$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|.*\.(internal|local)$)/i;

/** Lower-cases, drops a trailing dot and turns IPv4-mapped IPv6 back into plain IPv4. */
function canonicalHost(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.+$/, "");
  const mapped = /^\[::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})\]$/.exec(host);
  if (!mapped) return host;
  const [hi, lo] = [parseInt(mapped[1], 16), parseInt(mapped[2], 16)];
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
}

/** Rejects non-http(s) URLs, cloud-metadata hosts, and (API type, production) private/loopback hosts. */
export function assertSafeEndpoint(
  raw: string,
  blockPrivate: boolean,
  nodeEnv: string | undefined = process.env.NODE_ENV
): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("Endpoint is not a valid URL.");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Endpoint must use http or https.");
  }
  if (u.username || u.password) throw new Error("Endpoint must not contain credentials.");
  if (u.search || u.hash) throw new Error("Endpoint URLs must not contain ? or #.");
  const host = canonicalHost(u.hostname);
  if (BLOCKED_ALWAYS.test(host)) throw new Error("Endpoint host is not allowed.");
  if (blockPrivate && nodeEnv === "production" && PRIVATE_HOST.test(host)) {
    throw new Error(
      "Private or loopback endpoints cannot be reached from the hosted server. Use the browser Ollama bridge or a public host."
    );
  }
  return raw;
}

type Lookup = (hostname: string) => Promise<{ address: string }[]>;

/** Applies the same rules to the addresses a domain name points to. */
export async function assertSafeResolution(
  raw: string,
  lookup: Lookup,
  nodeEnv: string | undefined = process.env.NODE_ENV
): Promise<void> {
  if (nodeEnv !== "production") return;
  const host = new URL(raw).hostname.replace(/\.+$/, "");
  if (host.startsWith("[") || /^[\d.]+$/.test(host)) return; // literal address, already checked
  for (const { address } of await lookup(host)) {
    const literal = address.includes(":") ? `[${address.split("%")[0]}]` : address;
    assertSafeEndpoint(`http://${literal}`, true, nodeEnv);
  }
}
