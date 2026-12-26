import {
  POPUP_THEME_STORAGE_KEY,
  POPUP_WIDTH_STORAGE_KEY,
  PopupWidthOptions,
  isPopupLocation,
  parsePopupWidthOption,
} from "../../browser/popup-view";

/**
 * Styles the popup's static shell (`index.ejs`) before the app runs. `popup/main.ts` calls this,
 * then loads the app after the document's `load` event, so this module runs while Chrome is still
 * withholding the popup and must stay free of app imports.
 */

/** Whether this document is the action popup, as opposed to the same page opened in a tab. */
function isActionPopup(): boolean {
  // Multiwarden: go by the URL, as `PopupSizeService` does, and rule out only a page the browser
  // lists as a tab. Asking whether the browser lists this page as the popup left the shell
  // unsized wherever it doesn't (Chromium-based browsers that host popups their own way): the
  // popup opened as a narrow strip around the spinner and widened only once the app had loaded.
  if (!isPopupLocation(window.location.href)) {
    return false;
  }
  return globalThis.chrome?.extension?.getViews?.({ type: "tab" }).includes(window) !== true;
}

/**
 * Sizes and themes the shell from the `localStorage` copies `PopupSizeService` and
 * `PopupThemeService` keep, read synchronously because Chrome takes its first frame and sizes the
 * popup once, when it shows it. With no width stored it uses the default, since an unsized popup
 * shrinks to fit the spinner. Cosmetic only; the app applies both itself once it runs.
 */
export function styleShell() {
  try {
    // A tab has no fixed width; `PopupSizeService` makes the same distinction.
    if (isActionPopup()) {
      const option = parsePopupWidthOption(localStorage.getItem(POPUP_WIDTH_STORAGE_KEY));
      document.body.style.width = `${PopupWidthOptions[option ?? "default"]}px`;
    }

    // Resolves the theme the way `AngularThemingService` does: anything other than an explicit
    // light or dark, including nothing stored yet, follows the OS like the `system` default.
    let theme = localStorage.getItem(POPUP_THEME_STORAGE_KEY);
    if (theme !== "light" && theme !== "dark") {
      theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    document.documentElement.classList.add(`theme_${theme}`);
  } catch {
    // Leave the shell unstyled rather than block the app from loading.
  }
}
