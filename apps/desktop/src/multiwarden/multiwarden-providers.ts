import { APP_INITIALIZER } from "@angular/core";
import { NEVER } from "rxjs";

import {
  applyMultiwardenClassicColors,
  applyMultiwardenHidePremium,
  MultiwardenPlatform,
} from "@bitwarden/angular/multiwarden";
import { SafeProvider, safeProvider } from "@bitwarden/angular/platform/utils/safe-provider";
import { SafeInjectionToken } from "@bitwarden/angular/services/injection-tokens";
import { CompactModeService } from "@bitwarden/components";
import { MultiwardenTransferAction, VAULT_ROW_ACTIONS } from "@bitwarden/vault";

import { DesktopMultiwardenPlatform } from "./desktop-multiwarden-platform";
import { applyMultiwardenCompactLayout } from "./multiwarden-compact-layout";
import { MultiwardenSettingsService } from "./multiwarden-settings.service";

/** Multiwarden: everything the desktop app adds to its root providers. */
export const MULTIWARDEN_DESKTOP_PROVIDERS: SafeProvider[] = [
  safeProvider({
    provide: MultiwardenPlatform,
    useClass: DesktopMultiwardenPlatform,
    deps: [],
  }),
  // "Copy or move to account" in an item's menu.
  safeProvider({
    provide: VAULT_ROW_ACTIONS,
    useFactory: (transfer: MultiwardenTransferAction) => [transfer.rowAction],
    deps: [MultiwardenTransferAction],
  }),
  safeProvider({
    provide: APP_INITIALIZER as SafeInjectionToken<() => void>,
    useFactory: (settings: MultiwardenSettingsService) => () =>
      applyMultiwardenHidePremium(settings.setting$("hidePremiumNotices"), NEVER),
    deps: [MultiwardenSettingsService],
    multi: true,
  }),
  safeProvider({
    provide: APP_INITIALIZER as SafeInjectionToken<() => void>,
    useFactory: (settings: MultiwardenSettingsService) => () =>
      applyMultiwardenClassicColors(settings.setting$("classicColors"), NEVER),
    deps: [MultiwardenSettingsService],
    multi: true,
  }),
  // Compact layout: the design system's compact mode, driven by Multiwarden's settings.
  safeProvider({
    provide: CompactModeService,
    useFactory: (settings: MultiwardenSettingsService): CompactModeService => ({
      enabled$: settings.setting$("compactLayout"),
    }),
    deps: [MultiwardenSettingsService],
  }),
  safeProvider({
    provide: APP_INITIALIZER as SafeInjectionToken<() => void>,
    useFactory: (settings: MultiwardenSettingsService) => () =>
      applyMultiwardenCompactLayout(settings.setting$("compactLayout"), NEVER),
    deps: [MultiwardenSettingsService],
    multi: true,
  }),
];
