import { inject, Injectable } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { firstValueFrom } from "rxjs";

import {
  MultiwardenCombinedService,
  MultiwardenTransferDialogComponent,
  MultiwardenTransferDialogData,
  MultiwardenTransferService,
} from "@bitwarden/angular/multiwarden";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { CipherId } from "@bitwarden/common/types/guid";
import { CipherAuthorizationService } from "@bitwarden/common/vault/services/cipher-authorization.service";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { CenterPositionStrategy, DialogService, ToastService } from "@bitwarden/components";

import { VaultItemsTableRowAction } from "../components/vault-items-table/vault-items-table-row-action";
import { PasswordRepromptService } from "../services/password-reprompt.service";

/** Multiwarden: "Copy or move to account" in an item's menu, when another account is unlocked. */
@Injectable({ providedIn: "root" })
export class MultiwardenTransferAction {
  private readonly combined = inject(MultiwardenCombinedService);
  private readonly transferService = inject(MultiwardenTransferService);
  private readonly cipherAuthorizationService = inject(CipherAuthorizationService);
  private readonly passwordRepromptService = inject(PasswordRepromptService);
  private readonly dialogService = inject(DialogService);
  private readonly toastService = inject(ToastService);
  private readonly i18nService = inject(I18nService);
  private readonly accounts = toSignal(this.combined.accounts$, { initialValue: [] });

  readonly rowAction: VaultItemsTableRowAction<CipherViewLike> = {
    id: "multiwarden-transfer",
    label: this.i18nService.t("multiwardenTransfer"),
    icon: "bwi-vault",
    show: (cipher) => this.canOffer(cipher),
    run: (cipher) => this.open(cipher),
  };

  private canOffer(cipher: CipherViewLike): boolean {
    return (
      this.accounts().filter((account) => account.unlocked).length > 1 &&
      !CipherViewLikeUtils.isDeleted(cipher) &&
      !CipherViewLikeUtils.isRestricted(cipher) &&
      (cipher.organizationId == null || cipher.viewPassword)
    );
  }

  private async open(cipher: CipherViewLike): Promise<void> {
    const cipherId = String(cipher.id) as CipherId;
    await this.combined.prepareFor(cipherId);
    const accounts = await firstValueFrom(this.combined.accounts$);
    const source = accounts.find((account) => account.active);
    if (source == null || !(await this.passwordRepromptService.passwordRepromptCheck(cipher))) {
      return;
    }
    if (!(await firstValueFrom(this.cipherAuthorizationService.canCloneCipher$(cipher)))) {
      this.showNotAllowed();
      return;
    }
    const targets = await this.transferService.allowedTargets(
      cipher,
      accounts.filter((account) => account.unlocked && account.userId !== source.userId),
    );
    if (targets.length === 0) {
      this.showNotAllowed();
      return;
    }
    const data: MultiwardenTransferDialogData = {
      cipherId,
      name: cipher.name,
      source: source.userId,
      targets,
      canMove: cipher.organizationId == null,
    };
    this.dialogService.open(MultiwardenTransferDialogComponent, {
      positionStrategy: new CenterPositionStrategy(),
      data,
    });
  }

  private showNotAllowed() {
    this.toastService.showToast({
      variant: "error",
      message: this.i18nService.t("multiwardenTransferNotAllowed"),
    });
  }
}
