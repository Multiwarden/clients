import { Subject } from "rxjs";

import {
  applyMultiwardenClassicColors,
  MULTIWARDEN_CLASSIC_COLORS_CLASS,
} from "./multiwarden-classic-colors";

describe("applyMultiwardenClassicColors", () => {
  afterEach(() => document.documentElement.classList.remove(MULTIWARDEN_CLASSIC_COLORS_CLASS));

  it("keeps the Multiwarden palette by default and toggles Bitwarden's colours", () => {
    const classic$ = new Subject<boolean>();
    const destroy$ = new Subject<void>();
    const html = document.documentElement;

    applyMultiwardenClassicColors(classic$, destroy$);
    expect(html.classList.contains(MULTIWARDEN_CLASSIC_COLORS_CLASS)).toBe(false);

    classic$.next(true);
    expect(html.classList.contains(MULTIWARDEN_CLASSIC_COLORS_CLASS)).toBe(true);

    classic$.next(false);
    expect(html.classList.contains(MULTIWARDEN_CLASSIC_COLORS_CLASS)).toBe(false);

    destroy$.next();
    classic$.next(true);
    expect(html.classList.contains(MULTIWARDEN_CLASSIC_COLORS_CLASS)).toBe(false);
  });
});
