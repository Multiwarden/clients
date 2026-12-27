import { UserId } from "../types/guid";
import { CipherType } from "../vault/enums/cipher-type";
import { CipherView } from "../vault/models/view/cipher.view";
import { LoginUriView } from "../vault/models/view/login-uri.view";
import { LoginView } from "../vault/models/view/login.view";

import { buildAccountHealthReport, healthLogins, PasswordScore } from "./account-health";
import { OwnedCipher } from "./vault-tidy";

const alice = "alice" as UserId;
const bob = "bob" as UserId;

function own(userId: UserId, id: string, site: string, password: string): OwnedCipher {
  const cipher = new CipherView();
  cipher.id = id;
  cipher.name = id;
  cipher.type = CipherType.Login;
  cipher.login = new LoginView();
  cipher.login.username = "me@example.com";
  cipher.login.password = password;
  const uri = new LoginUriView();
  uri.uri = `https://${site}`;
  cipher.login.uris = [uri];
  return { userId, cipher };
}

const strong: PasswordScore = { strength: 4, exposedCount: 0 };
const ids = (items: OwnedCipher[]) => items.map((item) => item.cipher.id);

describe("Multiwarden account health", () => {
  it("covers personal logins with a password that are not in the trash", () => {
    const organization = own(alice, "org", "a.com", "x");
    organization.cipher.organizationId = "o1" as never;
    const deleted = own(alice, "deleted", "a.com", "x");
    deleted.cipher.deletedDate = new Date();
    const note = own(alice, "note", "a.com", "x");
    note.cipher.type = CipherType.SecureNote;

    const logins = healthLogins([
      own(alice, "a", "a.com", "x"),
      own(alice, "empty", "a.com", ""),
      organization,
      deleted,
      note,
    ]);

    expect(ids(logins)).toEqual(["a"]);
  });

  it("finds a password that is reused in another account", () => {
    const report = buildAccountHealthReport(
      [own(alice, "a", "a.com", "same"), own(bob, "b", "b.com", "same")],
      () => strong,
    );

    expect(ids(report.categories.reused)).toEqual(["a", "b"]);
  });

  it("does not count copies of one login as reuse", () => {
    const report = buildAccountHealthReport(
      [
        own(alice, "a", "a.com", "same"),
        own(alice, "copy", "www.a.com", "same"),
        own(bob, "other-account", "a.com", "same"),
      ],
      () => strong,
    );

    expect(report.atRiskCount).toBe(0);
    expect(report.totalCount).toBe(3);
  });

  it("puts each login in its most serious category only", () => {
    const scores: Record<string, PasswordScore> = {
      exposed: { strength: 0, exposedCount: 12 },
      weak: { strength: 2, exposedCount: 0 },
      reused: strong,
    };
    const report = buildAccountHealthReport(
      [
        own(alice, "exposed", "a.com", "same"),
        own(alice, "weak", "b.com", "same"),
        own(alice, "reused", "c.com", "same"),
      ],
      (login) => scores[login.cipher.id],
    );

    expect(ids(report.categories.exposed)).toEqual(["exposed"]);
    expect(ids(report.categories.weak)).toEqual(["weak"]);
    expect(ids(report.categories.reused)).toEqual(["reused"]);
    expect(report.atRiskCount).toBe(3);
  });
});
