import { getMultiAccountScope } from "@bitwarden/common/multiwarden/multi-account-scope";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { UserId } from "@bitwarden/common/types/guid";

import { getMultiwardenSettings } from "../../multiwarden/multiwarden-settings";

import { getLastAccountForSite } from "./last-account";

/**
 * Multiwarden: the account whose logins come first on a site, which is the one last used there.
 * Undefined when there is none, when only one account is unlocked, or when
 * "Suggest the last used account first" is off.
 */
export async function preferredAccountFor(
  url: string | null | undefined,
): Promise<UserId | undefined> {
  if (!url || !(await getMultiAccountScope()?.hasMultipleUnlocked())) {
    return undefined;
  }
  if (!(await getMultiwardenSettings()).preferLastUsedAccount) {
    return undefined;
  }
  return getLastAccountForSite(Utils.getDomain(url));
}

/** `compare`, but with the items of the `preferred` account before all others. */
export function accountFirst<T extends { id?: unknown }>(
  preferred: UserId | undefined,
  compare: (a: T, b: T) => number,
): (a: T, b: T) => number {
  const scope = getMultiAccountScope();
  if (preferred == null || scope == null) {
    return compare;
  }
  const rank = (item: T) => (scope.ownerOf(item.id as string | undefined) === preferred ? 0 : 1);
  return (a, b) => rank(a) - rank(b) || compare(a, b);
}
