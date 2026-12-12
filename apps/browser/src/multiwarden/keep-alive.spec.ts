import { Subject } from "rxjs";

import { KEEP_ALIVE_INTERVAL_MS, keepServiceWorkerAlive } from "./keep-alive";

describe("keepServiceWorkerAlive", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("pings while an account is unlocked and stops when none is", () => {
    const unlocked$ = new Subject<boolean>();
    const ping = jest.fn().mockResolvedValue(undefined);
    const subscription = keepServiceWorkerAlive(unlocked$, ping);

    unlocked$.next(false);
    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 3);
    expect(ping).not.toHaveBeenCalled();

    unlocked$.next(true);
    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 3);
    expect(ping).toHaveBeenCalledTimes(3);

    unlocked$.next(false);
    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 3);
    expect(ping).toHaveBeenCalledTimes(3);

    subscription.unsubscribe();
  });

  it("keeps pinging when a ping fails", async () => {
    const unlocked$ = new Subject<boolean>();
    const ping = jest.fn().mockRejectedValue(new Error("context invalidated"));
    keepServiceWorkerAlive(unlocked$, ping);

    unlocked$.next(true);
    jest.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 2);
    await Promise.resolve();
    expect(ping).toHaveBeenCalledTimes(2);
  });
});
