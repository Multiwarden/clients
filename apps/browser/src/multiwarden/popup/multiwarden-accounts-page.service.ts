import { Injectable, inject } from "@angular/core";
import { combineLatest, distinctUntilChanged, firstValueFrom, map, shareReplay } from "rxjs";

import {
  MultiwardenAccount,
  MultiwardenChooseAccountDialogComponent,
  MultiwardenCombinedService,
} from "@bitwarden/angular/multiwarden";
import { UserId } from "@bitwarden/common/types/guid";
import { CenterPositionStrategy, DialogService } from "@bitwarden/components";

import {
  AccountSwitcherService,
  AvailableAccount,
} from "../../auth/popup/account-switching/services/account-switcher.service";

/**
 * Multiwarden: the accounts page in combined mode. There the active account is only the one whose
 * item was used last, so the page doesn't show it, and "Log out" asks which account is meant.
 */
@Injectable({ providedIn: "root" })
export class MultiwardenAccountsPageService {
  private readonly combined = inject(MultiwardenCombinedService);
  private readonly dialogService = inject(DialogService);

  /** Combined mode is on and there is more than one signed-in account, as the page shows it. */
  readonly combinedOn$ = combineLatest([this.combined.enabled$, this.combined.accounts$]).pipe(
    map(([enabled, accounts]) => enabled && accounts.length > 1),
    distinctUntilChanged(),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /**
   * The account switcher's list, with the user's own names for the accounts. In combined mode no account is marked active, and the order is
   * the account menu's, so it doesn't change with the item used last.
   */
  readonly accounts$ = combineLatest([
    inject(AccountSwitcherService).availableAccounts$,
    this.combinedOn$,
    this.combined.accounts$,
  ]).pipe(
    map(([listed, combinedOn, accounts]) => {
      const available = listed.map((item) => withOwnName(item, accounts));
      if (!combinedOn) {
        return available;
      }
      const position = (id: string) => {
        const index = accounts.findIndex((a) => a.userId === id);
        // "Add account" isn't an account and stays last.
        return index < 0 ? accounts.length : index;
      };
      return available
        .map((account) => ({ ...account, isActive: false }))
        .sort((a, b) => position(a.id) - position(b.id));
    }),
  );

  /**
   * The account "Log out" is about: the current one, or in combined mode the one the user picks.
   * Resolves to undefined when the user cancels.
   */
  async chooseLogOutAccount(currentUserId: UserId): Promise<MultiwardenAccount | undefined> {
    const accounts = await firstValueFrom(this.combined.accounts$);
    let userId: UserId | undefined = currentUserId;
    if (await firstValueFrom(this.combinedOn$)) {
      const dialogRef = this.dialogService.open<UserId | undefined>(
        MultiwardenChooseAccountDialogComponent,
        {
          positionStrategy: new CenterPositionStrategy(),
          data: { accounts, purpose: "logOut" },
        },
      );
      userId = await firstValueFrom(dialogRef.closed);
    }
    return accounts.find((a) => a.userId === userId);
  }

  /**
   * In combined mode, before logging out of the active account: makes another unlocked account
   * active, so the combined vault stays open instead of a locked account's lock screen.
   */
  async prepareLogOut(userId: UserId): Promise<void> {
    if (!(await firstValueFrom(this.combinedOn$))) {
      return;
    }
    const accounts = await firstValueFrom(this.combined.accounts$);
    const active = accounts.find((a) => a.active);
    if (active?.userId !== userId && active?.unlocked) {
      return;
    }
    await this.combined.activate(accounts.find((a) => a.unlocked && a.userId !== userId)?.userId);
  }
}

/** Shows an account that has its own name by that name, with the email address below it. */
function withOwnName(item: AvailableAccount, accounts: MultiwardenAccount[]): AvailableAccount {
  const account = accounts.find((a) => a.userId === item.id);
  if (account == null || account.label === account.email) {
    return item;
  }
  return {
    ...item,
    name: account.name,
    // The page's first line.
    email: account.label,
    server: [account.email, item.server].filter(Boolean).join(" · "),
  };
}
