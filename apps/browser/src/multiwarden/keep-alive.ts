import {
  EMPTY,
  Observable,
  Subscription,
  distinctUntilChanged,
  interval,
  map,
  switchMap,
} from "rxjs";

/** How often to call the extension API; Chrome stops an idle service worker after 30 seconds. */
export const KEEP_ALIVE_INTERVAL_MS = 20_000;

/**
 * Keeps the Manifest V3 service worker running while any account is unlocked.
 *
 * Chrome stops an extension's service worker after 30 seconds without extension events or API
 * calls. The popup reads part of its state (the view cache, decrypted folders and collections)
 * through the background, so after a stopped worker the popup waits for the whole background to
 * start again, and the vault opens with a loading state instead of straight away. Each extension
 * API call resets Chrome's idle timer, so a cheap call every 20 seconds keeps the worker, and the
 * state it holds in memory, alive. Locked or logged out, the worker may stop as usual.
 */
export function keepServiceWorkerAlive(
  unlocked$: Observable<boolean>,
  ping: () => Promise<unknown> = () => chrome.runtime.getPlatformInfo(),
): Subscription {
  return unlocked$
    .pipe(
      distinctUntilChanged(),
      switchMap((unlocked) => (unlocked ? interval(KEEP_ALIVE_INTERVAL_MS) : EMPTY)),
      map(() => ping().catch((): void => undefined)),
    )
    .subscribe();
}
