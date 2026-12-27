import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";

import {
  MultiwardenCombinedService,
  MultiwardenDuplicatesComponent,
  MultiwardenHealthService,
  MultiwardenRiskListComponent,
} from "@bitwarden/angular/multiwarden";
import { RiskCategory } from "@bitwarden/common/dirt/vault-health/models";
import { OwnedCipher } from "@bitwarden/common/multiwarden/vault-tidy";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ChangeLoginPasswordService } from "@bitwarden/common/vault/abstractions/change-login-password.service";
import {
  BitwardenIcon,
  ButtonModule,
  CalloutModule,
  IconTileComponent,
  IconTileVariant,
  SpinnerComponent,
  TypographyModule,
} from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { DesktopHeaderComponent } from "../app/layout/header";

type Section = RiskCategory | "duplicates";

const CARDS: readonly {
  section: Section;
  title: string;
  icon: BitwardenIcon;
  variant: IconTileVariant;
}[] = [
  { section: "exposed", title: "exposedPasswordsTitle", icon: "bwi-error", variant: "danger" },
  { section: "weak", title: "weakPasswordsTitle", icon: "bwi-warning", variant: "warning" },
  { section: "reused", title: "reusedPasswordsTitle", icon: "bwi-refresh", variant: "primary" },
  { section: "duplicates", title: "multiwardenDuplicates", icon: "bwi-clone", variant: "primary" },
];

/**
 * Multiwarden: the desktop app's Health page, which Bitwarden's desktop app doesn't have. Same
 * checks and lists as the extension's Health tab, for every unlocked account together.
 */
@Component({
  selector: "app-multiwarden-health",
  templateUrl: "multiwarden-health.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DesktopHeaderComponent,
    MultiwardenDuplicatesComponent,
    MultiwardenRiskListComponent,
    ButtonModule,
    CalloutModule,
    IconTileComponent,
    SpinnerComponent,
    TypographyModule,
    I18nPipe,
  ],
})
export class MultiwardenHealthComponent {
  private readonly health = inject(MultiwardenHealthService);
  private readonly combined = inject(MultiwardenCombinedService);
  private readonly router = inject(Router);
  private readonly changeLoginPasswordService = inject(ChangeLoginPasswordService);
  private readonly platformUtilsService = inject(PlatformUtilsService);

  private readonly accounts = toSignal(this.health.accounts$, { initialValue: [] });
  protected readonly accountCount = computed(() => this.accounts().length);
  protected readonly passwords = toSignal(this.health.passwords$);
  private readonly duplicates = toSignal(this.health.duplicates$);

  protected readonly section = signal<Section>("exposed");
  protected readonly riskSection = computed(() => {
    const section = this.section();
    return section === "duplicates" ? null : section;
  });

  /** The four cards at the top; no count while it isn't known. */
  protected readonly cards = computed(() => {
    const categories = this.passwords()?.report?.categories;
    const duplicates = this.duplicates();
    return CARDS.map((card) => ({
      ...card,
      count:
        card.section === "duplicates"
          ? duplicates && duplicates.ready.length + duplicates.manual.length
          : categories?.[card.section].length,
    }));
  });

  /** Shows the item in the vault list: its account becomes active and the list searches for it. */
  protected async open({ userId, cipher }: OwnedCipher) {
    await this.combined.activate(userId);
    await this.router.navigate(["/vault"], { queryParams: { search: cipher.name } });
  }

  protected async changePassword({ cipher }: OwnedCipher) {
    const url = await this.changeLoginPasswordService.getChangePasswordUrl(cipher);
    if (url != null) {
      this.platformUtilsService.launchUri(url);
    }
  }

  protected retry() {
    this.health.retry();
  }
}
