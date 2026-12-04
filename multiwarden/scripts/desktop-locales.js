/**
 * Multiwarden: adds the translations of Multiwarden's strings to the desktop app's locale files
 * as webpack copies them (apps/desktop/webpack.base.js), so the desktop app speaks the same
 * languages as the browser extension.
 *
 * - multiwarden/locales/<locale>.json: the strings the desktop app shares with the extension.
 *   Only keys the desktop app's English messages have are added.
 * - multiwarden/locales-desktop/<locale>.json: desktop-only strings.
 *
 * Strings without a translation fall back to English, as Bitwarden's own strings do.
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "../..");
const desktopEnglish = JSON.parse(
  fs.readFileSync(path.join(root, "apps/desktop/src/locales/en/messages.json"), "utf8"),
);

function readTranslations(dir, locale) {
  const file = path.join(root, dir, `${locale}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
}

/**
 * Returns the locale file `content` (from `src/locales/<locale>/messages.json`) with
 * Multiwarden's translations for that locale merged in.
 */
function withMultiwardenTranslations(content, absoluteFrom) {
  if (path.basename(absoluteFrom) !== "messages.json") {
    return content;
  }
  const locale = path.basename(path.dirname(absoluteFrom));
  const translations = {
    ...readTranslations("multiwarden/locales", locale),
    ...readTranslations("multiwarden/locales-desktop", locale),
  };
  const keys = Object.keys(translations).filter(
    (key) => key.startsWith("multiwarden") && key in desktopEnglish,
  );
  if (keys.length === 0) {
    return content;
  }
  const messages = JSON.parse(content.toString());
  for (const key of keys) {
    messages[key] = translations[key];
  }
  return JSON.stringify(messages);
}

module.exports = { withMultiwardenTranslations };
