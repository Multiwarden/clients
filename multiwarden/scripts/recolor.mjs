/**
 * Multiwarden: swaps Bitwarden's blues for the Multiwarden indigo in a finished build, so
 * illustrations, inline SVGs and other hard-coded colours match the Multiwarden theme without
 * editing upstream files. Used by brand-build.mjs (extension) and brand-desktop.mjs (desktop).
 *
 * The theme itself comes from libs/components/src/multiwarden/multiwarden-theme.css; this only
 * catches colours written straight into Bitwarden's artwork and markup. Stylesheets are left
 * alone: they hold Bitwarden's own palette, which the "Bitwarden colours" setting brings back.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

// Bitwarden blue -> Multiwarden indigo, matched case-insensitively as whole hex colours.
export const RECOLOR = {
  "175ddc": "4c46dd",
  "175ddb": "4c46dd",
  "2a70f4": "5e5feb",
  "418bfb": "7472ee",
  "1a41ac": "3f38c2",
  "0d43af": "3f38c2",
  "1252a3": "3f38c2",
  "0c3276": "34309c",
  "020f66": "1c1a48",
  162455: "1c1a48",
  "6f9df1": "8a86f2",
  "6baefa": "8a86f2",
  "65abff": "9a97f4",
  "79a1e9": "a9a8f7",
  "8ec5ff": "a9a8f7",
  aac3ef: "cacafb",
  bedbff: "cacafb",
  dbe5f6: "e2e2fd",
  dbeafe: "e2e2fd",
  eef6ff: "f0f0fe",
};

// Also matches #rrggbbaa; the alpha is kept.
const pattern = new RegExp(`#(${Object.keys(RECOLOR).join("|")})([0-9a-f]{2})?(?![0-9a-f])`, "gi");
const EXTENSIONS = new Set([".js", ".mjs", ".html", ".svg"]);

/** Recolours one string. */
export function recolor(text) {
  return text.replace(pattern, (match, hex, alpha = "") => {
    const out = RECOLOR[hex.toLowerCase()];
    return `#${hex === hex.toUpperCase() ? out.toUpperCase() : out}${alpha}`;
  });
}

/** Recolours every script, page and SVG under `dir`. Returns the files changed. */
export function recolorDir(dir) {
  let changed = 0;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== "node_modules") {
        changed += recolorDir(path);
      }
    } else if (EXTENSIONS.has(extname(name))) {
      const before = readFileSync(path, "utf8");
      const after = recolor(before);
      if (after !== before) {
        writeFileSync(path, after);
        changed++;
      }
    }
  }
  return changed;
}
