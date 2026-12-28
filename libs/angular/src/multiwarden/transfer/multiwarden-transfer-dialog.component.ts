import { DIALOG_DATA, DialogRef } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import {
  ButtonModule,
  DialogModule,
  IconModule,
  ItemModule,
  SpinnerComponent,
  ToastService,
  TypographyModule,
} from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import {
  MultiwardenAccountRowComponent,
  MultiwardenSelectedIconComponent,
} from "../multiwarden-account-row.component";
import { MultiwardenAccount } from "../multiwarden-combined.service";

import { MultiwardenTransferService, TransferResult } from "./multiwarden-transfer.service";

export type MultiwardenTransferDialogData = {
  cipherId: CipherId;
  name: string;
  /** The account the item is in. */
  source: MultiwardenAccount;
  /** The accounts to choose from. */
  targets: MultiwardenAccount[];
  /** False for items of an organization, which can only be copied. */
  canMove: boolean;
};

const RESULT_MESSAGES: Record<TransferResult, string> = {
  [TransferResult.Copied]: "multiwardenTransferCopied",
  [TransferResult.Moved]: "multiwardenTransferMoved",
  [TransferResult.OriginalKept]: "multiwardenTransferOriginalKept",
  [TransferResult.Failed]: "multiwardenTransferFailed",
  [TransferResult.FailedWithLeftover]: "multiwardenTransferLeftover",
};

/** Multiwarden: asks which account an item is copied or moved to, and does it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonModule,
    DialogModule,
    IconModule,
    ItemModule,
    SpinnerComponent,
    TypographyModule,
    I18nPipe,
    MultiwardenAccountRowComponent,
    MultiwardenSelectedIconComponent,
  ],
  template: `
    <bit-simple-dialog>
      <bit-icon bitDialogIcon name="bwi-vault" class="tw-text-3xl tw-text-primary-600" />
      <div bitDialogTitle>{{ "multiwardenTransfer" | i18n }}</div>
      <div bitDialogContent class="tw-flex tw-w-full tw-flex-col">
        <p bitTypography="body1" class="tw-mb-0 tw-break-words tw-font-medium">{{ data.name }}</p>
        <p bitTypography="body2" class="tw-mb-2 tw-truncate tw-text-muted">
          {{ data.source.label }}
        </p>
        <p bitTypography="body1">
          {{ (data.canMove ? "multiwardenTransferDesc" : "multiwardenTransferCopyOnly") | i18n }}
        </p>
        <bit-item-group role="radiogroup" [attr.aria-label]="'multiwardenAccount' | i18n">
          @for (account of data.targets; track account.userId) {
            <bit-item [class.!tw-bg-bg-brand-soft]="target() === account.userId">
              <button
                [id]="'multiwarden-transfer_button_account-' + $index"
                bit-item-content
                type="button"
                role="radio"
                [attr.aria-checked]="target() === account.userId"
                [disabled]="busy()"
                (click)="target.set(account.userId)"
              >
                <app-multiwarden-account-row [account]="account" />
                @if (target() === account.userId) {
                  <app-multiwarden-selected-icon slot="end" />
                }
              </button>
            </bit-item>
          }
        </bit-item-group>
        @if (busy()) {
          <p
            bitTypography="body2"
            class="tw-mb-0 tw-mt-4 tw-flex tw-items-center tw-justify-center tw-gap-2"
            role="status"
          >
            <bit-spinner size="sm"></bit-spinner>
            {{ "multiwardenTransferBusy" | i18n }}
          </p>
        }
      </div>
      <div bitDialogFooter class="tw-flex tw-w-full tw-flex-col tw-gap-2">
        @if (data.canMove) {
          <button
            id="multiwarden-transfer_button_move"
            bitButton
            buttonType="primary"
            type="button"
            [disabled]="!ready()"
            (click)="run(true)"
          >
            {{ "move" | i18n }}
          </button>
        }
        <button
          id="multiwarden-transfer_button_copy"
          bitButton
          [buttonType]="data.canMove ? 'secondary' : 'primary'"
          type="button"
          [disabled]="!ready()"
          (click)="run(false)"
        >
          {{ "copy" | i18n }}
        </button>
        <button
          id="multiwarden-transfer_button_cancel"
          bitButton
          type="button"
          bitDialogClose
          [disabled]="busy()"
        >
          {{ "cancel" | i18n }}
        </button>
      </div>
    </bit-simple-dialog>
  `,
})
export class MultiwardenTransferDialogComponent {
  protected readonly data = inject<MultiwardenTransferDialogData>(DIALOG_DATA);
  private readonly dialogRef = inject<DialogRef>(DialogRef);
  private readonly transferService = inject(MultiwardenTransferService);
  private readonly toastService = inject(ToastService);
  private readonly i18nService = inject(I18nService);

  // With one other account there is nothing to choose.
  protected readonly target = signal<UserId | undefined>(
    this.data.targets.length === 1 ? this.data.targets[0].userId : undefined,
  );
  protected readonly busy = signal(false);
  protected readonly ready = computed(() => this.target() != null && !this.busy());

  protected async run(move: boolean) {
    const target = this.data.targets.find((account) => account.userId === this.target());
    if (target == null || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.dialogRef.disableClose = true;
    const { cipherId, source } = this.data;
    const result = await this.transferService.transfer(
      cipherId,
      source.userId,
      target.userId,
      move && this.data.canMove,
    );
    const done = result === TransferResult.Copied || result === TransferResult.Moved;
    this.toastService.showToast({
      variant: done ? "success" : result === TransferResult.OriginalKept ? "warning" : "error",
      message: this.i18nService.t(RESULT_MESSAGES[result], target.label),
    });
    await this.dialogRef.close();
  }
}
