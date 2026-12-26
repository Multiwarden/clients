import { Utils } from "../platform/misc/utils";
import { UserId } from "../types/guid";
import { CipherType } from "../vault/enums/cipher-type";
import { CipherView } from "../vault/models/view/cipher.view";
import { LoginUriView } from "../vault/models/view/login-uri.view";

/**
 * Multiwarden: finds logins for the same site and username, across every unlocked account
 * (Bitwarden's most requested clean-up tool since 2018, community.bitwarden.com/t/648). With
 * several accounts the copies often sit in different vaults, which Bitwarden's own reports never
 * compare.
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
