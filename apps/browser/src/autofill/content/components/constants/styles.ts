import { Theme } from "@bitwarden/common/platform/enums";

import { IconProps } from "../common-types";

const lightTheme = {
  transparent: {
    hover: `rgb(0 0 0 / 0.02)`,
  },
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
  success: {
    100: `rgba(219, 229, 246)`,
    600: `rgba(121, 161, 233)`,
    700: `rgba(26, 65, 172)`,
  },
  danger: {
    100: `rgba(255, 236, 239)`,
    600: `rgba(203, 38, 58)`,
    700: `rgba(149, 27, 42)`,
  },
  warning: {
    100: `rgba(255, 248, 228)`,
    600: `rgba(255, 191, 0)`,
    700: `rgba(172, 88, 0)`,
  },
  info: {
    100: `rgba(226, 226, 253)`,
    600: `rgba(138, 134, 242)`,
    700: `rgba(46, 45, 123)`,
  },
  art: {
    primary: `rgba(28, 26, 72)`,
    accent: `rgba(44, 221, 223)`,
  },
  text: {
    main: `rgba(24, 24, 27)`,
    muted: `rgba(113, 113, 122)`,
    contrast: `rgba(255, 255, 255)`,
    alt2: `rgba(255, 255, 255)`,
    code: `rgba(192, 17, 118)`,
  },
  background: {
    DEFAULT: `rgba(255, 255, 255)`,
    alt: `rgba(244, 244, 245)`,
    alt2: `rgba(76, 70, 221)`,
    alt3: `rgba(63, 56, 194)`,
    alt4: `rgba(28, 26, 72)`,
  },
  brandLogo: `rgba(76, 70, 221)`,
  passwordSpecial: `rgba(184, 0, 23)`,
  passwordNumber: `rgba(20, 82, 193)`,
};

const darkTheme = {
  transparent: {
    hover: `rgb(255 255 255 / 0.02)`,
  },
  shadow: `rgba(0, 0, 0)`,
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
  success: {
    100: `rgba(11, 111, 21)`,
    600: `rgba(107, 241, 120)`,
    700: `rgba(191, 236, 195)`,
  },
  danger: {
    100: `rgba(149, 27, 42)`,
    600: `rgba(255, 78, 99)`,
    700: `rgba(255, 236, 239)`,
  },
  warning: {
    100: `rgba(172, 88, 0)`,
    600: `rgba(255, 191, 0)`,
    700: `rgba(255, 248, 228)`,
  },
  info: {
    100: `rgba(46, 45, 123)`,
    600: `rgba(138, 134, 242)`,
    700: `rgba(226, 226, 253)`,
  },
  art: {
    primary: `rgba(244, 244, 245)`,
    accent: `rgba(44, 221, 233)`,
  },
  text: {
    main: `rgba(244, 244, 245)`,
    muted: `rgba(161, 161, 170)`,
    contrast: `rgba(9, 9, 11)`,
    alt2: `rgba(255, 255, 255)`,
    code: `rgba(255, 143, 208)`,
  },
  background: {
    DEFAULT: `rgba(24, 24, 27)`,
    alt: `rgba(9, 9, 11)`,
    alt2: `rgba(39, 39, 42)`,
    alt3: `rgba(63, 63, 70)`,
    alt4: `rgba(9, 9, 11)`,
  },
  brandLogo: `rgba(255, 255, 255)`,
  passwordSpecial: `rgba(255, 141, 133)`,
  passwordNumber: `rgba(138, 134, 242)`,
};

export const themes = {
  light: lightTheme,
  dark: darkTheme,

  // For compatibility
  system: lightTheme,
};

export const spacing = {
  4: `16px`,
  3: `12px`,
  2: `8px`,
  "1.5": `6px`,
  1: `4px`,
};

export const border = {
  radius: {
    large: `8px`,
    full: `9999px`,
  },
};

export const typography = {
  body1: `
    line-height: 24px;
    font-family: Inter, sans-serif;
    font-size: 16px;
  `,
  body2: `
    line-height: 20px;
    font-family: Inter, sans-serif;
    font-size: 14px;
  `,
  helperMedium: `
    line-height: 16px;
    font-family: Inter, sans-serif;
    font-size: 12px;
  `,
};

export const ruleNames = {
  fill: "fill",
  stroke: "stroke",
} as const;

type RuleName = (typeof ruleNames)[keyof typeof ruleNames];

/*
 * `color` is an intentionally generic name here, since either fill or stroke may apply, due to
 * inconsistent SVG construction. This consequently precludes dynamic multi-colored icons here.
 */
export const buildIconColorRule = (color: string, rule: RuleName = ruleNames.fill) => `
  ${rule}: ${color};
`;

export const resolveIconColor = ({ color, disabled, theme }: IconProps) =>
  disabled ? themes[theme].secondary["300"] : color || themes[theme].text.main;

export const animations = {
  spin: `
    0% {
      transform: rotate(0deg);
    }
    100% {
      transform: rotate(359deg);
    }
  `,
};

export function scrollbarStyles(theme: Theme, color?: { thumb?: string; track?: string }) {
  const thumbColor = color?.thumb || themes[theme].secondary["500"];
  const trackColor = color?.track || themes[theme].background.alt;

  return {
    /* FireFox & Chrome support */
    default: `
      scrollbar-color: ${thumbColor} ${trackColor};
    `,
    /* Safari Support */
    safari: `
      ::-webkit-scrollbar {
        overflow: auto;
      }
      ::-webkit-scrollbar-thumb {
        border-width: 4px;
        border-style: solid;
        border-radius: 0.5rem;
        border-color: transparent;
        background-clip: content-box;
        background-color: ${thumbColor};
      }
      ::-webkit-scrollbar-track {
        ${trackColor};
      }
      ::-webkit-scrollbar-thumb:hover {
        ${themes[theme].secondary["600"]};
      }
    `,
  };
}
