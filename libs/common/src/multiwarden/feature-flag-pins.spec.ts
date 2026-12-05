import { FeatureFlag } from "../enums/feature-flag.enum";

import { MULTIWARDEN_PINNED_FLAGS, multiwardenPinnedFlag } from "./feature-flag-pins";

describe("Multiwarden feature flag pins", () => {
  it("keeps synchronized unlock and the new content script IPC channel off", () => {
    expect(multiwardenPinnedFlag(FeatureFlag.SharedUnlockPart2)).toBe(false);
    expect(multiwardenPinnedFlag(FeatureFlag.ContentScriptIpcChannelFramework)).toBe(false);
  });

  it("keeps the same layout for every account", () => {
    expect(multiwardenPinnedFlag(FeatureFlag.VFO1Foundation)).toBe(false);
  });

  it("leaves other flags to the server", () => {
    expect(multiwardenPinnedFlag(FeatureFlag.PM32009NewItemTypes)).toBeUndefined();
  });

  it("only pins flags that still exist", () => {
    const known = new Set<string>(Object.values(FeatureFlag));
    for (const key of Object.keys(MULTIWARDEN_PINNED_FLAGS)) {
      expect(known.has(key)).toBe(true);
    }
  });
});
