import { of } from "rxjs";

import { UserId } from "../types/guid";

import { MultiAccountScope, registerMultiAccountScope } from "./multi-account-scope";
import { syncOtherAccounts } from "./sync-other-accounts";

const [active, second, third] = ["active", "second", "third"] as UserId[];

describe("syncOtherAccounts", () => {
  const fullSync = jest.fn();
  const lastSync = new Map<UserId, Date | null>();
  const syncService = { fullSync, lastSync$: (id: UserId) => of(lastSync.get(id) ?? null) };

  beforeEach(() => {
    fullSync.mockReset().mockResolvedValue(true);
    lastSync.clear();
    registerMultiAccountScope({
      unlockedAccounts: async () =>
        [active, second, third].map((userId) => ({ userId, isActive: userId === active })),
    } as unknown as MultiAccountScope);
  });

  afterEach(() => registerMultiAccountScope(undefined));

  const synced = () => fullSync.mock.calls.map(([, options]) => options.multiwardenUserId);

  it("syncs every unlocked account but the active one", async () => {
    expect(await syncOtherAccounts(syncService, true)).toEqual([]);

    expect(synced()).toEqual([second, third]);
    expect(fullSync).toHaveBeenCalledWith(true, expect.anything());
  });

  it("goes on after an account that fails, and reports it", async () => {
    fullSync.mockRejectedValueOnce(new Error("offline"));
    const onError = jest.fn();

    expect(await syncOtherAccounts(syncService, false, { onError })).toEqual([second]);

    expect(synced()).toEqual([second, third]);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("skips accounts that synced recently", async () => {
    lastSync.set(second, new Date());
    lastSync.set(third, new Date(Date.now() - 5000));

    await syncOtherAccounts(syncService, false, { minimumAge: 1000 });

    expect(synced()).toEqual([third]);
  });

  it("does nothing without a scope", async () => {
    registerMultiAccountScope(undefined);

    await syncOtherAccounts(syncService, true);

    expect(fullSync).not.toHaveBeenCalled();
  });
});
