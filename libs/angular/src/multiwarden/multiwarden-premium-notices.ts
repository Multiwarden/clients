import { Observable, takeUntil } from "rxjs";

/**
 * Multiwarden: "Hide Premium notices", shared by the clients.
 *
 * Works with CSS so upstream templates stay untouched, except for a `data-multiwarden-premium`
 * marker on the few upsell callouts that have no component of their own. Upgrade buttons with a
 * stable id (the Health tab's "Upgrade to view passwords") and menu items that only lead to an
 * upgrade (they carry a Premium badge, such as "Archive" without Premium) are hidden too.
 */
const HIDE_PREMIUM_CLASS = "multiwarden-hide-premium";
const STYLE_ID = "multiwarden-premium-styles";

const STYLES = `
html.${HIDE_PREMIUM_CLASS} app-premium-badge,
html.${HIDE_PREMIUM_CLASS} billing-premium-upgrade-nudge,
html.${HIDE_PREMIUM_CLASS} [data-multiwarden-premium],
html.${HIDE_PREMIUM_CLASS} bit-item:has(> #health-overview_button_upgrade),
html.${HIDE_PREMIUM_CLASS} [bitMenuItem]:has(app-premium-badge),
html.${HIDE_PREMIUM_CLASS} [bitmenuitem]:has(app-premium-badge) {
  display: none !important;
}
`;

/** Hides Premium upgrade notices in `doc` whenever `hide$` is true, until `destroy$` emits. */
export function applyMultiwardenHidePremium(
  hide$: Observable<boolean>,
  destroy$: Observable<void>,
  doc: Document = document,
): void {
  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLES;
    doc.head.appendChild(style);
  }
  hide$.pipe(takeUntil(destroy$)).subscribe((hide) => {
    doc.documentElement.classList.toggle(HIDE_PREMIUM_CLASS, hide);
  });
}
