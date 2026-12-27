import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";

import { RiskCategory } from "@bitwarden/common/dirt/vault-health/models";
import { OwnedCipher } from "@bitwarden/common/multiwarden/vault-tidy";
import { AvatarModule, ButtonModule, ItemModule, TypographyModule } from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { IconComponent as AppVaultIconComponent } from "../../vault/components/icon.component";

import { MultiwardenHealthService } from "./multiwarden-health.service";

/** How many logins are listed before "Show all"; a vault can have hundreds of weak passwords. */
const PREVIEW = 50;

const CATEGORY_TEXTS: Record<RiskCategory, { description: string; none: string }> = {
  exposed: { description: "exposedPasswordsDescription", none: "exposedPasswordsNoneDesc" },
  weak: { description: "weakPasswordsDescription", none: "weakPasswordsNoneDesc" },
  reused: { description: "reusedPasswordsDescription", none: "reusedPasswordsNoneDesc" },
};

/**
 * Multiwarden: the logins of every unlocked account in one risk category, each with its account's
 * avatar while several accounts are unlocked.
 */
@Component({
  selector: "app-multiwarden-risk-list",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppVaultIconComponent,
    AvatarModule,
    ButtonModule,
    ItemModule,
    TypographyModule,
    I18nPipe,
  ],
  template: `
    @if (logins().length === 0) {
      <p bitTypography="body1" class="tw-text-fg-body-subtle">{{ texts().none | i18n }}</p>
    } @else {
      <p bitTypography="body2" class="tw-text-fg-body-subtle">{{ texts().description | i18n }}</p>
      <bit-item-group>
        @for (login of shown(); track login.cipher.id) {
          <bit-item data-testid="multiwarden-risk-login">
            <button bit-item-content type="button" (click)="openItem.emit(login)">
              <app-vault-icon slot="start" [cipher]="login.cipher"></app-vault-icon>
              {{ login.cipher.name }}
              <span slot="secondary">{{ login.cipher.login.username }}</span>
              @if (accountOf(login); as account) {
                <bit-avatar
                  slot="end"
                  size="sm"
                  [id]="account.userId"
                  [text]="account.name"
                  [color]="account.avatarColor ?? undefined"
                  [title]="account.email"
                  [attr.aria-label]="account.label"
                ></bit-avatar>
              }
            </button>
            @if (login.cipher.login.uri) {
              <ng-container slot="end">
                <bit-item-action>
                  <button
                    type="button"
                    bitButton
                    buttonType="secondary"
                    size="small"
                    (click)="changePassword.emit(login)"
                  >
                    {{ "changePassword" | i18n }}
                  </button>
                </bit-item-action>
              </ng-container>
            }
          </bit-item>
        }
      </bit-item-group>
      @if (shown().length < logins().length) {
        <button
          type="button"
          bitButton
          buttonType="secondary"
          block
          class="tw-mt-3"
          (click)="showAll.set(true)"
        >
          {{ "multiwardenShowAll" | i18n: logins().length }}
        </button>
      }
    }
  `,
})
export class MultiwardenRiskListComponent {
  private readonly accounts = toSignal(inject(MultiwardenHealthService).accounts$, {
    initialValue: [],
  });

  readonly category = input.required<RiskCategory>();
  readonly logins = input.required<OwnedCipher[]>();

  readonly openItem = output<OwnedCipher>();
  readonly changePassword = output<OwnedCipher>();

  protected readonly showAll = signal(false);
  protected readonly shown = computed(() =>
    this.showAll() ? this.logins() : this.logins().slice(0, PREVIEW),
  );
  protected readonly texts = computed(() => CATEGORY_TEXTS[this.category()]);

  protected accountOf(login: OwnedCipher) {
    const accounts = this.accounts();
    return accounts.length > 1
      ? accounts.find((account) => account.userId === login.userId)
      : undefined;
  }
}
