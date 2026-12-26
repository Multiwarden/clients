import { Utils } from "../platform/misc/utils";
import { UserId } from "../types/guid";
import { CipherType } from "../vault/enums/cipher-type";
import { CipherView } from "../vault/models/view/cipher.view";
import { LoginUriView } from "../vault/models/view/login-uri.view";

/**
 * Multiwarden: finds what makes a vault untidy, across every unlocked account.
 *
 * - Duplicates: logins for the same site and username (Bitwarden's most requested clean-up tool
 *   since 2018, community.bitwarden.com/t/648). With several accounts the copies often sit in
 *   different vaults, which Bitwarden's own reports never compare.
 * - Old passwords: logins whose password hasn't changed in a long time.
 * - Expiring passwords: logins with a custom field named "Expires" (or "Expiry", "Expiration",
 *   "Verloopt") holding a date, a reminder people asked for alongside sorting by date.
 *
 * Nothing here talks to a server; merging is planned here and carried out by the caller.
 */

export type OwnedCipher = { userId: UserId; cipher: CipherView };

export type DuplicateGroup = {
  /** The site and username the copies share, for display. */
  site: string;
  username: string;
  items: OwnedCipher[];
};

export type MergePlan = {
  /** The copy that stays: the most recently changed one in its account. */
  keep: OwnedCipher;
  /** The kept item's website list after the merge (its own first, then the others' new ones). */
  uris: string[];
  /** Copies to move to the trash, all in the kept item's account. */
  remove: OwnedCipher[];
  /**
   * Copies left alone: in another account, in an organization, or with a passkey or authenticator
   * key that the kept copy doesn't have.
   */
  skipped: OwnedCipher[];
};

const EXPIRY_FIELD_NAMES = new Set(["expires", "expiry", "expiration", "expiry date", "verloopt"]);

function isActiveLogin(cipher: CipherView): boolean {
  return cipher.type === CipherType.Login && !cipher.isDeleted && !cipher.isArchived;
}

function siteOf(uri: string | undefined | null): string | null {
  if (!uri) {
    return null;
  }
  const host = Utils.getHostname(uri);
  return host ? host.replace(/^www\./, "").toLowerCase() : null;
}

