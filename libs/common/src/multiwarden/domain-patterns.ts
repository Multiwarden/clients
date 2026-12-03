import { Utils } from "../platform/misc/utils";

/**
 * Multiwarden: matching for the extension's "Block autofill" and "Excluded domains" lists.
 *
 * Bitwarden matches an entry when the site's hostname merely ends with it, so `example.com` also
 * blocked `badexample.com`, and it has no wildcards. Multiwarden matches an entry against the
 * hostname itself and its subdomains only (an entry with a leading dot, such as `.lan`, still
 * matches as a suffix), and accepts `*` as a wildcard, for example `*.internal.example.com`,
 * `192.168.*` or `dev-*.example.com`.
 */

/** Characters a wildcard entry may contain: hostname characters and `*`. */
const PATTERN_CHARACTERS = /^[a-z0-9.*\-[\]:]+$/;

export function isDomainPattern(entry: string): boolean {
  return entry.includes("*");
}

/**
 * The entry to store for what the user typed: a lowercase wildcard pattern as typed, or the
 * hostname of anything else. `null` when it is neither.
 */
export function normalizeDomainEntry(input: string): string | null {
  const trimmed = input?.trim().toLowerCase();
  if (!trimmed) {
    return null;
  }
  if (isDomainPattern(trimmed)) {
    const withoutScheme = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/\/.*$/, "");
    if (!PATTERN_CHARACTERS.test(withoutScheme) || withoutScheme.replace(/[*.]/g, "") === "") {
      return null;
    }
    return withoutScheme;
  }
  return Utils.getHostname(trimmed) || null;
}

function patternToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${escaped}$`);
}

/**
 * Whether `hostname` matches the entry: the entry itself, a wildcard pattern, and, with
 * `subdomains`, a subdomain of it. An entry with a leading dot (`.lan`) matches every hostname
 * that ends with it, as it always has.
 */
export function hostnameMatchesEntry(
  hostname: string,
  entry: string,
  subdomains: boolean = true,
): boolean {
  if (!hostname || !entry) {
    return false;
  }
  const host = hostname.toLowerCase();
  const normalized = entry.toLowerCase();
  if (isDomainPattern(normalized)) {
    return patternToRegExp(normalized).test(host);
  }
  if (host === normalized) {
    return true;
  }
  if (!subdomains) {
    return false;
  }
  return normalized.startsWith(".") ? host.endsWith(normalized) : host.endsWith(`.${normalized}`);
}

/**
 * Whether `hostname` matches any entry of a `NeverDomains`-shaped list (entries are its keys).
 * `subdomains: false` keeps Bitwarden's exact-hostname rule (used for passkeys) and only adds
 * wildcard patterns.
 */
export function hostnameInDomainList(
  hostname: string | null | undefined,
  list: Record<string, unknown> | null | undefined,
  subdomains: boolean = true,
): boolean {
  if (!hostname || list == null) {
    return false;
  }
  return Object.keys(list).some((entry) => hostnameMatchesEntry(hostname, entry, subdomains));
}
