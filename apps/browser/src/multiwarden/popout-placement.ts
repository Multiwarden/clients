/**
 * Multiwarden: keeps the extension's pop-out windows (passkeys, unlock, item pop-outs) where the
 * user can see them.
 *
 * Firefox places pop-outs itself, and with mixed display scaling (for example 125% on one monitor
 * and 100% on another) it can open them behind the browser or on another screen, so a passkey
 * prompt seems to hang. Once the window exists, this checks whether it overlaps the browser
 * window that opened it, and moves it to the browser window's top-right corner when it doesn't.
 */
export type WindowBounds = {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
};

const MARGIN_RIGHT = 15;
const MARGIN_TOP = 90;
/** How much of the pop-out must lie within the browser window to count as visible. */
const MIN_VISIBLE_FRACTION = 0.5;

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
  return (
    bounds.left != null && bounds.top != null && bounds.width != null && bounds.height != null
  );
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
  return {
    left: Math.max(sender.left, sender.left + sender.width - popout.width - MARGIN_RIGHT),
    top: sender.top + MARGIN_TOP,
  };
}
