import { inject, Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { map, Observable, of, takeUntil } from "rxjs";

import { CompactModeService } from "@bitwarden/components";

/**
 * Multiwarden: the desktop app's compact layout.
 *
 * Turns on the design system's compact mode (the `tw-bit-compact` body class, which components
 * style with the `bit-compact:` variant) and tightens the vault page itself: table cells, page
 * gutters and the side navigation. The vault list has rows of a fixed height: this file shortens
 * those of the layout in use, and `vaultTableRowHeight()` in libs/vault those of Bitwarden's new
 * layout (`VFO1Foundation`), which Multiwarden keeps off. Both read `CompactModeService`.
 */
const COMPACT_BODY_CLASS = "tw-bit-compact";
const STYLE_ID = "multiwarden-compact-styles";

/**
 * The height (px) of a vault list row in the compact layout: two lines of text or a 40px button,
 * plus the 1px line below it. Bitwarden's is 76.5.
 */
const COMPACT_ROW_HEIGHT = 52;

const STYLES = `
body.${COMPACT_BODY_CLASS} app-vault-list td[bitCell] {
  height: ${COMPACT_ROW_HEIGHT - 1}px;
  padding-top: 0;
  padding-bottom: 0;
}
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

/**
 * The row height the vault list's virtual scrolling counts with: `normal`, or the compact
 * layout's. Must be called in an injection context (a field initializer).
 */
export function vaultListRowHeight(normal: number): Signal<number> {
  const compactMode = inject(CompactModeService, { optional: true });
  return toSignal(
    (compactMode?.enabled$ ?? of(false)).pipe(
      map((compact) => (compact ? COMPACT_ROW_HEIGHT : normal)),
    ),
    { initialValue: normal },
  );
}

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
