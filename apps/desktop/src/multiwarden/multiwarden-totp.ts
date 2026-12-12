import { firstValueFrom, of, switchMap } from "rxjs";

import { MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";

/**
 * Multiwarden: whether a verification code may be copied for an item, decided by the item's own
 * account (spec: multi-account-totp). In combined mode the item's account is made active first, so
 * the code and the Premium check both come from the account that owns the item.
 */
export async function multiwardenCanCopyTotp(
  cipher: { id?: string | null; organizationUseTotp?: boolean; login?: { hasTotp?: boolean } },
  combined: Pick<MultiwardenCombinedService, "prepareFor">,
  accountService: Pick<AccountService, "activeAccount$">,
  billing: Pick<BillingAccountProfileStateService, "hasPremiumFromAnySource$">,
): Promise<boolean> {
  if (!cipher.login?.hasTotp) {
    return false;
  }
  await combined.prepareFor(cipher.id);
  if (cipher.organizationUseTotp) {
    return true;
  }
  return await firstValueFrom(
    accountService.activeAccount$.pipe(
      switchMap((account) => (account ? billing.hasPremiumFromAnySource$(account.id) : of(false))),
    ),
  );
}
