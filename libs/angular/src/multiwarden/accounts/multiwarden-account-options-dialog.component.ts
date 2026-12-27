import { DIALOG_DATA, DialogRef } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";

import { MAX_ACCOUNT_NAME_LENGTH } from "@bitwarden/common/multiwarden/account-options";
import {
  ButtonModule,
  CheckboxModule,
  DialogModule,
  FormFieldModule,
  TypographyModule,
} from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { MultiwardenAccount } from "../multiwarden-combined.service";
import { MultiwardenPlatform } from "../multiwarden-platform";

/** Multiwarden: the settings of one account: its own name, and whether websites suggest it (on clients with autofill). */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    CheckboxModule,
    DialogModule,
    FormFieldModule,
    TypographyModule,
    I18nPipe,
  ],
  template: `
    <form bit-dialog dialogSize="small" [formGroup]="form" (ngSubmit)="save()">
      <span bitDialogTitle class="tw-truncate">{{ account.email }}</span>
      <div bitDialogContent>
        <bit-form-field>
          <bit-label>{{ "multiwardenAccountName" | i18n }}</bit-label>
          <input
            bitInput
            id="multiwarden-account-options_input_name"
            type="text"
            formControlName="name"
            autocomplete="off"
            [attr.maxlength]="maxLength"
          />
          <bit-hint>{{ "multiwardenAccountNameHint" | i18n }}</bit-hint>
        </bit-form-field>
        @if (platform.offersAutofill) {
          <bit-form-control disableMargin>
            <input
              bitCheckbox
              id="multiwarden-account-options_input_autofill"
              type="checkbox"
              formControlName="autofill"
            />
            <bit-label for="multiwarden-account-options_input_autofill">{{
              "multiwardenAccountAutofill" | i18n
            }}</bit-label>
            <bit-hint>{{ "multiwardenAccountAutofillHint" | i18n }}</bit-hint>
          </bit-form-control>
        }
      </div>
      <ng-container bitDialogFooter>
        <button
          id="multiwarden-account-options_button_save"
          bitButton
          buttonType="primary"
          type="submit"
        >
          {{ "save" | i18n }}
        </button>
        <button
          id="multiwarden-account-options_button_cancel"
          bitButton
          buttonType="secondary"
          type="button"
          bitDialogClose
        >
          {{ "cancel" | i18n }}
        </button>
      </ng-container>
    </form>
  `,
})
export class MultiwardenAccountOptionsDialogComponent {
  protected readonly account = inject<MultiwardenAccount>(DIALOG_DATA);
  private readonly dialogRef = inject<DialogRef>(DialogRef);
  protected readonly platform = inject(MultiwardenPlatform);
  protected readonly maxLength = MAX_ACCOUNT_NAME_LENGTH;

  protected readonly form = new FormGroup({
    // Empty while the account has no name of its own.
    name: new FormControl(this.account.label === this.account.email ? "" : this.account.label, {
      nonNullable: true,
    }),
    autofill: new FormControl(this.account.autofill, { nonNullable: true }),
  });

  protected async save() {
    await this.platform.updateAccountOptions(this.account.userId, this.form.getRawValue());
    await this.dialogRef.close();
  }
}
