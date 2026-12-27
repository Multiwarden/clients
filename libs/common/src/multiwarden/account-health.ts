import { RiskCategory } from "../dirt/vault-health/models";
import { CipherType } from "../vault/enums/cipher-type";
import { CipherView } from "../vault/models/view/cipher.view";

import { OwnedCipher, siteAndUsername } from "./vault-tidy";

/**
 * Multiwarden: password health of every unlocked account together. Bitwarden's own report covers
 * one account, so it misses a password that is used in two of them, and it counts copies of the
 * same login as reuse.
 *
 * The strength and breach results come from Bitwarden's SDK; this file only combines them.
 */

/** The SDK's result for one password. */
export type PasswordScore = {
  /** zxcvbn score, 0 to 4. */
  strength: number;
  /** How often the password was found in data breaches. */
  exposedCount: number;
};

export type AccountHealthReport = {
  /** Every login with a password that was checked. */
  totalCount: number;
  atRiskCount: number;
  /** Each login at risk, once, in its most serious category. */
  categories: Record<RiskCategory, OwnedCipher[]>;
};

/** Passwords below this score are weak, as in Bitwarden's report. */
const STRONG_SCORE = 3;

/** The logins the report covers: personal ones with a password, not in the trash. */
export function healthLogins(items: readonly OwnedCipher[]): OwnedCipher[] {
  return items.filter(
    ({ cipher }) =>
      cipher.type === CipherType.Login &&
      cipher.organizationId == null &&
      !cipher.isDeleted &&
      !!cipher.login?.password,
  );
}

/**
 * For each password, the number of different logins using it. Copies of one login (same website
 * and username, in one account or several) count once: those are duplicates, not reuse.
 */
function passwordUse(logins: readonly OwnedCipher[]): Map<string, number> {
  const users = new Map<string, Set<string>>();
  for (const { cipher } of logins) {
    const login = loginIdentity(cipher);
    const password = cipher.login.password!;
    const seen = users.get(password) ?? new Set<string>();
    seen.add(login);
    users.set(password, seen);
  }
  return new Map([...users].map(([password, seen]) => [password, seen.size]));
}

function loginIdentity(cipher: CipherView): string {
  const identity = siteAndUsername(cipher);
  return identity ? `${identity.site}\u0000${identity.username}` : `id\u0000${cipher.id}`;
}

/** Builds the report. `scoreOf` must know every login in `logins`. */
export function buildAccountHealthReport(
  logins: readonly OwnedCipher[],
  scoreOf: (login: OwnedCipher) => PasswordScore,
): AccountHealthReport {
  const use = passwordUse(logins);
  const categories: AccountHealthReport["categories"] = { exposed: [], weak: [], reused: [] };
  for (const login of logins) {
    const score = scoreOf(login);
    if (score.exposedCount > 0) {
      categories.exposed.push(login);
    } else if (score.strength < STRONG_SCORE) {
      categories.weak.push(login);
    } else if ((use.get(login.cipher.login.password!) ?? 0) > 1) {
      categories.reused.push(login);
    }
  }
  for (const list of Object.values(categories)) {
    list.sort((a, b) => a.cipher.name.localeCompare(b.cipher.name));
  }
  return {
    totalCount: logins.length,
    atRiskCount: Object.values(categories).reduce((count, list) => count + list.length, 0),
    categories,
  };
}
