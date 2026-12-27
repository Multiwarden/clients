import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

/** What an item keeps when it is copied to another account: all but its place in the vault. */
const PLACE_KEYS: ReadonlySet<string> = new Set([
  "id",
  "organizationId",
  "folderId",
  "collectionIds",
  "organizationUseTotp",
  "permissions",
  "edit",
  "viewPassword",
  "localData",
  "attachments",
  "revisionDate",
  "creationDate",
  "deletedDate",
  "archivedDate",
  "key",
]);

/** Added when an item is encrypted, so an older original may not have it. */
const CHECKSUM_KEY = "uriChecksum";

/**
 * Multiwarden: whether two decrypted items hold the same data: every field, passkey, custom field
 * and earlier password. Attachments are compared separately.
 */
export function sameContent(a: CipherView, b: CipherView): boolean {
  return contentOf(a) === contentOf(b);
}

function contentOf(view: CipherView): string {
  const entries = Object.entries(view.toSdkCipherView()).filter(([key]) => !PLACE_KEYS.has(key));
  return JSON.stringify(normalized(Object.fromEntries(entries))) ?? "";
}

/** Sorts keys and drops what is empty, since servers differ in how they return empty values. */
function normalized(value: unknown): unknown {
  if (value == null || value === "") {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? undefined : value.map((item) => normalized(item) ?? null);
  }
  if (typeof value !== "object") {
    return value;
  }
  const entries = Object.entries(value)
    .filter(([key]) => key !== CHECKSUM_KEY)
    .map(([key, item]) => [key, normalized(item)] as const)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}
