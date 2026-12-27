import { ChangeDetectionStrategy, Component, computed, effect, inject } from "@angular/core";
import { toObservable, toSignal } from "@angular/core/rxjs-interop";
import { combineLatest, map, of, switchMap } from "rxjs";

import { MultiwardenHealthService } from "@bitwarden/angular/multiwarden";
import { RiskCategory } from "@bitwarden/common/dirt/vault-health/models";
import {
  BitwardenIcon,
  CardComponent,
  IconTileVariant,
  ItemModule,
  SectionComponent,
  SectionHeaderComponent,
  TypographyModule,
} from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { CurrentAccountComponent } from "../../auth/popup/account-switching/current-account.component";
import { HealthIntroComponent } from "../../dirt/health/popup/components/health-intro/health-intro.component";
import { HealthScanErrorComponent } from "../../dirt/health/popup/components/health-scan-error/health-scan-error.component";
import { HealthScanningComponent } from "../../dirt/health/popup/components/health-scanning/health-scanning.component";
import { RiskCategoryNavItemComponent } from "../../dirt/health/popup/components/risk-category-nav-item/risk-category-nav-item.component";
import { AtRiskGaugeComponent } from "../../dirt/health/popup/components/shared/at-risk-gauge/at-risk-gauge.component";
import { HealthAccessService } from "../../dirt/health/popup/services/health-access.service";
import { PopOutComponent } from "../../platform/popup/components/pop-out.component";
import { PopupHeaderComponent } from "../../platform/popup/layout/popup-header.component";
import { PopupPageComponent } from "../../platform/popup/layout/popup-page.component";

/** The same texts, icons and order as Bitwarden's own overview. */
const ROWS: readonly {
  category: RiskCategory;
  none: string;
  one: string;
  many: string;
  description: string;
  descriptionNone: string;
  icon: BitwardenIcon;
  variant: IconTileVariant;
}[] = [
  {
    category: RiskCategory.Exposed,
    none: "exposedPasswordsNone",
    one: "exposedPassword",
    many: "exposedPasswordsPlural",
    description: "exposedPasswordsDesc",
    descriptionNone: "exposedPasswordsNoneDesc",
    icon: "bwi-error",
    variant: "danger",
  },
  {
    category: RiskCategory.Weak,
    none: "weakPasswordsNone",
    one: "weakPassword",
    many: "weakPasswordsPlural",
    description: "weakPasswordsDesc",
    descriptionNone: "weakPasswordsNoneDesc",
    icon: "bwi-warning",
    variant: "warning",
  },
  {
    category: RiskCategory.Reused,
    none: "reusedPasswordsNone",
    one: "reusedPassword",
    many: "reusedPasswordsPlural",
    description: "reusedPasswordsDesc",
    descriptionNone: "reusedPasswordsNoneDesc",
    icon: "bwi-refresh",
    variant: "primary",
  },
];

/**
 * Multiwarden: the popup's Health tab. Unlike Bitwarden's, it covers every unlocked account
 * together and lists duplicate logins. Built from Bitwarden's Health components.
 */
@Component({
  templateUrl: "multiwarden-health.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PopupPageComponent,
    PopupHeaderComponent,
    PopOutComponent,
    CurrentAccountComponent,
    HealthIntroComponent,
    HealthScanErrorComponent,
    HealthScanningComponent,
    RiskCategoryNavItemComponent,
    AtRiskGaugeComponent,
    CardComponent,
    ItemModule,
    SectionComponent,
    SectionHeaderComponent,
    TypographyModule,
    I18nPipe,
  ],
})
export class MultiwardenHealthComponent {
  private readonly health = inject(MultiwardenHealthService);
  private readonly access = inject(HealthAccessService);

  protected readonly rows = ROWS;

  private readonly accounts = toSignal(this.health.accounts$, { initialValue: [] });
  protected readonly accountCount = computed(() => this.accounts().length);

  /**
   * Whether the introduction was completed with any unlocked account. Nothing is looked up before
   * that; `undefined` while loading.
   */
  protected readonly introduced = toSignal(
    this.health.accounts$.pipe(
      switchMap((accounts) =>
        accounts.length === 0
          ? of<boolean[]>([])
          : combineLatest(accounts.map(({ userId }) => this.access.hasRunHealthScan$(userId))),
      ),
      map((completed) => completed.some(Boolean)),
    ),
  );

  protected readonly passwords = toSignal(
    toObservable(this.introduced).pipe(
      switchMap((introduced) => (introduced ? this.health.passwords$ : of(undefined))),
    ),
  );

  protected readonly duplicateCount = toSignal(
    this.health.duplicates$.pipe(
      map(({ ready, manual }) => ({ count: ready.length + manual.length })),
    ),
  );

  constructor() {
    // Clears the "new" dot on the tab.
    effect(() => {
      for (const { userId } of this.accounts()) {
        void this.access.setHealthHasBeenOpened(userId);
      }
    });
  }

  protected async start() {
    for (const { userId } of this.accounts()) {
      await this.access.setHasRunHealthScan(userId);
    }
  }

  protected retry() {
    this.health.retry();
  }
}
