import { UserId } from "../types/guid";
import { CipherType } from "../vault/enums/cipher-type";
import { CipherView } from "../vault/models/view/cipher.view";
import { LoginUriView } from "../vault/models/view/login-uri.view";
import { LoginView } from "../vault/models/view/login.view";

import { applyMergeUris, findDuplicateGroups, OwnedCipher, planMerge } from "./vault-tidy";

const alice = "alice" as UserId;
const bob = "bob" as UserId;

function login(
  id: string,
  options: {
    uris?: string[];
    username?: string;
    password?: string;
    revised?: string;
    organizationId?: string;
  } = {},
): CipherView {
  const cipher = new CipherView();
  cipher.id = id;
  cipher.name = id;
  cipher.type = CipherType.Login;
  cipher.edit = true;
  cipher.login = new LoginView();
  cipher.login.username = options.username ?? "me@example.com";
  cipher.login.password = options.password ?? "secret";
  cipher.login.uris = (options.uris ?? ["https://example.com/login"]).map((value) => {
    const uri = new LoginUriView();
    uri.uri = value;
    return uri;
  });
  cipher.revisionDate = new Date(options.revised ?? "2025-01-01");
  cipher.creationDate = new Date("2020-01-01");
  cipher.organizationId = options.organizationId as never;
  return cipher;
}

const own = (userId: UserId, cipher: CipherView): OwnedCipher => ({ userId, cipher });

describe("Multiwarden vault tidy", () => {
  describe("findDuplicateGroups", () => {
    it("groups logins for the same site and username, ignoring www and case", () => {
      const groups = findDuplicateGroups([
        own(alice, login("a", { uris: ["https://www.example.com"], username: "Me@Example.com" })),
        own(bob, login("b", { uris: ["https://example.com/other"] })),
        own(alice, login("c", { uris: ["https://other.com"] })),
      ]);

      expect(groups).toHaveLength(1);
      expect(groups[0].site).toBe("example.com");
      expect(groups[0].items.map((i) => i.cipher.id).sort()).toEqual(["a", "b"]);
    });

    it("lists the most recently changed copy first", () => {
      const [group] = findDuplicateGroups([
        own(alice, login("old", { revised: "2024-01-01" })),
        own(alice, login("new", { revised: "2026-01-01" })),
      ]);
      expect(group.items[0].cipher.id).toBe("new");
    });

    it("skips logins without a website or username", () => {
      expect(
        findDuplicateGroups([
          own(alice, login("a", { uris: [] })),
          own(alice, login("b", { uris: [] })),
          own(alice, login("c", { username: "" })),
          own(alice, login("d", { username: "" })),
        ]),
      ).toEqual([]);
    });
  });

  describe("planMerge", () => {
    it("keeps the newest copy, adds the others' websites and trashes copies in the same account", () => {
      const [group] = findDuplicateGroups([
        own(alice, login("new", { revised: "2026-01-01", uris: ["https://example.com"] })),
        own(alice, login("old", { revised: "2024-01-01", uris: ["https://example.com/app"] })),
        own(bob, login("bobs", { revised: "2025-01-01" })),
        own(alice, login("org", { organizationId: "o1" })),
      ]);

      const plan = planMerge(group)!;

      expect(plan.keep.cipher.id).toBe("new");
      expect(plan.remove.map((i) => i.cipher.id)).toEqual(["old"]);
      expect(plan.skipped.map((i) => i.cipher.id).sort()).toEqual(["bobs", "org"]);
      expect(plan.uris).toEqual(["https://example.com", "https://example.com/app"]);
    });

    it("has nothing to merge when every copy is in a different account", () => {
      const [group] = findDuplicateGroups([own(alice, login("a")), own(bob, login("b"))]);
      expect(planMerge(group)).toBeNull();
    });

    it("leaves copies alone whose passkey or authenticator key would be lost", () => {
      const keep = login("new", { revised: "2026-01-01" });
      keep.login.totp = "shared";
      const passkey = login("passkey");
      passkey.login.fido2Credentials = [{} as never];
      const otherTotp = login("other-totp");
      otherTotp.login.totp = "other";
      const sameTotp = login("same-totp");
      sameTotp.login.totp = "shared";
      const [group] = findDuplicateGroups(
        [keep, passkey, otherTotp, sameTotp].map((cipher) => own(alice, cipher)),
      );

      const plan = planMerge(group)!;

      expect(plan.remove.map((i) => i.cipher.id)).toEqual(["same-totp"]);
      expect(plan.skipped.map((i) => i.cipher.id).sort()).toEqual(["other-totp", "passkey"]);
    });

    it("applies the website list, keeping existing match settings", () => {
      const keep = login("k", { uris: ["https://example.com"] });
      keep.login.uris[0].match = 3 as never;
      applyMergeUris(keep, ["https://example.com", "https://example.com/app"]);
      expect(keep.login.uris.map((u) => u.uri)).toEqual([
        "https://example.com",
        "https://example.com/app",
      ]);
      expect(keep.login.uris[0].match).toBe(3);
    });
  });
});
