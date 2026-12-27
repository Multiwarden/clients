import { combineLatest, from, Observable, of, switchMap } from "rxjs";

import { MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";

import { accountFirst, preferredAccountFor } from "../../autofill/multiwarden/preferred-account";

/**
 * Multiwarden: the popup's autofill suggestions for `url`, in the order of `compare`. In combined
 * mode, items of accounts left out of autofill are dropped, and per item type those of the account
 * last used on the site come first.
 */
export function sortedSuggestions$<T extends CipherViewLike>(
  combined: MultiwardenCombinedService,
  url: string,
  matches: Promise<T[]>,
  compare: (a: T, b: T) => number,
): Observable<T[]> {
  return combineLatest([from(matches), combined.enabled$]).pipe(
    switchMap(([ciphers, enabled]) => {
      if (!enabled) {
        return of(ciphers.sort(compare));
      }
      return combined.accounts$.pipe(
        switchMap(async (accounts) => {
          const leftOut = new Set(accounts.filter((a) => !a.autofill).map((a) => a.userId));
          const preferred = accountFirst<T>(await preferredAccountFor(url), compare);
          return ciphers
            .filter((cipher) => {
              const owner = combined.scope?.ownerOf(String(cipher.id));
              return owner == null || !leftOut.has(owner);
            })
            .sort((a, b) =>
              CipherViewLikeUtils.getType(a) === CipherViewLikeUtils.getType(b)
                ? preferred(a, b)
                : compare(a, b),
            );
        }),
      );
    }),
  );
}
