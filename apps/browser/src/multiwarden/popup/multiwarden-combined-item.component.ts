import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";

import {
  MultiwardenCombinedAvatarsComponent,
  MultiwardenCombinedService,
  MultiwardenSelectedIconComponent,
} from "@bitwarden/angular/multiwarden";
import { ItemModule } from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

/** Multiwarden: the "Combined" choice at the top of the account switcher page. */
@Component({
  selector: "app-multiwarden-combined-item",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MultiwardenCombinedAvatarsComponent,
    MultiwardenSelectedIconComponent,
    ItemModule,
    I18nPipe,
  ],
  template: `
    @if (accounts().length > 1) {
      <bit-item class="tw-mb-6" [class.!tw-bg-bg-brand-soft]="on()">
        <button
          id="account-switcher_button_combined"
          bit-item-content
          type="button"
          (click)="choose()"
          data-testid="multiwarden-combined-option"
        >
          <app-multiwarden-combined-avatars slot="start" [accounts]="accounts()" />
          {{ "multiwardenCombined" | i18n }}
          <span slot="secondary" class="tw-text-sm tw-text-muted">
            {{ "multiwardenCombinedDesc" | i18n }}
          </span>
          @if (on()) {
            <app-multiwarden-selected-icon slot="end" />
          }
        </button>
      </bit-item>
    }
  `,
})
export class MultiwardenCombinedItemComponent {
  private readonly combined = inject(MultiwardenCombinedService);
  private readonly router = inject(Router);

  protected readonly accounts = toSignal(this.combined.accounts$, { initialValue: [] });
  protected readonly on = toSignal(this.combined.enabled$, { initialValue: false });

  protected async choose() {
    await this.combined.setCombined(true);
    await this.router.navigate(["/tabs/vault"]);
  }
}
