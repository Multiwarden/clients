// FIXME: Update this file to be type safe and remove this and next line
// @ts-strict-ignore
import { CommonModule } from "@angular/common";
import { Component, inject, input } from "@angular/core";
import { Router } from "@angular/router";
import { combineLatest, firstValueFrom, map, Observable, of, startWith } from "rxjs";

import {
  MultiwardenAccount,
  MultiwardenAccountRowComponent,
  MultiwardenCombinedAvatarsComponent,
  MultiwardenCombinedRowComponent,
  MultiwardenCombinedService,
  MultiwardenPlatform,
  MultiwardenSelectedIconComponent,
} from "@bitwarden/angular/multiwarden";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import {
  AccountSwitcherEntries,
  AccountSwitcherEntry,
  AccountSwitcherService,
} from "@bitwarden/common/auth/account-switcher";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { AccountOptionsMap } from "@bitwarden/common/multiwarden/account-options";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { CommandDefinition, MessageListener } from "@bitwarden/common/platform/messaging";
import {
  AvatarModule,
  IconButtonModule,
  MenuModule,
  MenuPositionIdentifier,
  IconComponent,
} from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { DesktopBiometricsService } from "../../../key-management/biometrics/desktop.biometrics.service";

type SwitcherEntry = AccountSwitcherEntry & { ownName?: string };

type SwitcherView = Omit<AccountSwitcherEntries, "active" | "inactive"> & {
  active: SwitcherEntry | null;
  inactive: SwitcherEntry[];
  showSwitcher: boolean;
  /** Multiwarden: every account, for the menu. The chosen one is marked, not left out. */
  listed: MultiwardenAccount[];
  /** Multiwarden: the "Combined" entry, offered while more than one account is unlocked. */
  combined: { show: boolean; on: boolean; accounts: MultiwardenAccount[] };
};

/** Multiwarden: the user's own name for the account goes before its Bitwarden name. */
function withOwnName(entry: AccountSwitcherEntry, options: AccountOptionsMap): SwitcherEntry {
  const ownName = options[entry.id]?.name;
  return ownName ? { ...entry, name: ownName, ownName } : entry;
}

/** Multiwarden: every account, in an order that doesn't change with the active account. */
function inFixedOrder(
  active: SwitcherEntry | null,
  inactive: SwitcherEntry[],
  accounts: MultiwardenAccount[],
): MultiwardenAccount[] {
  const position = (entry: SwitcherEntry) => accounts.findIndex((a) => a.userId === entry.id);
  return [...(active ? [active] : []), ...inactive]
    .sort((a, b) => position(a) - position(b))
    .map((entry) => ({
      userId: entry.id,
      email: entry.email,
      name: entry.name ?? entry.email,
      label: entry.ownName ?? entry.email,
      autofill: true,
      avatarColor: entry.avatarColor,
      server: entry.serverHostname,
      unlocked: entry.status === AuthenticationStatus.Unlocked,
      active: entry === active,
    }));
}

// FIXME(https://bitwarden.atlassian.net/browse/CL-764): Migrate to OnPush
// eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection
@Component({
  selector: "app-account-switcher-v2",
  templateUrl: "account-switcher-v2.component.html",
  imports: [
    CommonModule,
    MenuModule,
    I18nPipe,
    AvatarModule,
    IconButtonModule,
    IconComponent,
    MultiwardenAccountRowComponent,
    MultiwardenCombinedAvatarsComponent,
    MultiwardenCombinedRowComponent,
    MultiwardenSelectedIconComponent,
  ],
})
export class AccountSwitcherV2Component {
  /** Whether the side nav is expanded. Controls whether the name and email are shown. */
  readonly expanded = input<boolean>(false);

  /** Preferred opening position of the switcher menu, relative to the trigger. */
  readonly menuPosition = input<MenuPositionIdentifier>("below-end");

  view$: Observable<SwitcherView>;

  disabled = false;

  // Multiwarden: the "Combined" entry.
  protected readonly multiwardenCombined = inject(MultiwardenCombinedService);

  constructor(
    private messagingService: MessagingService,
    private messageListener: MessageListener,
    private router: Router,
    private accountService: AccountService,
    private biometricsService: DesktopBiometricsService,
    private accountSwitcherService: AccountSwitcherService,
  ) {
    // Multiwarden: the user's own names for their accounts (`ownName`), and combined mode.
    this.view$ = combineLatest([
      this.accountSwitcherService.entries$,
      inject(MultiwardenPlatform, { optional: true })?.accountOptions$ ?? of({}),
      this.multiwardenCombined.accounts$.pipe(startWith<MultiwardenAccount[]>([])),
      this.multiwardenCombined.enabled$,
    ]).pipe(
      map(
        ([entries, options, accounts, enabled]: [
          AccountSwitcherEntries,
          AccountOptionsMap,
          MultiwardenAccount[],
          boolean,
        ]) => {
          const active = entries.active && withOwnName(entries.active, options);
          const inactive = entries.inactive.map((entry) => withOwnName(entry, options));
          const show = accounts.filter((a) => a.unlocked).length > 1;
          const on = show && enabled;
          return {
            ...entries,
            active,
            inactive,
            showSwitcher: entries.active != null || entries.inactive.length > 0,
            listed: inFixedOrder(active, inactive, accounts),
            combined: { show, on, accounts },
          };
        },
      ),
    );
  }

  /** Multiwarden: the menu lists the current account too; choosing it again changes nothing. */
  protected async choose(account: MultiwardenAccount, isChosen: boolean) {
    if (!isChosen) {
      await this.switch(account.userId);
    }
  }

  async switch(userId: string) {
    // Multiwarden: choosing a single account leaves combined mode.
    await this.multiwardenCombined.setCombined(false);
    await this.biometricsService.setShouldAutopromptNow(true);

    this.disabled = true;
    const accountSwitchFinishedPromise = firstValueFrom(
      this.messageListener.messages$(new CommandDefinition("finishSwitchAccount")),
    );
    this.messagingService.send("switchAccount", { userId });
    await accountSwitchFinishedPromise;
    this.disabled = false;
  }

  async addAccount() {
    await this.accountService.switchAccount(null);
    await this.router.navigate(["/login"]);
  }
}
