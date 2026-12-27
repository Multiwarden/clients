import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";

import { AvatarModule, DialogService, IconModule, ItemModule } from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { MultiwardenAccount, MultiwardenCombinedService } from "../multiwarden-combined.service";
import { MultiwardenPlatform } from "../multiwarden-platform";

import { MultiwardenAccountOptionsDialogComponent } from "./multiwarden-account-options-dialog.component";

/** Multiwarden: the accounts in Multiwarden's settings; choosing one opens its options. */
@Component({
  selector: "multiwarden-account-list",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvatarModule, IconModule, ItemModule, I18nPipe],
  template: `
    <bit-item-group class="tw-mb-4 tw-block">
      @for (account of accounts(); track account.userId) {
        <bit-item>
          <button
            bit-item-content
            type="button"
            [id]="'multiwarden-settings_button_account-' + $index"
            (click)="edit(account)"
          >
            <bit-avatar
              slot="start"
              size="sm"
              [id]="account.userId"
              [text]="account.name"
              [color]="account.avatarColor ?? undefined"
              aria-hidden="true"
            ></bit-avatar>
            {{ account.label }}
            @if (account.label !== account.email || notSuggested(account)) {
              <span slot="secondary">
                @if (account.label !== account.email) {
                  <span class="tw-block tw-truncate">{{ account.email }}</span>
                }
                @if (notSuggested(account)) {
                  <span class="tw-block">{{ "multiwardenAccountNotSuggested" | i18n }}</span>
                }
              </span>
            }
            <i slot="end" class="bwi bwi-pencil-square" aria-hidden="true"></i>
          </button>
        </bit-item>
      }
    </bit-item-group>
  `,
})
export class MultiwardenAccountListComponent {
  // Optional, like in MultiwardenCombinedService: upstream tests render settings without it.
  private readonly platform = inject(MultiwardenPlatform, { optional: true });
  private readonly dialogService = inject(DialogService);

  protected readonly accounts = toSignal(inject(MultiwardenCombinedService).accounts$, {
    initialValue: [],
  });

  protected notSuggested(account: MultiwardenAccount): boolean {
    return this.platform?.offersAutofill === true && !account.autofill;
  }

  protected edit(account: MultiwardenAccount) {
    this.dialogService.open(MultiwardenAccountOptionsDialogComponent, { data: account });
  }
}
