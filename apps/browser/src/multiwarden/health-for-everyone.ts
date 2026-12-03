/**
 * Multiwarden: the extension's vault health reports (exposed, weak and reused passwords) are open
 * to every account, not only to Premium users of personal and Families plans.
 *
 * The reports are built entirely in the extension: weak and reused passwords from the decrypted
 * vault, exposed passwords from Have I Been Pwned's k-anonymity range API, which the extension
 * calls directly. No server feature is involved, so this works on bitwarden.com and Vaultwarden
 * alike.
 */
export const multiwardenHealth = {
  /** Open the Health tab and its details to every account. Bitwarden's own tests turn it off. */
  forEveryone: true,
};
