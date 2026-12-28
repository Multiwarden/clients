import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

import { AvatarModule, IconModule } from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { MultiwardenCombinedAvatarsComponent } from "./multiwarden-combined-avatars.component";
import { MultiwardenAccount } from "./multiwarden-combined.service";

/**
 * Multiwarden: an account as every list to choose one from shows it: avatar, name, and below it the
 * email address (when the account has its own name) and server. The button around it marks the
 * chosen account (see MultiwardenSelectedIconComponent), so nothing else goes at the end of a row.
 */
@Component({
  selector: "app-multiwarden-account-row",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvatarModule, IconModule, I18nPipe],
  host: { class: "tw-flex tw-min-w-0 tw-items-center tw-gap-3 tw-text-start" },
  template: `
    <bit-avatar
      [id]="account().userId"
      [text]="account().name"
      [color]="account().avatarColor ?? undefined"
      aria-hidden="true"
    ></bit-avatar>
    <span class="tw-flex tw-min-w-0 tw-flex-col">
      <span class="tw-truncate" [title]="account().email">{{ account().label }}</span>
      <span class="tw-flex tw-min-w-0 tw-gap-1 tw-text-xs tw-font-normal tw-text-muted">
        @if (showStatus()) {
          @if (!account().unlocked) {
            <bit-icon name="bwi-lock" class="tw-self-center" aria-hidden="true"></bit-icon>
          }
          <span class="tw-block tw-shrink-0 first-letter:tw-uppercase">{{
            (account().unlocked ? "unlocked" : "locked") | i18n
          }}</span>
          @if (details()) {
            <span aria-hidden="true">·</span>
          }
        }
        <span class="tw-truncate">{{ details() }}</span>
      </span>
    </span>
  `,
})
export class MultiwardenAccountRowComponent {
  readonly account = input.required<MultiwardenAccount>();
  /** Also say whether the account is locked, where locked accounts can be chosen. */
  readonly showStatus = input(false);

  protected readonly details = computed(() => {
    const { label, email, server } = this.account();
    return [label === email ? undefined : email, server].filter(Boolean).join(" · ");
  });
}

/** Multiwarden: "Combined" in a list of accounts, looking like an account's row. */
@Component({
  selector: "app-multiwarden-combined-row",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MultiwardenCombinedAvatarsComponent, I18nPipe],
  host: { class: "tw-flex tw-min-w-0 tw-items-center tw-gap-3 tw-text-start" },
  template: `
    <app-multiwarden-combined-avatars [accounts]="accounts()" size="sm" />
    <span class="tw-flex tw-min-w-0 tw-flex-col">
      <span class="tw-truncate">{{ "multiwardenCombined" | i18n }}</span>
      <span class="tw-truncate tw-text-xs tw-font-normal tw-text-muted">
        {{ "multiwardenCombinedDesc" | i18n }}
      </span>
    </span>
  `,
})
export class MultiwardenCombinedRowComponent {
  readonly accounts = input.required<MultiwardenAccount[]>();
}

/** Multiwarden: the check mark of the chosen account, the only thing at the end of a row. */
@Component({
  selector: "app-multiwarden-selected-icon",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconModule, I18nPipe],
  host: { class: "tw-flex tw-items-center" },
  template: `
    <bit-icon
      name="bwi-check-circle"
      class="tw-text-xl tw-text-fg-brand-strong"
      [ariaLabel]="'multiwardenCurrentView' | i18n"
    ></bit-icon>
  `,
})
export class MultiwardenSelectedIconComponent {}
