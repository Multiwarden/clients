import { firstValueFrom } from "rxjs";

import { SyncService } from "../platform/sync/sync.service";
import { UserId } from "../types/guid";

import { getMultiAccountScope } from "./multi-account-scope";

/**
 * Multiwarden: syncs every unlocked account except the active one, which upstream syncs itself.
 * Accounts go one after the other, and one that fails doesn't stop the rest.
 *
 * @param options.minimumAge Skip accounts that synced less than this many milliseconds ago.
 * @returns The accounts that could not be synced.
 */
export async function syncOtherAccounts(
  syncService: Pick<SyncService, "fullSync" | "lastSync$">,
  force: boolean,
  options: { minimumAge?: number; onError?: (error: unknown) => void } = {},
): Promise<UserId[]> {
  const others = ((await getMultiAccountScope()?.unlockedAccounts()) ?? []).filter(
    (account) => !account.isActive,
  );
  const failed: UserId[] = [];
  for (const { userId } of others) {
    try {
      if (options.minimumAge != null) {
        const last = await firstValueFrom(syncService.lastSync$(userId));
        if (last != null && Date.now() - last.getTime() < options.minimumAge) {
          continue;
        }
      }
      await syncService.fullSync(force, { allowThrowOnError: true, multiwardenUserId: userId });
    } catch (error) {
      failed.push(userId);
      options.onError?.(error);
    }
  }
  return failed;
}
