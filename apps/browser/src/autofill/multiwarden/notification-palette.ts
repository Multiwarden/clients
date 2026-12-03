/**
 * Multiwarden: the Multiwarden palette (indigo brand, zinc greys) for the save-password bar and
 * the other web-page components built with Lit. `constants/styles.ts` passes its light and dark
 * theme objects here once, before exporting them, so upstream's values stay untouched.
 */

type Palette = Record<string, unknown>;

const light: Palette = {
  shadow: `rgba(161 161 170)`,
  primary: {
    100: `rgba(226, 226, 253)`,
    300: `rgba(169, 168, 247)`,
    600: `rgba(76, 70, 221)`,
    700: `rgba(63, 56, 194)`,
  },
  secondary: {
    100: `rgba(228, 228, 231)`,
    300: `rgba(161, 161, 170)`,
    500: `rgba(113, 113, 122)`,
    600: `rgba(82, 82, 91)`,
    700: `rgba(63, 63, 70)`,
  },
  info: {
    100: `rgba(226, 226, 253)`,
    600: `rgba(138, 134, 242)`,
    700: `rgba(46, 45, 123)`,
  },
  art: { primary: `rgba(28, 26, 72)` },
  text: { main: `rgba(24, 24, 27)`, muted: `rgba(113, 113, 122)` },
  background: {
    alt: `rgba(244, 244, 245)`,
    alt2: `rgba(76, 70, 221)`,
    alt3: `rgba(63, 56, 194)`,
    alt4: `rgba(28, 26, 72)`,
  },
  brandLogo: `rgba(76, 70, 221)`,
};

const dark: Palette = {
  primary: {
    100: `rgba(46, 45, 123)`,
    300: `rgba(63, 56, 194)`,
    600: `rgba(138, 134, 242)`,
    700: `rgba(202, 202, 251)`,
  },
  secondary: {
    100: `rgba(39, 39, 42)`,
    300: `rgba(82, 82, 91)`,
    500: `rgba(113, 113, 122)`,
    600: `rgba(161, 161, 170)`,
    700: `rgba(212, 212, 216)`,
  },
  info: {
    100: `rgba(46, 45, 123)`,
    600: `rgba(138, 134, 242)`,
    700: `rgba(226, 226, 253)`,
  },
  art: { primary: `rgba(244, 244, 245)` },
  text: {
    main: `rgba(244, 244, 245)`,
    muted: `rgba(161, 161, 170)`,
    contrast: `rgba(9, 9, 11)`,
  },
  background: {
    DEFAULT: `rgba(24, 24, 27)`,
    alt: `rgba(9, 9, 11)`,
    alt2: `rgba(39, 39, 42)`,
    alt3: `rgba(63, 63, 70)`,
    alt4: `rgba(9, 9, 11)`,
  },
  passwordNumber: `rgba(138, 134, 242)`,
};

function merge(target: Palette, source: Palette): void {
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "object" && value !== null && typeof target[key] === "object") {
      merge(target[key] as Palette, value as Palette);
    } else {
      target[key] = value;
    }
  }
}

/** Re-colours the given theme objects in place. */
export function applyMultiwardenPalette(lightTheme: object, darkTheme: object): void {
  merge(lightTheme as Palette, light);
  merge(darkTheme as Palette, dark);
}
