import { Injectable, inject } from "@angular/core";
import { Observable, distinctUntilChanged, map, of, shareReplay } from "rxjs";

import {
  AccountOptions,
  AccountOptionsMap,
  withAccountOptions,
} from "@bitwarden/common/multiwarden/account-options";
import {
  DESKTOP_SETTINGS_DISK,
  KeyDefinition,
  StateProvider,
} from "@bitwarden/common/platform/state";
import { UserId } from "@bitwarden/common/types/guid";

/**
 * Multiwarden: settings that only exist in Multiwarden, the same for every account.
 *
 * They are kept in the renderer's ordinary state storage, not in the Electron main process, so
 * nothing here depends on the desktop runtime.
 */
export type MultiwardenDesktopSettings = {
  /** The vault shows every unlocked account's items together (chosen in the account menu). */
  combinedMode: boolean;
  /** Hide Premium upgrade callouts, spotlights and badges. */
  hidePremiumNotices: boolean;
  /** Denser vault tables, navigation and page padding (compact mode). */
  compactLayout: boolean;
  /** Use Bitwarden's own colours instead of the Multiwarden palette. */
  classicColors: boolean;
  /** What the user set per account, such as its own name. Stays on this device. */
  accounts: AccountOptionsMap;
};

export const DEFAULT_MULTIWARDEN_DESKTOP_SETTINGS: MultiwardenDesktopSettings = Object.freeze({
  combinedMode: false,
  hidePremiumNotices: false,
  compactLayout: false,
  classicColors: false,
  accounts: Object.freeze({}),
});

const MULTIWARDEN_SETTINGS = new KeyDefinition<Partial<MultiwardenDesktopSettings>>(
  DESKTOP_SETTINGS_DISK,
  "multiwardenSettings",
  { deserializer: (settings) => settings },
);

@Injectable({ providedIn: "root" })
export class MultiwardenSettingsService {
  // Optional so that upstream component tests, which provide only what their page needs, still
  // work; without state the defaults apply.
  private readonly state = inject(StateProvider, { optional: true })?.getGlobal(
    MULTIWARDEN_SETTINGS,
  );

  readonly settings$: Observable<MultiwardenDesktopSettings> = (
    this.state?.state$ ?? of(null)
  ).pipe(
    map((stored) => ({ ...DEFAULT_MULTIWARDEN_DESKTOP_SETTINGS, ...(stored ?? {}) })),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  setting$<K extends keyof MultiwardenDesktopSettings>(
    key: K,
  ): Observable<MultiwardenDesktopSettings[K]> {
    return this.settings$.pipe(
      map((settings) => settings[key]),
      distinctUntilChanged(),
    );
  }

  async update(changes: Partial<MultiwardenDesktopSettings>): Promise<void> {
    await this.state?.update((stored) => ({ ...(stored ?? {}), ...changes }));
  }

  async updateAccountOptions(userId: UserId, changes: AccountOptions): Promise<void> {
    await this.state?.update((stored) => ({
      ...(stored ?? {}),
      accounts: withAccountOptions(stored?.accounts ?? {}, userId, changes),
    }));
  }
}
