import { inject } from "@angular/core";
import { ActivatedRouteSnapshot, CanActivateFn } from "@angular/router";
import { firstValueFrom, Observable } from "rxjs";

import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import { UserId } from "@bitwarden/common/types/guid";
import { CenterPositionStrategy, DialogService } from "@bitwarden/components";

import {
  MultiwardenChooseAccountDialogComponent,
  MultiwardenChooseAccountDialogData,
} from "./multiwarden-choose-account-dialog.component";
import { MultiwardenCombinedService } from "./multiwarden-combined.service";

/**
 * Multiwarden: before an item page (view, edit, clone, attachments, edit Send, ...) opens in
 * combined mode, make the item's account active, so the page loads it from that account.
 */
export const multiwardenCipherOwnerGuard: CanActivateFn = async (route: ActivatedRouteSnapshot) => {
  // Sends are owned by an account the same way ciphers are.
  const itemId = route.queryParamMap.get("cipherId") ?? route.queryParamMap.get("sendId");
  // A window that autofill opened says whose item it is.
  const ownerId = route.queryParamMap.get("multiwardenUserId");
  const combined = inject(MultiwardenCombinedService);
  if (itemId && ownerId) {
    await combined.prepareForOwner(itemId, ownerId as UserId);
  } else if (itemId) {
    await combined.prepareFor(itemId);
  }
  return true;
};

/**
 * Multiwarden: in combined mode, a new item or Send first asks which account it goes into, then
 * opens Bitwarden's normal form with that account active. A file Send needs Premium, so there only
 * the accounts that have it can be chosen.
 */
export const multiwardenNewItemTargetGuard: CanActivateFn = async (
  route: ActivatedRouteSnapshot,
) => {
  // Passkey and clone flows already know their account.
  if (
    route.queryParamMap.has("sessionId") ||
    route.queryParamMap.has("cipherId") ||
    route.queryParamMap.has("sendId")
  ) {
    return true;
  }
  const billing = inject(BillingAccountProfileStateService);
  const isFileSend =
    route.routeConfig?.path === "add-send" &&
    route.queryParamMap.get("type") === String(SendType.File);
  return multiwardenChooseNewItemAccount(
    inject(MultiwardenCombinedService),
    inject(DialogService),
    isFileSend ? (userId) => billing.hasPremiumFromAnySource$(userId) : undefined,
  );
};

/**
 * Multiwarden: in combined mode, asks which account a new item goes into and makes it active.
 * Resolves to false when the user cancels; true when there was nothing to ask or an account
 * was chosen. For clients that open the new-item form without a route (desktop). With `allowed`,
 * only the accounts it holds for can be chosen; without any, Bitwarden's form says what is missing.
 */
export async function multiwardenChooseNewItemAccount(
  combined: MultiwardenCombinedService,
  dialogService: DialogService,
  allowed?: (userId: UserId) => Observable<boolean>,
): Promise<boolean> {
  if (!(await firstValueFrom(combined.enabled$))) {
    return true;
  }
  const unlocked = (await firstValueFrom(combined.accounts$)).filter((a) => a.unlocked);
  if (unlocked.length < 2) {
    return true;
  }
  let accounts = unlocked;
  if (allowed) {
    const results = await Promise.all(unlocked.map((a) => firstValueFrom(allowed(a.userId))));
    accounts = unlocked.filter((_, index) => results[index]);
    if (accounts.length === 0) {
      return true;
    }
  }

  return (await askForAccount(combined, dialogService, { accounts })) != null;
}

/**
 * Multiwarden: "Delete account" is about the active account, which combined mode doesn't show. Asks
 * which account to delete and makes it active. Resolves to false when the user cancels.
 */
export async function multiwardenChooseAccountToDelete(
  combined: MultiwardenCombinedService,
  dialogService: DialogService,
): Promise<boolean> {
  if (!(await firstValueFrom(combined.enabled$))) {
    return true;
  }
  const accounts = (await firstValueFrom(combined.accounts$)).filter((a) => a.unlocked);
  if (accounts.length < 2) {
    return true;
  }
  const userId = await askForAccount(combined, dialogService, { accounts, purpose: "delete" });
  // Never go on with another account, should activating the chosen one have failed.
  return userId != null && (await firstValueFrom(combined.activeAccount$))?.userId === userId;
}

/** Asks which account, and makes it active. */
async function askForAccount(
  combined: MultiwardenCombinedService,
  dialogService: DialogService,
  data: MultiwardenChooseAccountDialogData,
): Promise<UserId | undefined> {
  const dialogRef = dialogService.open<UserId | undefined>(
    MultiwardenChooseAccountDialogComponent,
    { positionStrategy: new CenterPositionStrategy(), data },
  );
  const userId = await firstValueFrom(dialogRef.closed);
  if (userId) {
    await combined.activate(userId);
  }
  return userId;
}
