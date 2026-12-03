import {
  hostnameInDomainList,
  hostnameMatchesEntry,
  isDomainPattern,
  normalizeDomainEntry,
} from "./domain-patterns";

describe("Multiwarden domain patterns", () => {
  describe("hostnameMatchesEntry", () => {
    it("matches the domain itself and its subdomains", () => {
      expect(hostnameMatchesEntry("example.com", "example.com")).toBe(true);
      expect(hostnameMatchesEntry("login.example.com", "example.com")).toBe(true);
    });

    it("does not match a different domain that only ends the same way", () => {
      expect(hostnameMatchesEntry("badexample.com", "example.com")).toBe(false);
    });

    it("matches wildcard patterns", () => {
      expect(hostnameMatchesEntry("a.internal.example.com", "*.internal.example.com")).toBe(true);
      expect(hostnameMatchesEntry("internal.example.com", "*.internal.example.com")).toBe(false);
      expect(hostnameMatchesEntry("192.168.1.20", "192.168.*")).toBe(true);
      expect(hostnameMatchesEntry("10.0.0.1", "192.168.*")).toBe(false);
      expect(hostnameMatchesEntry("dev-api.example.com", "dev-*.example.com")).toBe(true);
    });

    it("is case-insensitive", () => {
      expect(hostnameMatchesEntry("Login.Example.COM", "example.com")).toBe(true);
    });
  });

  describe("hostnameInDomainList", () => {
    it("checks every key of the list", () => {
      const list = { "example.com": null as null, "*.test": null as null };
      expect(hostnameInDomainList("app.test", list)).toBe(true);
      expect(hostnameInDomainList("www.example.com", list)).toBe(true);
      expect(hostnameInDomainList("example.org", list)).toBe(false);
    });

    it("is false for a missing hostname or list", () => {
      expect(hostnameInDomainList(null, { "example.com": null })).toBe(false);
      expect(hostnameInDomainList("example.com", null)).toBe(false);
    });
  });

  describe("normalizeDomainEntry", () => {
    it("keeps wildcard patterns, lowercased and without scheme or path", () => {
      expect(normalizeDomainEntry("https://*.Example.com/login")).toBe("*.example.com");
      expect(isDomainPattern("*.example.com")).toBe(true);
    });

    it("turns anything else into its hostname", () => {
      expect(normalizeDomainEntry("https://www.example.com/path")).toBe("www.example.com");
    });

    it("refuses empty input and patterns that are only wildcards", () => {
      expect(normalizeDomainEntry("")).toBeNull();
      expect(normalizeDomainEntry("*")).toBeNull();
      expect(normalizeDomainEntry("*.*")).toBeNull();
      expect(normalizeDomainEntry("exa mple.*")).toBeNull();
    });
  });
});

describe("Multiwarden domain patterns, Bitwarden's own rules", () => {
  it("keeps suffix entries with a leading dot", () => {
    expect(hostnameMatchesEntry("nas.lan", ".lan")).toBe(true);
  });

  it("matches exact hostnames and wildcards only when subdomains are off", () => {
    expect(hostnameMatchesEntry("example.com", "example.com", false)).toBe(true);
    expect(hostnameMatchesEntry("www.example.com", "example.com", false)).toBe(false);
    expect(hostnameMatchesEntry("www.example.com", "*.example.com", false)).toBe(true);
  });
});
