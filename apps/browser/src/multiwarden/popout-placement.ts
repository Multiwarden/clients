/**
 * Multiwarden: keeps the extension's pop-out windows (passkeys, unlock, item pop-outs) where the
 * user can see them.
 *
 * Firefox places pop-outs itself, and with mixed display scaling (for example 125% on one monitor
 * and 100% on another) it can open them behind the browser, on another screen or straddling two
 * screens, so a passkey prompt seems to hang. Chromium browsers can do the same when the browser
 * window reports bounds that don't match the screen it is on.
 *
 * Two checks fix this:
 * - `popoutCorrection` runs in the background once the window exists, and moves a pop-out that
 *   isn't over the browser window that opened it to that window's top-right corner.
 * - `fitOnScreen` runs inside the pop-out, which knows its own screen, and pulls a window that
 *   sticks out past the screen's edges back onto it.
 */
export type WindowBounds = {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
};

const MARGIN_RIGHT = 15;
const MARGIN_TOP = 90;
/** How much of the pop-out must lie within the browser window to count as placed over it. */
const MIN_VISIBLE_FRACTION = 0.9;
/**
 * Slack for window frames: Windows reports a maximized window 8px past each screen edge, and
 * window managers add invisible resize borders.
 */
const FRAME_SLACK = 8;

function overlapFraction(inner: Required<WindowBounds>, outer: Required<WindowBounds>): number {
  const width = Math.max(
    0,
    Math.min(inner.left + inner.width, outer.left + outer.width) - Math.max(inner.left, outer.left),
  );
  const height = Math.max(
    0,
    Math.min(inner.top + inner.height, outer.top + outer.height) - Math.max(inner.top, outer.top),
  );
  const area = inner.width * inner.height;
  return area > 0 ? (width * height) / area : 1;
}

function complete(bounds: WindowBounds): bounds is Required<WindowBounds> {
  return bounds.left != null && bounds.top != null && bounds.width != null && bounds.height != null;
}

/**
 * Where to move `popout` so that it sits over `sender`, or `null` when it already does (or when
 * either window's bounds are unknown, as on some Wayland sessions that report 0,0).
 */
export function popoutCorrection(
  popout: WindowBounds,
  sender: WindowBounds,
): { left: number; top: number } | null {
  if (!complete(popout) || !complete(sender)) {
    return null;
  }
  if (sender.left === 0 && sender.top === 0) {
    return null;
  }
  if (overlapFraction(popout, sender) >= MIN_VISIBLE_FRACTION) {
    return null;
  }
  const left = Math.max(sender.left, sender.left + sender.width - popout.width - MARGIN_RIGHT);
  const top = sender.top + MARGIN_TOP;
  if (left === popout.left && top === popout.top) {
    return null;
  }
  return { left, top };
}

/** A screen's work area. `availLeft`/`availTop` are non-standard but present in Chromium and Firefox. */
export type ScreenBounds = {
  availLeft?: number;
  availTop?: number;
  availWidth: number;
  availHeight: number;
};

/**
 * Where to move a pop-out window so it lies entirely on `screen` (its work area, without the
 * taskbar), or `null` when it already does or the bounds are unknown. A window larger than the
 * screen is aligned to the screen's top-left corner.
 */
export function fitOnScreen(
  popout: WindowBounds,
  screen: ScreenBounds,
): { left: number; top: number } | null {
  if (
    !complete(popout) ||
    screen.availLeft == null ||
    screen.availTop == null ||
    !(screen.availWidth > 0) ||
    !(screen.availHeight > 0)
  ) {
    return null;
  }
  const clamp = (start: number, size: number, areaStart: number, areaSize: number) =>
    Math.max(areaStart, Math.min(start, areaStart + areaSize - size));
  const left = clamp(popout.left, popout.width, screen.availLeft, screen.availWidth);
  const top = clamp(popout.top, popout.height, screen.availTop, screen.availHeight);
  if (Math.abs(left - popout.left) <= FRAME_SLACK && Math.abs(top - popout.top) <= FRAME_SLACK) {
    return null;
  }
  return { left, top };
}

/**
 * Height of a pop-out's own frame (title bar and borders) in browsers that show pop-outs as bare
 * windows, as Chrome and Edge do.
 */
const BARE_FRAME_HEIGHT = 40;
/** Frames taller than this include browser UI such as an address bar or toolbar. */
const BROWSER_UI_THRESHOLD = 70;

/**
 * How much taller to make a pop-out so its page gets the room it would have in a bare pop-out
 * window, or 0 when no growth is needed.
 *
 * Vivaldi ignores the `popup` window type and gives pop-outs its full window UI: an address bar
 * and the extension toolbar. That UI takes its height from the page, which then gets cut off.
 */
export function browserUiExtraHeight(outerHeight: number, innerHeight: number): number {
  if (!(outerHeight > 0) || !(innerHeight > 0)) {
    return 0;
  }
  const frame = outerHeight - innerHeight;
  return frame > BROWSER_UI_THRESHOLD ? frame - BARE_FRAME_HEIGHT : 0;
}

let grownForBrowserUi = false;

/**
 * `browserUiExtraHeight` for this pop-out page, once: the first call returns the growth and later
 * calls return 0, so a pop-out that re-applies its size doesn't keep growing.
 */
export function takeBrowserUiExtraHeight(win: Pick<Window, "outerHeight" | "innerHeight">): number {
  if (grownForBrowserUi) {
    return 0;
  }
  grownForBrowserUi = true;
  return browserUiExtraHeight(win.outerHeight, win.innerHeight);
}