function time(date: Date | string | null | undefined): number {
  if (date == null) {
    return 0;
  }
  const ms = new Date(date).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/** Logins grouped by site and username, only groups with more than one copy. */
export function findDuplicateGroups(items: readonly OwnedCipher[]): DuplicateGroup[] {
  const groups = new Map<string, DuplicateGroup>();
  for (const item of items) {
    const { cipher } = item;
    if (!isActiveLogin(cipher)) {
      continue;
    }
    const site = siteOf(cipher.login?.uris?.[0]?.uri);
    const username = (cipher.login?.username ?? "").trim().toLowerCase();
    if (!site || !username) {
      continue;
    }
    const key = `${site}\u0000${username}`;
    const group = groups.get(key) ?? { site, username: cipher.login.username!.trim(), items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.values()]
    .filter((group) => group.items.length > 1)
    .map((group) => ({
      ...group,
      items: [...group.items].sort(
        (a, b) => time(b.cipher.revisionDate) - time(a.cipher.revisionDate),
      ),
    }))
    .sort((a, b) => a.site.localeCompare(b.site) || a.username.localeCompare(b.username));
}

/** Whether the item can be edited or trashed by the merge: a personal item the user may edit. */
function mergeable(item: OwnedCipher): boolean {
  return item.cipher.organizationId == null && item.cipher.edit !== false;
}

/** Whether trashing `cipher` would lose a passkey or authenticator key that `keep` doesn't have. */
function hasMoreThan(cipher: CipherView, keep: CipherView): boolean {
  const totp = cipher.login?.totp?.trim();
  return (
    (cipher.login?.fido2Credentials?.length ?? 0) > 0 ||
    (!!totp && totp !== keep.login?.totp?.trim())
  );
}

/**
 * How to merge a duplicate group: keep the most recently changed personal copy, add the other
 * copies' websites to it, and trash the other personal copies in the same account. Copies in
 * other accounts or in organizations are skipped (they can only be removed by hand), and so are
 * copies with a passkey or authenticator key that the kept copy doesn't have, because merging would
 * lose it. `null` when there is nothing to merge.
 */
export function planMerge(group: DuplicateGroup): MergePlan | null {
  const candidates = group.items.filter(mergeable);
  if (candidates.length === 0) {
    return null;
  }
  const keep = candidates.reduce((best, item) =>
    time(item.cipher.revisionDate) > time(best.cipher.revisionDate) ? item : best,
  );
  const remove = candidates.filter(
    (item) =>
      item !== keep && item.userId === keep.userId && !hasMoreThan(item.cipher, keep.cipher),
  );
  if (remove.length === 0) {
    return null;
  }
  const uris: string[] = [];
  const seen = new Set<string>();
  for (const item of [keep, ...remove]) {
    for (const uri of item.cipher.login?.uris ?? []) {
      const value = uri.uri?.trim();
      if (value && !seen.has(value.toLowerCase())) {
        seen.add(value.toLowerCase());
        uris.push(value);
      }
    }
  }
  return {
    keep,
    uris,
    remove,
    skipped: group.items.filter((item) => item !== keep && !remove.includes(item)),
  };
}

/**
 * The kept cipher with the merged website list, ready to save. The kept item's own websites keep
 * their match settings; added ones use the default.
 */
export function applyMergeUris(keep: CipherView, uris: readonly string[]): CipherView {
  const existing = new Map(
    (keep.login?.uris ?? []).map((uri) => [uri.uri?.trim().toLowerCase() ?? "", uri]),
  );
  keep.login.uris = uris.map((value) => {
    const found = existing.get(value.toLowerCase());
    if (found) {
      return found;
    }
    const uri = new LoginUriView();
    uri.uri = value;
    return uri;
  });
  return keep;
}

/** When the login's password last changed: its password date, else when it was created. */
export function passwordChangedAt(cipher: CipherView): Date | null {
  const date = cipher.login?.passwordRevisionDate ?? cipher.creationDate;
  return date == null ? null : new Date(date);
}

/** Logins with a password that hasn't changed in `months` months, oldest first. */
export function findOldPasswords(
  items: readonly OwnedCipher[],
  months: number,
  now: Date = new Date(),
): OwnedCipher[] {
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - months);
  return items
    .filter(({ cipher }) => isActiveLogin(cipher) && !!cipher.login?.password)
    .filter(({ cipher }) => {
      const changed = passwordChangedAt(cipher);
      return changed != null && changed < cutoff;
    })
    .sort((a, b) => time(passwordChangedAt(a.cipher)) - time(passwordChangedAt(b.cipher)));
}

/** The date in the item's "Expires" field, or `null`. Accepts YYYY-MM-DD and DD-MM-YYYY. */
export function expiryDateOf(cipher: CipherView): Date | null {
  const field = cipher.fields?.find((f) =>
    EXPIRY_FIELD_NAMES.has((f.name ?? "").trim().toLowerCase()),
  );
  const value = field?.value?.trim();
  if (!value) {
    return null;
  }
  const iso = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const european = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  const [year, month, day] = iso
    ? [+iso[1], +iso[2], +iso[3]]
    : european
      ? [+european[3], +european[2], +european[1]]
      : [NaN, NaN, NaN];
  if (Number.isNaN(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return new Date(year, month - 1, day);
}

/** Items whose "Expires" date is past or within `days` days, soonest first. */
export function findExpiring(
  items: readonly OwnedCipher[],
  days: number,
  now: Date = new Date(),
): { item: OwnedCipher; expires: Date }[] {
  const limit = new Date(now);
  limit.setDate(limit.getDate() + days);
  return items
    .filter(({ cipher }) => !cipher.isDeleted)
    .map((item) => ({ item, expires: expiryDateOf(item.cipher) }))
    .filter((entry): entry is { item: OwnedCipher; expires: Date } => entry.expires != null)
    .filter((entry) => entry.expires <= limit)
    .sort((a, b) => a.expires.getTime() - b.expires.getTime());
}
