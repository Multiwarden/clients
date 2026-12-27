import { ChangeDetectionStrategy, Component, computed, effect, inject } from "@angular/core";
import { toObservable, toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { map, of, switchMap } from "rxjs";

import {
  MultiwardenCombinedService,
  MultiwardenDuplicatesComponent,
  MultiwardenHealthService,
  MultiwardenRiskListComponent,
} from "@bitwarden/angular/multiwarden";
import { isRiskCategory } from "@bitwarden/common/dirt/vault-health/models";
import { OwnedCipher } from "@bitwarden/common/multiwarden/vault-tidy";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ChangeLoginPasswordService } from "@bitwarden/common/vault/abstractions/change-login-password.service";
import { I18nPipe } from "@bitwarden/ui-common";
import { PasswordRepromptService } from "@bitwarden/vault";

import { HealthScanErrorComponent } from "../../dirt/health/popup/components/health-scan-error/health-scan-error.component";
import { HealthScanningComponent } from "../../dirt/health/popup/components/health-scanning/health-scanning.component";
import { PopOutComponent } from "../../platform/popup/components/pop-out.component";
import { PopupHeaderComponent } from "../../platform/popup/layout/popup-header.component";
import { PopupPageComponent } from "../../platform/popup/layout/popup-page.component";

const TITLES: Record<string, string> = {
  duplicates: "multiwardenDuplicates",
  exposed: "exposedPasswordsTitle",
  weak: "weakPasswordsTitle",
  reused: "reusedPasswordsTitle",
};

/**
 * Multiwarden: one list of the Health tab (exposed, weak or reused passwords, or duplicates). It
 * covers every unlocked account, so the header has no account avatar; the rows do.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PopupPageComponent,
    PopupHeaderComponent,
    PopOutComponent,
    HealthScanErrorComponent,
    HealthScanningComponent,
    MultiwardenDuplicatesComponent,
    MultiwardenRiskListComponent,
    I18nPipe,
  ],
  template: `
    <popup-page>
      <popup-header slot="header" [pageTitle]="title() | i18n" showBackButton>
        <ng-container slot="end">
          <app-pop-out />
        </ng-container>
      </popup-header>

      @if (category() === "duplicates") {
        <app-multiwarden-duplicates (openItem)="open($event)" />
      } @else if (riskCategory(); as risk) {
        @if (passwords()?.report; as report) {
          <app-multiwarden-risk-list
            [category]="risk"
            [logins]="report.categories[risk]"
            (openItem)="open($event)"
            (changePassword)="changePassword($event)"
          />
        } @else if (passwords()?.status === "error") {
          <dirt-health-scan-error (retry)="retry()" />
        } @else {
          <dirt-health-scanning />
        }
      }
    </popup-page>
  `,
})
export class MultiwardenHealthDetailComponent {
  private readonly health = inject(MultiwardenHealthService);
  private readonly combined = inject(MultiwardenCombinedService);
  private readonly router = inject(Router);
  private readonly passwordRepromptService = inject(PasswordRepromptService);
  private readonly changeLoginPasswordService = inject(ChangeLoginPasswordService);
  private readonly platformUtilsService = inject(PlatformUtilsService);

  protected readonly category = toSignal(
    inject(ActivatedRoute).params.pipe(map((params) => String(params["category"]))),
    { initialValue: "" },
  );
  protected readonly title = computed(() => TITLES[this.category()] ?? "health");
  protected readonly riskCategory = computed(() => {
    const category = this.category();
    return isRiskCategory(category) ? category : null;
  });

  protected readonly passwords = toSignal(
    toObservable(this.riskCategory).pipe(
      switchMap((category) => (category ? this.health.passwords$ : of(undefined))),
    ),
  );

  constructor() {
    effect(() => {
      if (!(this.category() in TITLES)) {
        void this.router.navigate(["/tabs/health"]);
      }
    });
  }

  /** Opens an item in its own account, asking for that account's master password if it needs one. */
  protected async open({ userId, cipher }: OwnedCipher) {
    await this.combined.activate(userId);
    if (await this.passwordRepromptService.passwordRepromptCheck(cipher)) {
      await this.router.navigate(["/view-cipher"], {
        queryParams: { cipherId: cipher.id, type: cipher.type },
      });
    }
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
