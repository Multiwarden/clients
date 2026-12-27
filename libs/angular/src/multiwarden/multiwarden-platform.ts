import { Observable, of } from "rxjs";

import { AccountOptions, AccountOptionsMap } from "@bitwarden/common/multiwarden/account-options";
import { UserId } from "@bitwarden/common/types/guid";

/**
 * Multiwarden: what each client (browser extension, desktop, ...) supplies so the shared
 * combined-mode code can run there.
 */
export abstract class MultiwardenPlatform {
  /** Whether the user chose the combined view of every unlocked account. */
  abstract readonly combinedMode$: Observable<boolean>;

  /** What the user set per account, on clients that offer it. */
  readonly accountOptions$: Observable<AccountOptionsMap> = of({});

  /** Whether this client suggests items on websites, so an account can be left out of that. */
  readonly offersAutofill: boolean = false;

  /** Stores the combined-view choice. */
  abstract setCombinedMode(on: boolean): Promise<void>;

  /** Changes what the user set for one account. */
  abstract updateAccountOptions(userId: UserId, changes: AccountOptions): Promise<void>;

  /**
   * Asks the client to make an unlocked account the active one, without a full account switch
   * (no sync, no navigation). The shared service waits for the switch to show up.
   */
  abstract requestActivation(userId: UserId): void;
}
