import { Observable, distinctUntilChanged, filter, map, pairwise } from "rxjs";

import { UserId } from "@bitwarden/common/types/guid";

/**
 * Multiwarden: emits when an account is no longer unlocked while another one still is. Bitwarden
 * clears its suggestions when the vault locks, but here the vault stays open for the others.
 */
export function anotherAccountLocked$(
  unlocked$: Observable<readonly { userId: UserId }[]>,
): Observable<void> {
  return unlocked$.pipe(
    map((accounts) => accounts.map((account) => account.userId)),
    distinctUntilChanged((a, b) => a.length === b.length && a.every((id) => b.includes(id))),
    pairwise(),
    filter(([before, now]) => now.length > 0 && before.some((userId) => !now.includes(userId))),
    map((): void => undefined),
  );
}
