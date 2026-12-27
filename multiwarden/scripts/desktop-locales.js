/**
 * Multiwarden: adds the translations of Multiwarden's strings to the desktop app's locale files
 * as webpack copies them (apps/desktop/webpack.base.js), so the desktop app speaks the same
 * languages as the browser extension.
 *
 * - multiwarden/locales/<locale>.json: the strings the desktop app shares with the extension.
 *   Only keys the desktop app's English messages have are added.
 * - multiwarden/locales-desktop/<locale>.json: desktop-only strings.
 * - apps/browser/src/_locales/<locale>/messages.json: Bitwarden's own translations of the Health
 *   texts, which its desktop app doesn't have (HEALTH_KEYS).
 *
 * Strings without a translation fall back to English, as Bitwarden's own strings do.
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "../..");
const desktopEnglish = JSON.parse(
  fs.readFileSync(path.join(root, "apps/desktop/src/locales/en/messages.json"), "utf8"),
);

/** Bitwarden's extension strings that the desktop app's Health page uses too. */
const HEALTH_KEYS = [
  "health",
  "passwordsNeedFixing",
  "yourVaultIsHealthy",
  "scanningYourVault",
  "healthScanFailed",
  "healthScanFailedDescription",
  "exposedPasswordsTitle",
  "exposedPasswordsDescription",
  "exposedPasswordsNoneDesc",
  "weakPasswordsTitle",
  "weakPasswordsDescription",
  "weakPasswordsNoneDesc",
  "reusedPasswordsTitle",
  "reusedPasswordsDescription",
  "reusedPasswordsNoneDesc",
];

function readHealthTranslations(locale) {
  const file = path.join(root, "apps/browser/src/_locales", locale, "messages.json");
  const messages = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  return Object.fromEntries(
    HEALTH_KEYS.filter((key) => key in messages).map((key) => [key, messages[key]]),
  );
}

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
  const health = readHealthTranslations(locale);
  const translations = {
    ...readTranslations("multiwarden/locales", locale),
    ...readTranslations("multiwarden/locales-desktop", locale),
  };
  const keys = Object.keys(translations).filter(
    (key) => key.startsWith("multiwarden") && key in desktopEnglish,
  );
  if (keys.length === 0 && Object.keys(health).length === 0) {
    return content;
  }
  const messages = { ...health, ...JSON.parse(content.toString()) };
  for (const key of keys) {
    messages[key] = translations[key];
  }
  return JSON.stringify(messages);
}

module.exports = { withMultiwardenTranslations };
