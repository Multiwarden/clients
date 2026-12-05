import { AllowedFeatureFlagTypes, FeatureFlag } from "../enums/feature-flag.enum";

/**
 * Multiwarden: feature flags whose value Multiwarden decides, whatever the server sends.
 *
 * Bitwarden turns new features on from its server (`/api/config`), and Vaultwarden sends flags of
 * its own. When Bitwarden enables a risky feature, every client that talks to that server gets it
 * at once, including Multiwarden, even though the feature was never tested with several unlocked
 * accounts. These pins keep such features off until Multiwarden has tested them.
 *
 * Each pin names the reason. Remove a pin once the feature works with Multiwarden; a flag that
 * upstream deletes from `FeatureFlag` must be removed here too (the type check will say so).
 *
 * A developer override (`GLOBAL_FEATURE_FLAG_OVERRIDES`) still wins, so a pinned feature can be
 * tried locally.
 */
export const MULTIWARDEN_PINNED_FLAGS: Partial<Record<FeatureFlag, AllowedFeatureFlagTypes>> = {
  // Synchronized unlock between the extension, the web vault and the desktop app. Bitwarden paused
  // it on 25 Nov 2026 after it broke login, unlock and autofill in the 2026.11.0 extension, and
  // it shares one account's unlock state, which Multiwarden's several unlocked accounts do not
  // expect.
  [FeatureFlag.SharedUnlockPart2]: false,
  // New content script IPC channel. In 2026.11.0 it failed to connect on Chrome for macOS
  // (bitwarden/clients#25001), and the inline menu depends on content scripts.
  [FeatureFlag.ContentScriptIpcChannelFramework]: false,
  // The extension's vault health reports. Multiwarden shows them to every account (see
  // apps/browser/src/multiwarden/health-for-everyone.ts), so they don't wait for the server.
  [FeatureFlag.BrowserExtensionHealthReport]: true,
  // Bitwarden's new layout (the extension's two-bar header with the logo, the desktop app's and
  // web vault's new navigation). Bitwarden's server turns it on for some accounts and not others,
  // so the layout changed when you switched accounts. Off for every account until Multiwarden has
  // tested the new desktop and web pages it brings.
  [FeatureFlag.VFO1Foundation]: false,
};

/** The pinned value of `key`, or `undefined` when Multiwarden leaves it to the server. */
export function multiwardenPinnedFlag(key: FeatureFlag): AllowedFeatureFlagTypes | undefined {
  return Object.prototype.hasOwnProperty.call(MULTIWARDEN_PINNED_FLAGS, key)
    ? MULTIWARDEN_PINNED_FLAGS[key]
    : undefined;
}
