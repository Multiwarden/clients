import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

import { AvatarModule } from "@bitwarden/components";

import { MultiwardenAccount } from "./multiwarden-combined.service";

/**
 * Multiwarden: the "Combined" icon, the avatars of the unlocked accounts drawn overlapping. With
 * more than `max` accounts, the last circle counts the rest (such as "+2").
 */
@Component({
  selector: "app-multiwarden-combined-avatars",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvatarModule],
  host: { class: "tw-flex tw-items-center", "aria-hidden": "true" },
  template: `
    @for (account of shown(); track account.userId; let first = $first) {
      <bit-avatar
        [class.-tw-ms-2]="!first"
        [id]="account.userId"
        [text]="account.name"
        [color]="account.avatarColor ?? undefined"
        [size]="size()"
      ></bit-avatar>
    }
    @if (more() > 0) {
      <bit-avatar class="-tw-ms-2" [text]="'+' + more()" color="#52525b" [size]="size()" />
    }
  `,
})
export class MultiwardenCombinedAvatarsComponent {
  /** Every signed-in account; only the unlocked ones are drawn. */
  readonly accounts = input.required<MultiwardenAccount[]>();
  readonly size = input<"sm" | "base">("base");
  /** The most circles drawn side by side. */
  readonly max = input(3);

  private readonly unlocked = computed(() => this.accounts().filter((a) => a.unlocked));

  protected readonly shown = computed(() =>
    this.unlocked().length > this.max()
      ? this.unlocked().slice(0, this.max() - 1)
      : this.unlocked(),
  );
  protected readonly more = computed(() => this.unlocked().length - this.shown().length);
}
