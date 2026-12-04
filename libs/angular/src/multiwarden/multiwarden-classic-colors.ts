import { Observable, takeUntil } from "rxjs";

/**
 * Multiwarden: the "Bitwarden colours" setting, shared by the clients.
 *
 * The Multiwarden palette (libs/components/src/multiwarden/multiwarden-theme.css and the
 * `legacy-theme.scss` overrides) only applies while <html> lacks this class, so adding it brings
 * back Bitwarden's own colours in both light and dark mode.
 */
export const MULTIWARDEN_CLASSIC_COLORS_CLASS = "multiwarden-classic";

/** Shows Bitwarden's colours in `doc` whenever `classic$` is true, until `destroy$` emits. */
export function applyMultiwardenClassicColors(
  classic$: Observable<boolean>,
  destroy$: Observable<void>,
  doc: Document = document,
): void {
  classic$.pipe(takeUntil(destroy$)).subscribe((classic) => {
    doc.documentElement.classList.toggle(MULTIWARDEN_CLASSIC_COLORS_CLASS, classic);
  });
}
