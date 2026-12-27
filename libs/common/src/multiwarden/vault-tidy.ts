import { Utils } from "../platform/misc/utils";
import { UserId } from "../types/guid";
import { CipherType } from "../vault/enums/cipher-type";
import { CipherView } from "../vault/models/view/cipher.view";
import { FieldView } from "../vault/models/view/field.view";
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
  /** Copies to move to the trash, all in the kept item's account. */
  remove: OwnedCipher[];
  /**
   * Copies left alone: in another account, in an organization, or with a password or other details
   * that the kept copy doesn't have.
   */
  skipped: OwnedCipher[];
};

function isActiveLogin(cipher: CipherView): boolean {
  return cipher.type === CipherType.Login && !cipher.isDeleted && !cipher.isArchived;
}

/**
 * The website's host without `www.`. A port other than the scheme's own is part of it: on a home
 * server or router, every port is another service.
 */
function siteOf(uri: string | undefined | null): string | null {
  if (!uri) {
    return null;
  }
  const host = Utils.getHostname(uri);
  return host ? host.replace(/^www\./, "").toLowerCase() + portOf(uri) : null;
}

function portOf(uri: string): string {
  const match = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(?:[^/?#@]*@)?(?:\[[^\]]*\]|[^/?#:]*):(\d+)/i.exec(
    uri.trim(),
  );
  if (match == null) {
    return "";
  }
  const port = Number(match[2]);
  const usual = match[1]?.toLowerCase() === "https" ? 443 : 80;
  return port === usual ? "" : `:${port}`;
}

function time(date: Date | string | null | undefined): number {
  if (date == null) {
    return 0;
  }
  const ms = new Date(date).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/** The site and username of a login, or `null` when it has no website or no username. */
export function siteAndUsername(cipher: CipherView): { site: string; username: string } | null {
  const site = siteOf(cipher.login?.uris?.[0]?.uri);
  const username = (cipher.login?.username ?? "").trim().toLowerCase();
  return site && username ? { site, username } : null;
}

/** Logins grouped by site and username, only groups with more than one copy. */
export function findDuplicateGroups(items: readonly OwnedCipher[]): DuplicateGroup[] {
  const groups = new Map<string, DuplicateGroup>();
  for (const item of items) {
    const { cipher } = item;
    if (!isActiveLogin(cipher)) {
      continue;
    }
    const identity = siteAndUsername(cipher);
    if (identity == null) {
      continue;
    }
    const { site, username } = identity;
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

/** Whether trashing `cipher` would lose something that `keep` doesn't have and can't take over. */
function hasMoreThan(cipher: CipherView, keep: CipherView): boolean {
  const missing = (value: string | null | undefined, kept: string | null | undefined) =>
    !!value?.trim() && value.trim() !== kept?.trim();
  const fieldKey = (field: FieldView) =>
    JSON.stringify([field.type, field.name ?? "", field.value ?? "", field.linkedId ?? null]);
  const keptPasswords = new Set([
    keep.login?.password,
    ...(keep.passwordHistory ?? []).map((entry) => entry.password),
  ]);
  const keptFields = new Set((keep.fields ?? []).map(fieldKey));
  return (
    (!!cipher.login?.password && cipher.login.password !== keep.login?.password) ||
    missing(cipher.login?.totp, keep.login?.totp) ||
    missing(cipher.notes, keep.notes) ||
    (cipher.login?.fido2Credentials?.length ?? 0) > 0 ||
    (cipher.attachments?.length ?? 0) > 0 ||
    (cipher.fields ?? []).some((field) => !keptFields.has(fieldKey(field))) ||
    (cipher.passwordHistory ?? []).some((entry) => !keptPasswords.has(entry.password))
  );
}

/**
 * How to merge a duplicate group: keep one personal copy, add the other copies' websites to it, and
 * trash the other personal copies in the same account. The kept copy is the most recently changed
 * one in its account.
 *
 * A copy is never trashed when that would lose something: a different password, a passkey, an
 * authenticator key, notes, custom fields, attachments or an earlier password. The date an item was
 * changed says nothing about which password is the current one, since editing a note moves it too.
 * Copies in other accounts or in organizations are skipped as well. What the kept copy takes over is
 * in {@link applyMerge}. `null` when there is nothing to merge.
 */
export function planMerge(group: DuplicateGroup): MergePlan | null {
  const candidates = group.items
    .filter(mergeable)
    .sort((a, b) => time(b.cipher.revisionDate) - time(a.cipher.revisionDate));
  for (const userId of new Set(candidates.map((item) => item.userId))) {
    const [keep, ...others] = candidates.filter((item) => item.userId === userId);
    const remove = others.filter((item) => !hasMoreThan(item.cipher, keep.cipher));
    if (remove.length > 0) {
      return {
        keep,
        remove,
        skipped: group.items.filter((item) => item !== keep && !remove.includes(item)),
      };
    }
  }
  return null;
}

/** When the login's password was last changed: when it was saved, if it never was. */
export function passwordDate(cipher: CipherView): Date | undefined {
  return cipher.login?.passwordRevisionDate ?? cipher.creationDate;
}

/** Why a duplicate group can't be merged and is left for the user to check. */
export type ManualReason = "password" | "accounts" | "organization" | "details";

export type DuplicateOverview = {
  /** Groups that can be merged, each with its plan. */
  ready: { group: DuplicateGroup; plan: MergePlan }[];
  /** Groups the user has to look at, with the reason why. */
  manual: { group: DuplicateGroup; reason: ManualReason }[];
};

/** Splits the duplicates into those that can be merged and those that can't. */
export function overviewDuplicates(groups: readonly DuplicateGroup[]): DuplicateOverview {
  const overview: DuplicateOverview = { ready: [], manual: [] };
  for (const group of groups) {
    const plan = planMerge(group);
    if (plan != null) {
      overview.ready.push({ group, plan });
    } else {
      overview.manual.push({ group, reason: manualReason(group) });
    }
  }
  return overview;
}

function manualReason(group: DuplicateGroup): ManualReason {
  const passwords = group.items.map((item) => item.cipher.login?.password).filter(Boolean);
  if (new Set(passwords).size > 1) {
    return "password";
  }
  if (new Set(group.items.map((item) => item.userId)).size > 1) {
    return "accounts";
  }
  return group.items.some((item) => !mergeable(item)) ? "organization" : "details";
}

/**
 * Adds to the kept copy what the removed copies have and it doesn't: their websites and how those
 * are matched, the folder, favorite and the master password prompt. The kept copy's own settings win.
 */
export function applyMerge(keep: CipherView, removed: readonly CipherView[]): CipherView {
  const uris = [...(keep.login.uris ?? [])];
  const byAddress = new Map(uris.map((uri) => [addressKey(uri), uri]));
  for (const cipher of removed) {
    for (const added of cipher.login?.uris ?? []) {
      const key = addressKey(added);
      if (!key) {
        continue;
      }
      let uri = byAddress.get(key);
      if (uri == null) {
        uri = new LoginUriView();
        uri.uri = added.uri!.trim();
        byAddress.set(key, uri);
        uris.push(uri);
      }
      uri.match ??= added.match;
    }
    keep.folderId ||= cipher.folderId;
    keep.favorite ||= cipher.favorite;
    keep.reprompt ||= cipher.reprompt;
  }
  keep.login.uris = uris;
  return keep;
}

function addressKey(uri: LoginUriView): string {
  return uri.uri?.trim().toLowerCase() ?? "";
}
