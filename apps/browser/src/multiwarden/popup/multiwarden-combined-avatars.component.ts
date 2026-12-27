import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

import { MultiwardenAccount } from "@bitwarden/angular/multiwarden";
import { AvatarModule } from "@bitwarden/components";

/** The most circles drawn side by side; with more accounts the last one counts the rest. */
const MAX_CIRCLES = 3;

/**
 * Multiwarden: the "Combined" icon, the avatars of the unlocked accounts drawn overlapping. With
 * more than three accounts: the first two and a "+2" for the others.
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

  private readonly unlocked = computed(() => this.accounts().filter((a) => a.unlocked));

  protected readonly shown = computed(() =>
    this.unlocked().length > MAX_CIRCLES
      ? this.unlocked().slice(0, MAX_CIRCLES - 1)
      : this.unlocked(),
  );
  protected readonly more = computed(() => this.unlocked().length - this.shown().length);
}
