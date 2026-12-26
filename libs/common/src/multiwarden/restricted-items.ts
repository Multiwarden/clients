import { map, Observable, switchMap } from "rxjs";

import { UserId } from "../types/guid";
import type {
  RestrictedCipherType,
  RestrictedItemTypesService,
} from "../vault/services/restricted-item-types.service";
import { CipherLike } from "../vault/types/cipher-like";

/** Multiwarden: which item types the organizations of `userId`'s account hide. */
export function restrictionsOf$(
  service: RestrictedItemTypesService,
  userId: UserId,
): Observable<RestrictedCipherType[]> {
  // Bitwarden's component tests stub the service without `restrictedFor$`.
  return service.restrictedFor$?.(userId) ?? service.restricted$;
}

/**
 * Multiwarden: leaves out the items that the policies of their own account hide, whichever account
 * is active. An organization that forbids cards hides the cards of its members' accounts, and not
 * those of the other accounts in the combined vault.
 */
export function withoutRestrictedItems<T extends CipherLike>(
  service: RestrictedItemTypesService,
  userId: UserId,
): (items$: Observable<T[]>) => Observable<T[]> {
  const restrictions$ = restrictionsOf$(service, userId);
  return (items$) =>
    items$.pipe(
      switchMap((items) =>
        restrictions$.pipe(
          map((restrictions) =>
            items.filter((item) => !service.isCipherRestricted(item, restrictions)),
          ),
        ),
      ),
    );
}
