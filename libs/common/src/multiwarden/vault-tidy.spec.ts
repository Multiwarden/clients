import { UserId } from "../types/guid";
import { CipherType } from "../vault/enums/cipher-type";
import { CipherView } from "../vault/models/view/cipher.view";
import { FieldView } from "../vault/models/view/field.view";
import { LoginUriView } from "../vault/models/view/login-uri.view";
import { LoginView } from "../vault/models/view/login.view";

import {
  applyMergeUris,
  expiryDateOf,
  findDuplicateGroups,
  findExpiring,
  findOldPasswords,
  OwnedCipher,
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
    passwordRevised?: string;
    organizationId?: string;
    expires?: string;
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
  if (options.passwordRevised) {
    cipher.login.passwordRevisionDate = new Date(options.passwordRevised);
  }
  cipher.organizationId = options.organizationId as never;
  if (options.expires) {
    const field = new FieldView();
    field.name = "Expires";
    field.value = options.expires;
    cipher.fields = [field];
  }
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

  describe("findOldPasswords", () => {
    it("lists passwords older than the cutoff, oldest first", () => {
      const now = new Date("2026-12-01");
      const result = findOldPasswords(
        [
          own(alice, login("recent", { passwordRevised: "2026-06-01" })),
          own(alice, login("old", { passwordRevised: "2024-01-01" })),
          own(alice, login("never-changed")),
        ],
        12,
        now,
      );
      expect(result.map((i) => i.cipher.id)).toEqual(["never-changed", "old"]);
    });
  });

  describe("expiry", () => {
    it("reads ISO and day-month-year dates from an Expires field", () => {
      expect(expiryDateOf(login("a", { expires: "2026-12-24" }))).toEqual(new Date(2026, 11, 24));
      expect(expiryDateOf(login("b", { expires: "24-12-2026" }))).toEqual(new Date(2026, 11, 24));
      expect(expiryDateOf(login("c", { expires: "soon" }))).toBeNull();
      expect(expiryDateOf(login("d"))).toBeNull();
    });

    it("lists items expired or expiring within the window, soonest first", () => {
      const now = new Date(2026, 11, 1);
      const result = findExpiring(
        [
          own(alice, login("later", { expires: "2027-06-01" })),
          own(alice, login("soon", { expires: "2026-12-20" })),
          own(alice, login("past", { expires: "2026-01-01" })),
        ],
        30,
        now,
      );
      expect(result.map((r) => r.item.cipher.id)).toEqual(["past", "soon"]);
    });
  });
});
