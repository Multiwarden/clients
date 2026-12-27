import { UriMatchStrategy } from "../models/domain/domain-service";
import { UserId } from "../types/guid";
import { CipherRepromptType } from "../vault/enums/cipher-reprompt-type";
import { CipherType } from "../vault/enums/cipher-type";
import { CipherView } from "../vault/models/view/cipher.view";
import { FieldView } from "../vault/models/view/field.view";
import { LoginUriView } from "../vault/models/view/login-uri.view";
import { LoginView } from "../vault/models/view/login.view";
import { PasswordHistoryView } from "../vault/models/view/password-history.view";

import {
  applyMerge,
  findDuplicateGroups,
  OwnedCipher,
  overviewDuplicates,
  planMerge,
} from "./vault-tidy";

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

    it("treats another port as another site", () => {
      const sites = [
        "http://10.0.0.5:8080",
        "https://10.0.0.5:9443/login",
        "10.0.0.5",
        "http://localhost:3000",
        "http://localhost:4000",
      ];
      const items = sites.map((uri) => own(alice, login(uri, { uris: [uri] })));
      expect(findDuplicateGroups(items)).toEqual([]);

      const [group] = findDuplicateGroups([
        own(alice, login("a", { uris: ["https://10.0.0.5:443/"] })),
        own(alice, login("b", { uris: ["https://10.0.0.5"] })),
      ]);
      expect(group.site).toBe("10.0.0.5");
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

    const planFor = (...ciphers: CipherView[]) =>
      planMerge(findDuplicateGroups(ciphers.map((cipher) => own(alice, cipher)))[0]);

    it("never trashes a copy with another password, whichever was changed last", () => {
      const current = login("current", { password: "new", revised: "2025-01-01" });
      const edited = login("edited", { password: "old", revised: "2026-01-01" });

      expect(planFor(current, edited)).toBeNull();

      const copy = login("copy", { password: "old", revised: "2024-01-01" });
      const plan = planFor(current, edited, copy)!;
      expect(plan.keep.cipher.id).toBe("edited");
      expect(plan.remove.map((i) => i.cipher.id)).toEqual(["copy"]);
      expect(plan.skipped.map((i) => i.cipher.id)).toEqual(["current"]);
    });

    it("merges two copies in one account when another account has the newest copy", () => {
      const [group] = findDuplicateGroups([
        own(bob, login("bobs", { revised: "2026-01-01" })),
        own(alice, login("a1", { revised: "2025-01-01" })),
        own(alice, login("a2", { revised: "2024-01-01" })),
      ]);

      const plan = planMerge(group)!;

      expect(plan.keep.cipher.id).toBe("a1");
      expect(plan.remove.map((i) => i.cipher.id)).toEqual(["a2"]);
      expect(plan.skipped.map((i) => i.cipher.id)).toEqual(["bobs"]);
    });

    it.each<[string, (cipher: CipherView, value: string) => void]>([
      ["notes", (cipher, value) => (cipher.notes = value)],
      [
        "fields",
        (c, value) => (c.fields = [Object.assign(new FieldView(), { name: "pin", value })]),
      ],
      ["attachments", (cipher, value) => (cipher.attachments = [{ id: value } as never])],
    ])("leaves copies alone when both have their own %s", (_, set) => {
      const a = login("a");
      const b = login("b");
      set(a, "1");
      set(b, "2");
      expect(planFor(a, b)).toBeNull();
    });

    it("trashes copies whose notes and custom fields the kept copy has too", () => {
      const [a, b] = ["a", "b"].map((id) => {
        const cipher = login(id);
        cipher.notes = "same";
        cipher.fields = [Object.assign(new FieldView(), { name: "pin", value: "1" })];
        return cipher;
      });
      expect(planFor(a, b)?.remove).toHaveLength(1);
    });

    it("leaves copies alone with an earlier password that the kept copy doesn't have", () => {
      const history = (password: string) => Object.assign(new PasswordHistoryView(), { password });
      const keep = login("keep", { revised: "2026-01-01" });
      keep.passwordHistory = [history("older")];
      const known = login("known");
      known.passwordHistory = [history("older"), history("secret")];
      const unknown = login("unknown");
      unknown.passwordHistory = [history("oldest")];

      expect(planFor(keep, known, unknown)?.remove.map((i) => i.cipher.id)).toEqual(["known"]);
    });
  });

  describe("applyMerge", () => {
    it("adds the websites, and what the kept copy doesn't have itself", () => {
      const keep = login("keep", { uris: ["https://example.com"] });
      const old = login("old", { uris: ["https://EXAMPLE.com", "https://example.com/app"] });
      old.login.uris[0].match = UriMatchStrategy.Exact;
      old.login.uris[1].match = UriMatchStrategy.Never;
      old.folderId = "folder";
      old.favorite = true;
      old.reprompt = CipherRepromptType.Password;

      const merged = applyMerge(keep, [old]);

      expect(merged.login.uris.map((u) => [u.uri, u.match])).toEqual([
        ["https://example.com", UriMatchStrategy.Exact],
        ["https://example.com/app", UriMatchStrategy.Never],
      ]);
      expect(merged.folderId).toBe("folder");
      expect(merged.favorite).toBe(true);
      expect(merged.reprompt).toBe(CipherRepromptType.Password);
    });

    it("keeps the kept copy's own folder and match setting", () => {
      const keep = login("keep");
      keep.login.uris[0].match = UriMatchStrategy.Domain;
      keep.folderId = "folder";
      const old = login("old");
      old.login.uris[0].match = UriMatchStrategy.Exact;
      old.folderId = "other";

      const merged = applyMerge(keep, [old]);

      expect(merged.login.uris.map((u) => u.match)).toEqual([UriMatchStrategy.Domain]);
      expect(merged.folderId).toBe("folder");
    });
  });

  describe("overviewDuplicates", () => {
    const site = (name: string) => ({ uris: [`https://${name}.com`] });

    it("separates what can be merged from what the user has to check, with the reason", () => {
      const passkey = login("key", { ...site("passkey"), revised: "2020-01-01" });
      passkey.login.fido2Credentials = [{} as never];

      const { ready, manual } = overviewDuplicates(
        findDuplicateGroups([
          own(alice, login("m1", site("merge"))),
          own(alice, login("m2", site("merge"))),
          own(alice, login("a1", site("accounts"))),
          own(bob, login("a2", site("accounts"))),
          own(alice, login("o1", site("org"))),
          own(alice, login("o2", { ...site("org"), organizationId: "o" })),
          own(alice, login("k1", site("passkey"))),
          own(alice, passkey),
          own(alice, login("p1", { ...site("passwords"), password: "one" })),
          own(bob, login("p2", { ...site("passwords"), password: "two" })),
        ]),
      );

      expect(ready.map((entry) => entry.group.site)).toEqual(["merge.com"]);
      expect(manual.map((entry) => [entry.group.site, entry.reason])).toEqual([
        ["accounts.com", "accounts"],
        ["org.com", "organization"],
        ["passkey.com", "details"],
        ["passwords.com", "password"],
      ]);
    });
  });
});
