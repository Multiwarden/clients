import { Observable, takeUntil } from "rxjs";

/**
 * Multiwarden: the desktop app's compact layout.
 *
 * Turns on the design system's compact mode (the `tw-bit-compact` body class, which components
 * style with the `bit-compact:` variant) and tightens the vault page itself: table cells, page
 * gutters and the side navigation. Shorter table rows come from `vaultTableRowHeight()` in
 * libs/vault, which reads the same `CompactModeService`.
 */
const COMPACT_BODY_CLASS = "tw-bit-compact";
const STYLE_ID = "multiwarden-compact-styles";

const STYLES = `
body.${COMPACT_BODY_CLASS} bit-table-v2 [role="cell"] {
  padding-top: 0.25rem;
  padding-bottom: 0.25rem;
}
body.${COMPACT_BODY_CLASS} app-vault-v3 .tw-px-8,
body.${COMPACT_BODY_CLASS} app-vault-list-table .tw-px-8 {
  padding-left: 1rem;
  padding-right: 1rem;
}
body.${COMPACT_BODY_CLASS} app-vault-list-table .tw-pb-6 {
  padding-bottom: 0.75rem;
}
body.${COMPACT_BODY_CLASS} app-header {
  --multiwarden-compact: 1;
}
body.${COMPACT_BODY_CLASS} bit-nav-item a,
body.${COMPACT_BODY_CLASS} bit-nav-item button,
body.${COMPACT_BODY_CLASS} bit-nav-group a,
body.${COMPACT_BODY_CLASS} bit-nav-group button {
  padding-top: 0.125rem;
  padding-bottom: 0.125rem;
}
`;

/** Applies the compact layout to `doc` whenever `compact$` is true, until `destroy$` emits. */
export function applyMultiwardenCompactLayout(
  compact$: Observable<boolean>,
  destroy$: Observable<void>,
  doc: Document = document,
): void {
  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLES;
    doc.head.appendChild(style);
  }
  compact$.pipe(takeUntil(destroy$)).subscribe((compact) => {
    doc.body.classList.toggle(COMPACT_BODY_CLASS, compact);
  });
}
