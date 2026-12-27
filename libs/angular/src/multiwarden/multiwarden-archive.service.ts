import { inject, Injectable } from "@angular/core";
import { map, Observable, of, switchMap } from "rxjs";

import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";

import { MultiwardenCombinedService } from "./multiwarden-combined.service";

/**
 * Multiwarden: the archive as a whole, which the accounts of the combined vault share. Outside
 * combined mode this is the active account's archive. Archiving an item is up to the item's own
 * account instead.
 */
@Injectable({ providedIn: "root" })
export class MultiwardenArchiveService {
  private readonly combined = inject(MultiwardenCombinedService);
  private readonly archive = inject(CipherArchiveService);

  /** Any account shown can archive items (has Premium). */
  readonly canArchive$: Observable<boolean> = this.combined.anyAccount$((userId) =>
    this.archive.userCanArchive$(userId),
  );

  /** Any account shown has archived items. */
  readonly hasItems$: Observable<boolean> = this.combined.anyAccount$((userId) =>
    this.archive.archivedCiphers$(userId).pipe(map((ciphers) => ciphers.length > 0)),
  );

  /** The archived items of every account shown. */
  readonly items$: Observable<CipherViewLike[]> = this.combined.mergeForUsers<CipherViewLike>(
    (userId) => this.archive.archivedCiphers$(userId),
  );

  /** There are archived items from when an account had Premium, and no account shown has it now. */
  readonly subscriptionEnded$: Observable<boolean> = this.combined
    .anyAccount$((userId) => this.archive.showSubscriptionEndedMessaging$(userId))
    .pipe(
      switchMap((ended) =>
        ended ? this.canArchive$.pipe(map((canArchive) => !canArchive)) : of(false),
      ),
    );
}
