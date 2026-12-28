# Multiwarden maintainer notes

Multiwarden is a fork of [bitwarden/clients](https://github.com/bitwarden/clients) that makes the
browser extension and the desktop app work with **several unlocked Bitwarden accounts at the same
time**. This file
records exactly where Multiwarden differs from upstream, so that upstream syncs stay easy.

## Design rule: hooks, not rewrites

All new logic lives in Multiwarden-only files. Upstream files get small, commented hooks that
call into them. Every hook is marked with a `Multiwarden:` comment, so
`git grep -n "Multiwarden:"` lists them all.

CI checks that no hook goes missing (for example in a sync that merged badly):
`multiwarden/hooks.json` records how many `Multiwarden:` markers and references to Multiwarden
code each upstream file has, and `multiwarden/scripts/check-hooks.mjs` fails when a file has
fewer. After adding, moving or removing a hook on purpose, run
`node multiwarden/scripts/check-hooks.mjs --update` and commit `hooks.json`.

### Multiwarden-only files

| File                                                                                                                                                                     | What it does                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `libs/common/src/multiwarden/multi-account-scope.ts`                                                                                                                     | Lists unlocked accounts (active account first), loads data from all of them, and remembers which account owns each cipher. Also holds the per-context registry (`registerMultiAccountScope` / `getMultiAccountScope`).                                                                                                          |
| `libs/common/src/multiwarden/account-options.ts`                                                                                                                         | What the user set per account, on this device only: its own name, and whether it is left out of autofill.                                                                                                                                                                                                                       |
| `apps/browser/src/autofill/multiwarden/last-account.ts`                                                                                                                  | Remembers which account you last saved to for each site (hashed site keys).                                                                                                                                                                                                                                                     |
| `apps/browser/src/autofill/multiwarden/preferred-account.ts`, `multiwarden/popup/multiwarden-suggestions.ts`                                                             | Puts the items of the account last used on a site first in autofill suggestions.                                                                                                                                                                                                                                                |
| `apps/browser/src/autofill/content/components/signals/selected-account.ts`                                                                                               | State for the account selector in the save-password bar.                                                                                                                                                                                                                                                                        |
| `apps/browser/src/multiwarden/multiwarden-settings.ts`                                                                                                                   | Multiwarden's own settings, including `combinedMode` (extension local storage, shared by background and popup).                                                                                                                                                                                                                 |
| `libs/common/src/multiwarden/account-avatar.ts`                                                                                                                          | An account's avatar colour and initials as plain values (used by the save-password bar).                                                                                                                                                                                                                                        |
| `libs/angular/src/multiwarden/`                                                                                                                                          | **Shared combined-mode core** for every Angular client: `MultiwardenCombinedService` (which accounts to show, merging per-account lists, item owners, quietly activating an item's account), the account badge, vault banner, "save to which vault?" dialog and route guards. Each client supplies a `MultiwardenPlatform`.     |
| `apps/browser/src/multiwarden/popup/browser-multiwarden-platform.ts`                                                                                                     | The extension's `MultiwardenPlatform`: combined choice in Multiwarden settings, activation via the background's `multiwardenActivateAccount` message.                                                                                                                                                                           |
| `apps/browser/src/multiwarden/popup/multiwarden-account-menu.component.*`                                                                                                | Dropdown on the header avatar: Combined, each account, Manage accounts.                                                                                                                                                                                                                                                         |
| `apps/browser/src/multiwarden/popup/multiwarden-combined-item.component.ts`                                                                                              | "Combined" entry on the account switcher page.                                                                                                                                                                                                                                                                                  |
| `apps/browser/src/multiwarden/popup/multiwarden-accounts-page.service.ts`                                                                                                | The account switcher page in combined mode: its account list, and which account "Log out" is about.                                                                                                                                                                                                                             |
| `libs/angular/src/multiwarden/multiwarden-combined-avatars.component.ts`                                                                                                 | The "Combined" icon: up to three account avatars, or two and a "+N".                                                                                                                                                                                                                                                            |
| `libs/angular/src/multiwarden/multiwarden-account-row.component.ts`                                                                                                      | How every list to choose an account from shows an account, Combined and the chosen one.                                                                                                                                                                                                                                         |
| `apps/browser/src/multiwarden/popup/multiwarden-settings.component.*`                                                                                                    | Settings → Multiwarden page.                                                                                                                                                                                                                                                                                                    |
| `libs/angular/src/multiwarden/accounts/`                                                                                                                                 | The accounts in Settings → Multiwarden, and the dialog for an account's name and (extension only) autofill choice.                                                                                                                                                                                                              |
| `apps/browser/src/multiwarden/item-sort.ts`, `popup/multiwarden-sort-button.component.ts`                                                                                | The sort button next to the search field, and the orders of the item list.                                                                                                                                                                                                                                                      |
| `apps/browser/src/multiwarden/popup/multiwarden-popup-settings.ts`                                                                                                       | Applies settings page-wide in the popup (CSS that hides Premium notices).                                                                                                                                                                                                                                                       |
| `libs/assets/src/svg/svgs/multiwarden/multiwarden-logo.icon.ts`                                                                                                          | Multiwarden logo (extension header, sign-in pages of the extension and desktop app). Generated by `multiwarden/branding/generate-logo.py` (Open Sans, OFL).                                                                                                                                                                     |
| `multiwarden/`                                                                                                                                                           | Branding (icons, logo, build script), translations, store material, sync bookkeeping.                                                                                                                                                                                                                                           |
| `apps/desktop/src/multiwarden/`                                                                                                                                          | The desktop app's side: `DesktopMultiwardenPlatform` (renderer only, no Electron IPC), Multiwarden settings (`MultiwardenSettingsService`, Bitwarden's state storage), the Settings → Multiwarden tab, the Health page (`multiwarden-health.component.*`), TOTP from the item's own account (`multiwarden-totp.ts`), providers. |
| `apps/desktop/src/multiwarden/main/multiwarden-main.ts`                                                                                                                  | Every Electron main-process difference in one place: native messaging host and extension IDs, `bitwarden://` link handling. Updates are in `multiwarden-updates.ts` next to it.                                                                                                                                                 |
| `apps/desktop/desktop_native/core/src/ipc/multiwarden/`                                                                                                                  | Own names for the desktop app's IPC sockets, so it runs next to Bitwarden's desktop app.                                                                                                                                                                                                                                        |
| `apps/browser/src/multiwarden/multiwarden-native-host.ts`                                                                                                                | The desktop app's native messaging host name (`com.multiwarden.desktop`).                                                                                                                                                                                                                                                       |
| `libs/angular/src/multiwarden/multiwarden-premium-notices.ts`                                                                                                            | "Hide Premium notices" CSS, shared by the extension and the desktop app.                                                                                                                                                                                                                                                        |
| `libs/angular/src/multiwarden/multiwarden-classic-colors.ts`                                                                                                             | "Use Bitwarden colours" setting: toggles `multiwarden-classic` on `<html>` so Bitwarden's palette shows instead of the Multiwarden theme (desktop and extension).                                                                                                                                                               |
| `libs/common/src/multiwarden/vault-tidy.ts`, `account-health.ts`                                                                                                         | Rules for duplicate logins (what may be merged, what is left to the user) and for the password report of all unlocked accounts together.                                                                                                                                                                                        |
| `libs/angular/src/multiwarden/health/`                                                                                                                                   | Health for the extension and the desktop app: `MultiwardenHealthService`, the duplicates list and the list of exposed, weak or reused passwords.                                                                                                                                                                                |
| `libs/angular/src/multiwarden/transfer/`, `libs/vault/src/multiwarden/multiwarden-transfer-action.ts`                                                                    | "Copy or move to account": decrypts the item, stores it with the other account's key, reads the copy back and compares it, and only then trashes a moved original.                                                                                                                                                              |
| `apps/browser/src/multiwarden/popup/multiwarden-health*.component.*`                                                                                                     | The extension's Health tab and its lists, in place of Bitwarden's one-account pages.                                                                                                                                                                                                                                            |
| `multiwarden/scripts/brand-desktop.mjs`, `desktop-after-pack.cjs`, `desktop-update-info.mjs`                                                                             | Desktop branding after the build, the electron-builder config and the update files (see [Desktop app](#desktop-app)).                                                                                                                                                                                                           |
| `.github/workflows/multiwarden-*.yml`                                                                                                                                    | Nightly upstream sync, the Multiwarden build/release, and the Chrome Web Store check.                                                                                                                                                                                                                                           |
| `.github/README.md`                                                                                                                                                      | The repository front page (GitHub shows it instead of upstream's README).                                                                                                                                                                                                                                                       |
| `libs/components/src/multiwarden/multiwarden-theme.css`                                                                                                                  | **Multiwarden theme**: the light and dark palettes (indigo brand around #5e5feb, zinc greys) as overrides of the design tokens in `tw-theme.css`. The default; the "Use Bitwarden colours" setting adds `multiwarden-classic` to `<html>`, which switches it off.                                                               |
| `libs/components/src/multiwarden/multiwarden-icons.css`                                                                                                                  | Icons Bitwarden's icon font lacks (Multiwarden, Health, sort). `data-multiwarden-icon` on an element draws one over its font icon. Android (`ic_multiwarden*.xml`) and iOS (`multiwarden24`, `health24`) have the same drawings.                                                                                                |
| `apps/desktop/src/multiwarden/scss/legacy-theme.scss`, `apps/browser/src/multiwarden/popup/legacy-theme.scss`, `apps/browser/src/autofill/multiwarden/legacy-theme.scss` | The same palette for the older SCSS themes (desktop, popup, autofill inline menu).                                                                                                                                                                                                                                              |
| `apps/browser/src/autofill/multiwarden/notification-palette.ts`                                                                                                          | The same palette for the save-password bar and other Lit components on web pages.                                                                                                                                                                                                                                               |
| `libs/assets/src/svg/svgs/multiwarden/multiwarden-icon.icon.ts`                                                                                                          | Multiwarden app icon as an SVG (about dialog, import pages).                                                                                                                                                                                                                                                                    |
| `multiwarden/scripts/recolor.mjs`                                                                                                                                        | Turns Bitwarden's blues in a finished build's scripts and SVGs (illustrations) into the Multiwarden indigo; stylesheets keep Bitwarden's palette for that setting.                                                                                                                                                              |
| `multiwarden/branding/art/`                                                                                                                                              | Renders the Safari toolbar icons, the Windows installer sidebar and the macOS DMG background.                                                                                                                                                                                                                                   |

### Upstream files with hooks

| File                                                                                                                                                                                            | Hook                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/browser/src/background/main.background.ts`                                                                                                                                                | Creates and registers the `MultiAccountScope` (with avatar colours); passes it to the passkey authenticator; logging out of an account that isn't active keeps the active one.                                                                                                                                                                               |
| `apps/browser/src/popup/services/services.module.ts`                                                                                                                                            | Provides `BrowserMultiwardenPlatform`, and "Copy or move to account" in the item menu (`VAULT_ROW_ACTIONS`).                                                                                                                                                                                                                                                 |
| `apps/browser/src/background/runtime.background.ts`                                                                                                                                             | `multiwardenActivateAccount` message: makes an unlocked account active without a full switch.                                                                                                                                                                                                                                                                |
| `apps/browser/src/autofill/background/overlay.background.ts`                                                                                                                                    | Inline menu loads ciphers from every unlocked account and labels them; works while any account is unlocked.                                                                                                                                                                                                                                                  |
| `apps/browser/src/autofill/services/autofill.service.ts`                                                                                                                                        | Fill uses the owning account for premium (TOTP) checks and the last-used date.                                                                                                                                                                                                                                                                               |
| `apps/browser/src/autofill/orchestration/default-orchestrator.ts`                                                                                                                               | Keyboard shortcut falls back to other accounts; page-load autofill picks its account with `choosePageLoadAccount` (`autofill/multiwarden/page-load-account.ts`).                                                                                                                                                                                             |
| `apps/browser/src/autofill/services/autofill-badge-updater.service.ts`                                                                                                                          | Badge counts matching logins in every unlocked account that takes part in autofill.                                                                                                                                                                                                                                                                          |
| `apps/browser/src/autofill/browser/cipher-context-menu-handler.ts`, `context-menu-clicked-handler.ts`                                                                                           | Context menu lists every account's items (labelled) and fills from the owning account.                                                                                                                                                                                                                                                                       |
| `apps/browser/src/vault/popup/services/vault-popup-list-filters.service.ts`                                                                                                                     | In combined view, folders, organizations and collections of every unlocked account.                                                                                                                                                                                                                                                                          |
| `apps/browser/src/vault/popup/services/vault-popup-items.service.ts`, `vault/popup/components/vault/vault-header/vault-header.component.*`                                                      | "All items" in the order chosen with the sort button, and that button. Bitwarden's new vault table (`vault-popup-list-table`, switched off by `feature-flag-pins.ts`) has it too. Autofill suggestions in combined view skip accounts left out of autofill; there, a refresh keeps the list (and an open item menu) and switching accounts keeps the search. |
| `apps/browser/src/vault/popup/services/vault-popup-list-table-filters.service.ts`                                                                                                               | In combined view, the folder chip of the vault table lists every unlocked account's folders.                                                                                                                                                                                                                                                                 |
| `apps/browser/src/vault/popup/settings/folders.component.ts`                                                                                                                                    | In combined view, Settings → Folders lists every unlocked account's folders; editing acts on the folder's own account; a new folder asks which vault.                                                                                                                                                                                                        |
| `libs/tools/send/send-ui/src/services/send-items.service.ts`, `send-list-items-container/*`                                                                                                     | In combined view, Sends of every unlocked account, with account badges.                                                                                                                                                                                                                                                                                      |
| `apps/browser/src/tools/popup/generator/*`, `tools/popup/settings/settings-v2.component.*`                                                                                                      | Account chip (combined view).                                                                                                                                                                                                                                                                                                                                |
| `apps/browser/src/autofill/background/notification.background.ts`                                                                                                                               | Save/update prompt across accounts; account picker; honours the "remember save account" setting.                                                                                                                                                                                                                                                             |
| `apps/browser/src/autofill/background/abstractions/notification.background.ts`                                                                                                                  | Types for the new bar messages.                                                                                                                                                                                                                                                                                                                              |
| `apps/browser/src/autofill/notification/bar.ts`, `.../content/components/notification/button-row.ts`                                                                                            | Account selector in the save-password bar.                                                                                                                                                                                                                                                                                                                   |
| `libs/common/src/platform/services/fido2/fido2-authenticator.service.ts`, `fido2-client.service.ts`                                                                                             | Passkeys across all unlocked accounts; accounts left out of autofill only when the site names their passkey.                                                                                                                                                                                                                                                 |
| `apps/browser/src/autofill/fido2/services/browser-fido2-user-interface.service.ts`                                                                                                              | Passkey prompts accept any unlocked account.                                                                                                                                                                                                                                                                                                                 |
| `apps/browser/src/autofill/popup/fido2/fido2.component.{ts,html}`, `fido2-cipher-row.component.{ts,html}`                                                                                       | Passkey popup: account labels and "Save to account" picker.                                                                                                                                                                                                                                                                                                  |
| `apps/browser/src/vault/popup/services/vault-popup-items.service.ts`                                                                                                                            | Vault list ciphers, organizations and collections come from `MultiwardenCombinedService.mergeForUsers` (all unlocked accounts in combined mode).                                                                                                                                                                                                             |
| `apps/browser/src/vault/popup/components/vault/vault-list-items-container/*`, `vault-popup-list-table/*`                                                                                        | Account badge on each row.                                                                                                                                                                                                                                                                                                                                   |
| `apps/browser/src/vault/popup/components/vault/view/*`, `add-edit/*`                                                                                                                            | Vault banner.                                                                                                                                                                                                                                                                                                                                                |
| `apps/browser/src/auth/popup/account-switching/current-account.component.*`                                                                                                                     | Header avatar is the Multiwarden account dropdown.                                                                                                                                                                                                                                                                                                           |
| `apps/browser/src/auth/popup/account-switching/account-switcher.component.*`, `account.component.ts`                                                                                            | "Combined" entry; one list of every account in a fixed order, with the chosen one (or Combined) marked and "unlocked" or "locked" for each; in combined mode no "Lock now", and "Log out" asks which account; the confirmation names the account; choosing a single account leaves combined mode.                                                            |
| `apps/browser/src/auth/popup/account-switching/services/account-switcher.service.ts`, `libs/common/src/auth/account-switcher/default-account-switcher.service.ts`                               | No limit on the number of accounts (upstream: five).                                                                                                                                                                                                                                                                                                         |
| `apps/browser/src/popup/app-routing.module.ts`                                                                                                                                                  | `/multiwarden-settings` route; the Health routes show the Multiwarden pages; Multiwarden guards on item and add routes.                                                                                                                                                                                                                                      |
| `apps/browser/src/popup/app.component.ts`                                                                                                                                                       | Calls `applyMultiwardenPopupSettings()` on start-up.                                                                                                                                                                                                                                                                                                         |
| `apps/browser/src/platform/popup/layout/popup-header.component.ts`, `popup/components/extension-anon-layout-wrapper/*`                                                                          | Multiwarden logo instead of the Bitwarden logo.                                                                                                                                                                                                                                                                                                              |
| `libs/components/src/landing-layout/landing-header.component.ts`                                                                                                                                | Multiwarden logo on sign-in pages (desktop).                                                                                                                                                                                                                                                                                                                 |
| `libs/components/src/navigation/nav-logo.component.ts`                                                                                                                                          | Multiwarden logo and mark in the side navigation (desktop).                                                                                                                                                                                                                                                                                                  |
| `apps/desktop/src/app/layout/desktop-layout.component.ts`, `autofill/modal/credentials/fido2-modal-header.component.ts`                                                                         | Multiwarden logo instead of the Bitwarden logo.                                                                                                                                                                                                                                                                                                              |
| `apps/browser/src/tools/popup/settings/settings-v2.component.html`                                                                                                                              | "Multiwarden" entry in Settings; `data-multiwarden-premium` on the Premium callout.                                                                                                                                                                                                                                                                          |
| `apps/browser/src/vault/popup/components/vault/vault.component.html`                                                                                                                            | `data-multiwarden-premium` on the Premium spotlight.                                                                                                                                                                                                                                                                                                         |
| `apps/browser/src/platform/services/browser-initial-install.service.ts` (and its spec)                                                                                                          | Opens multiwarden.com/welcome/ after install instead of bitwarden.com/browser-start/.                                                                                                                                                                                                                                                                        |
| `apps/browser/src/_locales/en/messages.json`                                                                                                                                                    | `multiwarden*` strings (appended at the end). Translations live in `multiwarden/locales/` and are merged in at build time.                                                                                                                                                                                                                                   |
| `apps/browser/src/platform/ipc/transports/desktop-ipc.transport.ts`                                                                                                                             | Connect to the Multiwarden desktop app's native messaging host.                                                                                                                                                                                                                                                                                              |
| `libs/vault/src/components/vault-items-table/*`                                                                                                                                                 | Account badge on each row (desktop vault list).                                                                                                                                                                                                                                                                                                              |
| `libs/vault/src/vault-item-dialog/*`                                                                                                                                                            | Vault banner on the item drawer (desktop).                                                                                                                                                                                                                                                                                                                   |
| `libs/vault/src/components/vault-manage-nav/vault-manage-nav.component.html`                                                                                                                    | `data-multiwarden-premium` on the Archive "Upgrade" chip.                                                                                                                                                                                                                                                                                                    |
| `apps/desktop/src/vault/app/vault-v3/vault-list.component.*`                                                                                                                                    | Shorter rows with the compact layout (`multiwarden-compact-layout.ts`).                                                                                                                                                                                                                                                                                      |
| `apps/desktop/src/vault/app/vault-v3/vault-list.component.html`, `vault-list-table/vault-list-table.component.html`                                                                             | `data-multiwarden-premium` on the "Premium subscription ended" callout.                                                                                                                                                                                                                                                                                      |
| `libs/common/src/vault/services/restricted-item-types.service.ts`                                                                                                                               | `restrictedFor$`: which item types one account's organizations hide. The combined vault applies it per account (`libs/common/src/multiwarden/restricted-items.ts`).                                                                                                                                                                                          |
| `libs/angular/src/auth/account-deletion/delete-account-dialog/*`                                                                                                                                | In combined view, says which account is deleted.                                                                                                                                                                                                                                                                                                             |
| `libs/vault/src/cipher-form/services/default-cipher-form.service.ts`, `default-cipher-form-config.service.ts`, `abstractions/cipher-form-config.service.ts`                                     | An item is saved in the account its form was opened for, also when another account became active in the meantime.                                                                                                                                                                                                                                            |
| `apps/browser/src/vault/popup/components/vault/add-edit/add-edit.component.ts`                                                                                                                  | A new item doesn't start with the folder or organization of an account that wasn't chosen (`libs/vault/src/multiwarden/own-initial-values.ts`; also in desktop's `vault.component.ts`).                                                                                                                                                                      |
| `libs/common/src/vault/services/file-upload/cipher-file-upload.service.ts`                                                                                                                      | Uploads an attachment as the account that owns the item, not the active one.                                                                                                                                                                                                                                                                                 |
| `libs/vault/src/services/vault-batch-bar.service.ts`, `bulk-delete.service.ts`                                                                                                                  | In combined view, bulk actions run once per account, on that account's items; folders and collections need items of one account.                                                                                                                                                                                                                             |
| `libs/vault/src/services/default-vault-nav.service.ts`, `libs/vault/src/components/shared-folders/*`                                                                                            | In combined view, the organizations and shared folders of every unlocked account (`libs/vault/src/multiwarden/combined-vaults.ts`).                                                                                                                                                                                                                          |
| `apps/desktop/src/vault/app/vault-v3/vault-filter/vault-filter.component.ts`                                                                                                                    | Editing a folder from the filters happens in the folder's own account. The filters themselves come from `multiwarden-vault-filter.service.ts`, provided in `services.module.ts`.                                                                                                                                                                             |
| `libs/vault/src/components/my-folders/*`, `libs/vault/src/services/my-folder-actions.service.ts`                                                                                                | In combined view, My folders lists every unlocked account's folders; editing and deleting act on the folder's own account; a new folder asks which vault.                                                                                                                                                                                                    |
| `apps/desktop/src/app/app.component.ts`                                                                                                                                                         | "New folder" asks which vault in combined view, and "Delete account" which account.                                                                                                                                                                                                                                                                          |
| `apps/desktop/src/app/services/services.module.ts`                                                                                                                                              | Adds `MULTIWARDEN_DESKTOP_PROVIDERS` (platform, Premium hiding).                                                                                                                                                                                                                                                                                             |
| `apps/desktop/src/vault/app/vault-v3/vault.component.ts`                                                                                                                                        | Ciphers, collections and folders of every account in combined view; activates an item's account before acting on it; "Save to which vault?" for new items and folders; Copy verification code checks the item's own account (`multiwardenCanCopyTotp`).                                                                                                      |
| `apps/desktop/src/vault/app/vault-v3/vault-items/vault-cipher-row.component.*`                                                                                                                  | Account badge on each row (legacy list); "Copy or move to account" in the item menu (`VAULT_ROW_ACTIONS`).                                                                                                                                                                                                                                                   |
| `apps/desktop/src/auth/components/account-switcher/account-switcher-v2.component.*`                                                                                                             | "Combined" entry; in combined mode the button shows Combined; every account is listed in a fixed order, with the chosen one (or Combined) marked; choosing a single account leaves combined mode; the user's own names for accounts.                                                                                                                         |
| `apps/desktop/src/main/menu/menu.first.ts`                                                                                                                                                      | The log out confirmation names the account.                                                                                                                                                                                                                                                                                                                  |
| `apps/desktop/src/app/accounts/settings-dialog.component.*`                                                                                                                                     | Multiwarden tab.                                                                                                                                                                                                                                                                                                                                             |
| `apps/desktop/src/app/app-routing.module.ts`, `app/layout/desktop-layout.component.html`                                                                                                        | `multiwarden-health` route and its item in the side menu.                                                                                                                                                                                                                                                                                                    |
| `apps/desktop/src/locales/en/messages.json`                                                                                                                                                     | `multiwarden*` strings (appended at the end) and Bitwarden's Health strings from the extension.                                                                                                                                                                                                                                                              |
| `apps/desktop/webpack.base.js`                                                                                                                                                                  | Copies the locale files through `multiwarden/scripts/desktop-locales.js`, which adds the translations of `multiwarden*` strings.                                                                                                                                                                                                                             |
| `apps/desktop/src/main.ts`, `main/native-messaging.main.ts`, `main/updater.main.ts`                                                                                                             | Use `multiwarden-main.ts`: `bitwarden://` only when Bitwarden doesn't handle it, own native messaging host, Multiwarden's update feed (`multiwarden-updates.ts`).                                                                                                                                                                                            |
| `apps/desktop/desktop_native/core/src/ipc/mod.rs`                                                                                                                                               | Socket names through `multiwarden::ipc_name`.                                                                                                                                                                                                                                                                                                                |
| `apps/desktop/desktop_native/ssh_agent/src/server/listener/unix.rs`                                                                                                                             | SSH agent socket `~/.multiwarden-ssh-agent.sock`.                                                                                                                                                                                                                                                                                                            |
| `apps/desktop/desktop_native/biometric/src/{windows,linux}.rs`                                                                                                                                  | Biometric unlock keys stored as `MultiwardenBiometricsV2`.                                                                                                                                                                                                                                                                                                   |
| `apps/desktop/desktop_native/core/src/autostart/impl_direct_write.rs`                                                                                                                           | Linux autostart entry `multiwarden.desktop`.                                                                                                                                                                                                                                                                                                                 |
| `libs/components/src/styles.css`, `apps/{web,desktop}/src/.../tailwind.css`, `apps/browser/src/popup/scss/tailwind.css`                                                                         | Import `multiwarden-theme.css` after the default theme.                                                                                                                                                                                                                                                                                                      |
| `apps/desktop/src/scss/variables.scss`, `apps/browser/src/popup/scss/variables.scss`, `apps/browser/src/autofill/shared/styles/variables.scss`                                                  | Import the Multiwarden `legacy-theme.scss` after `$themes`.                                                                                                                                                                                                                                                                                                  |
| `apps/browser/src/autofill/content/components/constants/styles.ts`                                                                                                                              | Applies `notification-palette.ts`.                                                                                                                                                                                                                                                                                                                           |
| `libs/components/src/avatar/avatar.component.ts`, `apps/desktop/src/main/window.main.ts`, `apps/browser/src/autofill/overlay/inline-menu/iframe-content/autofill-inline-menu-iframe.service.ts` | Brand avatar colour, dark window background and inline menu border in the Multiwarden palette.                                                                                                                                                                                                                                                               |
| `apps/browser/src/autofill/content/components/icons/shield.ts`, `apps/browser/src/autofill/utils/svg-icons.ts`                                                                                  | Multiwarden mark instead of the Bitwarden shield (save-password bar, icon in login fields).                                                                                                                                                                                                                                                                  |
| `apps/browser/src/vault/popup/components/vault/welcome-page/*`, `tools/popup/settings/import/*`, `autofill/popup/default-password-manager/*`, `tools/popup/settings/about-dialog/*`             | Multiwarden logo and icon instead of Bitwarden's.                                                                                                                                                                                                                                                                                                            |

The extension's Trash page (`trash-list-items-container.component.*`) shows whose item each row is,
and opens, restores and deletes it in its own account.

Premium in combined mode, also hooks:

- `libs/vault/src/services/vault-batch-bar.service.ts` (`canArchive`): archiving several items needs
  Premium on every item's own account.
- The archive goes through `MultiwardenArchiveService`. It opens when any account shown has Premium,
  and the extension's Archive page lists every unlocked account's items. Hooks:
  `vault-manage-nav.component.ts`, the desktop app's `status-filter.component.ts`,
  `vault.component.ts` and `vault-list-table.component.ts`, and the extension's
  `vault-settings.component.ts` and `archive.component.*`.
- With "Hide Premium notices", an archive that only leads to an upgrade (no account shown has Premium
  or archived items, `needsUpgrade$`) is hidden, in the same hooks. "Archive" in an item's menu is
  hidden by the CSS for menu items with a Premium badge.
- A new file Send can start when any account shown has Premium, and then offers only the accounts
  that have it. The desktop app asks which account a new Send goes into. Hooks:
  `new-send-dropdown/`, `new-send-dropdown-v2/`, `send-fab/` and the desktop app's
  `send.component.ts`.

The item's own account instead of the active one, also hooks:

- The master password prompt asks for the password of the account that owns the item:
  `password-reprompt.service.ts` and `password-reprompt.component.ts` (passkey window), and the
  checks before filling in `autofill.service.ts` and `context-menu-clicked-handler.ts`.
- A window that autofill opens for one item gets that item's account in its address
  (`vault-popout-window.ts`), and makes it active, also outside combined mode.
- A Send is saved in the account its form was opened for: `default-send-form.service.ts`, and the
  optional account in `send-api.service.ts`, `send.service.ts` and `send-state.provider.ts`.
- A passkey that isn't found is looked for again after syncing every unlocked account:
  `fido2-authenticator.service.ts`, and the optional account in `default-sync.service.ts`.
- An expired session logs out the account the request was for: the optional account in
  `api.service.ts`. The extension keeps the active account then: `main.background.ts`.
- An item form names and deletes from the account it was opened for (`add-edit.component.*`,
  `vault-item-dialog.component.html`). When autofill reuses an open form for another account, the
  form is rebuilt for that account.
- An open item drawer (desktop) keeps its account when another one becomes active, and using it makes
  that account active again: `vault-item-dialog.component.ts`. Bulk actions ask for the master
  password of each account with protected items: `vault-batch-bar.service.ts`.
- The generator and its history follow the account chip: `tools/popup/generator/*`. Desktop's Sends
  show their account and are changed in it: `send.component.ts`, `send-table.component.*`.
- Icons and change-password pages come from the server of the item's account
  (`libs/common/src/multiwarden/icons-url.ts`): `icon.component.ts`, `overlay.background.ts`,
  `notification.background.ts`, `default-change-login-password.service.ts`. Event logs go to that
  account too: `event-collection.service.ts`.
- The short-lived list behind the fill shortcuts is kept per account: `cipher.service.ts`.

Every unlocked account instead of only the active one, also hooks:

- Syncing (`libs/common/src/multiwarden/sync-other-accounts.ts`): "Sync now", the regular sync, and
  changes the server reports, in `vault-settings.component.ts`, `main.background.ts`, desktop's
  `app.component.ts` and `default-server-notifications.service.ts`.
- In combined mode, using the app counts as activity for every shown account, so none times out:
  both `app.component.ts` files. Filling an item counts for its account.
- In combined mode, the extension's lock shortcut (`commands.background.ts`) and "Lock vault" in
  desktop's tray menu (`app.component.ts`) lock every account.
- When any account locks, the inline menu and context menu drop its items
  (`apps/browser/src/multiwarden/account-locked.ts`).
- Browser login pop-ups (`web-request.background.ts`, `http-authentication.component.*`) and, in
  combined mode, desktop's SSH agent (`ssh-agent.service.ts`).

The portable Windows app keeps its data in `multiwarden-appdata`, and starts with a copy of
`bitwarden-appdata`, which it used before (`apps/desktop/src/multiwarden/main/portable-data.ts`).

Branding is **not** done in upstream files: `multiwarden/scripts/brand-build.mjs` rewrites the
built extension's name, description, manifest fields and icons (including Safari's) after the
build, and `multiwarden/scripts/brand-desktop.mjs` does the same for the desktop app (plus the
Windows installer sidebar and the DMG background). Both recolour Bitwarden's blues in the built
files with `recolor.mjs`.

## Feature parity

Every Multiwarden feature has a spec page in
[multiwarden/multiwarden](https://github.com/multiwarden/multiwarden/tree/main/spec), shared with
the other apps, and a feature issue there with one sub-issue per platform. The
[Multiwarden parity](https://github.com/orgs/Multiwarden/projects/1) board tracks them.

- New work for a feature: open an issue with the **Platform work for a feature** form and add it
  as a sub-issue of the feature issue.
- Pull requests for a feature keep the `Feature: <id>` line from the PR template. The release
  job turns those lines into a "Multiwarden features" section in the release notes, with links
  to the spec pages.
- When a release ships a feature, update its row in
  [spec/parity.md](https://github.com/multiwarden/multiwarden/blob/main/spec/parity.md).

## Staying in sync with upstream

Multiwarden follows Bitwarden's **released** browser extension and desktop app (tags
`browser-v<version>` and `desktop-v<version>`), not their `main` branch.

- `multiwarden/upstream-commit` holds the last upstream commit Multiwarden includes.
- `multiwarden/upstream-removed-paths` lists upstream files Multiwarden does not carry
  (Bitwarden's developer tooling and repository automation, including all of Bitwarden's GitHub
  Actions workflows). The sync leaves them out.
- `.github/workflows/multiwarden-upstream-sync.yml` runs nightly (or on demand from the Actions
  tab, optionally with a specific version). When Bitwarden has released a newer extension or
  desktop version, it merges upstream's changes from that commit to the release tag with
  `multiwarden/scripts/upstream-merge.sh` (a 3-way `git merge-tree`, so a single file that does
  not apply can never drop the whole update), sets `release` in `multiwarden/version.json` (back
  to 1 when both apps get a new Bitwarden version, otherwise one higher, so neither app's version
  goes down), and opens a PR on `sync/bitwarden-<app>-<version>`. If opening the PR fails, the run fails with
  the reason, and the next run merges again and retries; a sync is only skipped while its PR is
  open.
  - Clean: CI builds and tests the branch. When everything passes, the **Merge sync** job merges
    the PR and starts a release, which is then uploaded to the Chrome Web Store. Nothing to do.
  - `[conflicts]` PR: conflict markers are committed on the branch. Fix them with the hook table
    above as a guide, push, and merge. Then start a release by hand (see below).
  - CI fails on a clean PR (a test, the build or the hook check): fix it on the branch, then run
    Multiwarden CI on that branch from the Actions tab to merge it.
- Manual sync, if you prefer:

  ```bash
  git remote add upstream https://github.com/bitwarden/clients.git   # once
  git fetch upstream main tag browser-v2026.12.0
  multiwarden/scripts/upstream-merge.sh "$(cat multiwarden/upstream-commit)" browser-v2026.12.0
  # resolve the files it lists, then:
  git rev-parse "browser-v2026.12.0^{commit}" > multiwarden/upstream-commit
  ```

### Repository settings the automation needs

- **Settings → Actions → General → Workflow permissions**: tick "Allow GitHub Actions to create
  and approve pull requests" (the sync opens PRs, Merge sync merges them).
- **Settings → Branches**: a rule for `main` that requires the Multiwarden CI checks
  (`Lint and test`, `Build chrome`, `Build firefox`, `Build desktop linux`,
  `Build desktop windows`) before merging, so changes go through pull requests. Don't require the
  Edge, Opera, macOS and Safari builds: they don't run on pull requests, to keep those quick (and
  GitHub often has no Mac free). They run on `main`, for syncs and for releases.
- **Settings → Secrets and variables → Actions**: the Chrome Web Store secrets, see
  [store/chrome-web-store.md](store/chrome-web-store.md).

## Clients

| Client                                            | Status                                                                                                                                                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome, Edge, Opera, Vivaldi, Brave (Manifest V3) | Supported.                                                                                                                                                                                                              |
| Firefox (Manifest V2)                             | Supported. Own add-on ID `multiwarden@multiwarden.com`.                                                                                                                                                                 |
| Safari (macOS)                                    | Unsigned build, made by CI on a macOS runner (`multiwarden/scripts/package-safari-unsigned.sh`). For testing on your own Mac; a signed build needs an Apple Developer account.                                          |
| Desktop app (Windows, macOS, Linux)               | Combined vault, account badges and banner, "save to which vault?", Settings → Multiwarden, Health, "Copy or move to account", account names; installs next to Bitwarden's desktop app. See [Desktop app](#desktop-app). |
| Web vault, CLI                                    | Not started.                                                                                                                                                                                                            |
| Mobile                                            | Separate repositories (Kotlin/Swift); not part of this fork.                                                                                                                                                            |

### Installing the unsigned Safari build

1. Unzip `multiwarden-safari-unsigned-<version>.zip` and move `Multiwarden.app` to
   `/Applications`.
2. Open it once. The first time, right-click it and choose **Open** (it isn't notarized).
3. In Safari: **Settings → Advanced → Show features for web developers**, then
   **Develop → Allow Unsigned Extensions**, then turn on Multiwarden under
   **Settings → Extensions**.

Safari turns "Allow Unsigned Extensions" off whenever it quits, so step 3 repeats after each
restart. A signed and notarized build (Apple Developer account, $99/year) removes that.

## Versioning and releases

Multiwarden's version is Bitwarden's version plus a fourth number for the Multiwarden release,
for example `2026.11.0.1`. Browser stores accept four-part versions, and each one is higher than
the previous release.

When an upstream sync brings in a new Bitwarden version, the sync PR also resets `release` in
`multiwarden/version.json` to 1, so the first Multiwarden release on Bitwarden `2026.12.0` is
`2026.12.0.1`.

To release:

1. Bump `release` in `multiwarden/version.json` and commit.
2. On GitHub, open **Actions → Multiwarden CI → Run workflow**, keep the branch on `main`, tick
   **release** and run it. (Pushing a tag like `v2026.11.0.2` does the same.)
3. The workflow tests, builds every browser, creates the tag `v<version>` and publishes a GitHub
   release with one zip per browser, plus `multiwarden-source-<version>.zip` (the source package
   Firefox Add-ons asks for, with build steps in `AMO-BUILD.md`). It refuses to publish a version
   that already exists.
4. The Chrome Web Store job uploads `store-chrome-<version>.zip` and submits it for review, once
   its secrets are set ([store/chrome-web-store.md](store/chrome-web-store.md)). When the store
   is still reviewing an earlier version, or refuses to submit until something in the listing is
   fixed, the job ends with a warning instead of failing: fix it in the Developer Dashboard and
   submit from there (or re-run the job after the review).
5. The Firefox Add-ons job submits `store-firefox-<version>.zip` and the source package for review,
   once its secrets are set ([store/firefox-add-ons.md](store/firefox-add-ons.md)).

Releases after an upstream sync happen automatically (see above).

The Chromium zips on GitHub contain a manifest `key`
(`multiwarden/branding/extension-key.txt`), so an unpacked install always has the ID
`geefkjbbjaipgadampajlkghfamlljll` and keeps its data when you load a newer build over it.
Store zips (`store-<browser>-<version>.zip`, CI artifacts) leave the key out, because stores
refuse it; `brand-build.mjs --store` makes them.

The build also writes `multiwarden.json` (version, Bitwarden version, upstream commit) into the
extension; Settings → Multiwarden shows it.

## Building

```bash
npm ci || npm install
cd apps/browser
NODE_ENV=production BROWSER=chrome MANIFEST_VERSION=3 npx webpack   # or edge / opera; firefox with MANIFEST_VERSION=2
cd ../..
node multiwarden/scripts/brand-build.mjs
(cd apps/browser/build && zip -qr ../../../multiwarden-chrome.zip .)
```

Only build the open-source target (`webpack`), never `build:bit:*`: those include code under
`bitwarden_license/`, which is not GPL and may not be redistributed.

To publish a release, see [Versioning and releases](#versioning-and-releases).

## Desktop app

Built from `apps/desktop` with the same rule: Multiwarden code in `apps/desktop/src/multiwarden/`,
marked hooks in Bitwarden's files, branding after the build.

```bash
npm ci || npm install
(cd apps/desktop/desktop_native && node build.js --release)   # Rust native module and proxy
(cd apps/desktop && npm run build)                             # open-source build only
node multiwarden/scripts/brand-desktop.mjs
cd apps/desktop
npx electron-builder --config ../../multiwarden/.build/electron-builder.json --linux -p never
# or --win --x64, or --mac --universal (with `node build.js cross-platform --release` above)
```

CI (`Build desktop <os>` in Multiwarden CI) builds a Windows installer and portable exe, a
universal macOS dmg and zip, and a Linux AppImage and deb, and adds them to the release.

### Next to Bitwarden's desktop app

Multiwarden is its own app (ID `com.multiwarden.desktop`, name "Multiwarden"), so it gets its own
data folder, window and tray. What would otherwise collide:

| Shared resource                 | Multiwarden                                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser integration             | Own native messaging host `com.multiwarden.desktop`, allowed only for the Multiwarden extension. Bitwarden's stays.                                                 |
| IPC sockets (proxy, CLI)        | Names prefixed `multiwarden.`.                                                                                                                                      |
| SSH agent                       | `~/.multiwarden-ssh-agent.sock` on macOS/Linux. On Windows the OpenSSH pipe is fixed: enable the agent in one app only.                                             |
| Biometric unlock keys           | `MultiwardenBiometricsV2` (Windows, Linux); macOS uses the app name already.                                                                                        |
| `bitwarden://` links (Duo, SSO) | Taken only when no other app handles them, so Bitwarden keeps them when installed.                                                                                  |
| Updates                         | From Multiwarden's GitHub releases. The Windows installer and AppImage update themselves; macOS, .deb and portable builds notify and open multiwarden.com/download. |
| Windows passkey plugin          | Left out of the build; it is registered under Bitwarden's identity.                                                                                                 |
| Autostart (Linux)               | `multiwarden.desktop`.                                                                                                                                              |

The app keeps Bitwarden's version number (Bitwarden's servers enable some features by client
version). The Multiwarden version (`<Bitwarden version>.<release>`) is in Settings → Multiwarden,
the file names and the Windows/macOS build number.

### Moving to another runtime later

The plan is to move the desktop app to Tauri eventually. To keep that open, Multiwarden adds no
Electron IPC: combined mode, its settings and activation all run in the renderer through
Bitwarden's own services, and the main-process differences are listed in
`apps/desktop/src/multiwarden/main/multiwarden-main.ts`.

### Known limits (desktop)

- Bulk "Add to folder" and "Assign to collections" need items of one account, because folders and
  collections belong to one. The other bulk actions run in each item's own account.
- Builds are unsigned: Windows SmartScreen and macOS Gatekeeper ask for confirmation.
- No macOS autofill/passkey provider extension (it is built with Bitwarden's Apple identity).

## Combined mode

Choose **Combined** in the header avatar's dropdown (or on the account page) to see every
unlocked account's vault at once. Bitwarden's own pages and menus act on "the active account",
so Multiwarden keeps them working by quietly making an item's account active (no sync, no
navigation) whenever you press or focus its row, open one of its pages, or pick a vault for a
new item. Combined mode stays on until you choose a single account.

## Settings (Settings → Multiwarden)

| Setting                             | Default    | Effect                                                                                                                                                       |
| ----------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Your accounts                       | —          | Each account opens a dialog for its own name and whether autofill suggests its items.                                                                        |
| Remember which account to save to   | on         | New logins are saved to the account you last used on that site by default; you can still pick another.                                                       |
| Suggest the last used account first | on         | On each site, items of the account last used there come first.                                                                                               |
| Autofill on page load uses          | remembered | The account last used on the site, otherwise a unique match; or only unique matches; or only the active account.                                             |
| Use Bitwarden colours               | off        | Bitwarden's blue palette instead of the Multiwarden theme.                                                                                                   |
| Hide Premium notices                | off        | Hides `app-premium-badge`, `billing-premium-upgrade-nudge` and anything marked `data-multiwarden-premium`. To hide another upsell, add that attribute to it. |

The desktop app has the account names, Hide Premium notices, Use Bitwarden colours and Compact layout.

## Translations

Every `multiwarden*` string is added to all of the extension's languages at build time
(`multiwarden/scripts/brand-build.mjs`): the English text first, then `multiwarden/locales/<locale>.json`
if it exists. Edit the English text in `apps/browser/src/_locales/en/messages.json` and the
translations in `multiwarden/locales/`.

The desktop app gets the same translations as webpack copies its locale files
(`multiwarden/scripts/desktop-locales.js`, hooked in `apps/desktop/webpack.base.js`): every
string it shares with the extension from `multiwarden/locales/`, and desktop-only strings from
`multiwarden/locales-desktop/`. Keep a shared string's key and English text the same in both apps.
The Android and iOS apps import the shared translations too, each with its own
`multiwarden/scripts/import-translations.mjs`.

## How "the active account" is handled

Bitwarden assumes one active account. Multiwarden keeps that assumption working underneath and
makes every screen say which account it uses:

| Where                                    | Account used                                                                                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vault list, search, filters, Sends       | Every unlocked account (combined view), each item with its account's avatar. Folders are named "account · folder".                                                                         |
| Item pages, fill, copy, edit, delete     | The item's own account (made active quietly first).                                                                                                                                        |
| New item / new Send                      | Asks which account (combined view).                                                                                                                                                        |
| Generator, Settings                      | The account in the account chip at the top of the page (combined view).                                                                                                                    |
| Inline menu, context menu, toolbar badge | Every unlocked account.                                                                                                                                                                    |
| Save-password prompt                     | Account picker; updates go to the login's own account.                                                                                                                                     |
| Autofill on page load                    | Configurable (Settings → Multiwarden): the account last used on the site, else only a login that is unique across all accounts (default); only unique matches; or only the active account. |

## Known limits

- Settings sub-pages (account security, vault options, ...) apply to the account shown in the
  account chip on the Settings page; extension-wide settings apply to every account anyway.
- The toolbar badge refreshes when the tab changes or the active account's vault changes; a
  change in another account's vault shows on the next tab change.
