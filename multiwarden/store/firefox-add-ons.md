# Publishing to Firefox Add-ons

Every Multiwarden release is submitted to [Firefox Add-ons](https://addons.mozilla.org) by the
"Firefox Add-ons" job in `.github/workflows/multiwarden-ci.yml`, together with the source package
Mozilla reviews. The job does nothing until the two secrets below are set.

## 1. Set up (once)

1. Sign in to the [Developer Hub](https://addons.mozilla.org/developers/) with a Mozilla account
   and accept the distribution agreement. Two-step authentication is needed on the account.
2. Open [Manage API keys](https://addons.mozilla.org/developers/addon/api/key/) and generate
   credentials.
3. In the repository, open **Settings → Secrets and variables → Actions** and add:

   | Secret           | Value      |
   | ---------------- | ---------- |
   | `AMO_JWT_ISSUER` | JWT issuer |
   | `AMO_JWT_SECRET` | JWT secret |

4. To test them, run **Actions → Multiwarden store check → Run workflow**. It signs in without
   uploading anything.

## 2. First release

The first release with the secrets set creates the listing from `firefox-add-ons.json`. Then add
what the upload can't, in the Developer Hub under **Edit product page**:

- Icon: `multiwarden/branding/icons/store-icon128.png`.
- Screenshots: `store/screenshots/browser/` in
  [multiwarden/multiwarden](https://github.com/multiwarden/multiwarden).
- Support site: https://github.com/multiwarden/clients/issues
- Privacy policy: the text of `privacy-policy.md`.

## Later releases

Each release is submitted automatically. The listing texts in `firefox-add-ons.json` are sent along
every time, so change them there: edits to those fields in the Developer Hub are overwritten.

The address is `addons.mozilla.org/firefox/addon/multiwarden-vaults`. The plain `multiwarden` address
belongs to an unrelated add-on with a similar name.

The add-on ID is `multiwarden@multiwarden.com`, set by `brand-build.mjs`. It can never change once the
listing exists, and the desktop app allows browser integration for that ID only.

`brand-build.mjs` also declares the data the add-on sends off the device
(`data_collection_permissions`), which Firefox shows at installation. Update it when a feature
starts sending another kind of data.
