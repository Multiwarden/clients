import { firstValueFrom } from "rxjs";

import { MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";

import {
  CipherFormConfig,
  OptionalInitialValues,
} from "../cipher-form/abstractions/cipher-form-config.service";

/**
 * Multiwarden: in combined mode the vault can be filtered by one account's folder or organization
 * while the new item goes into another account. Leaves out the place values (folder, organization
 * and collections) that the form's account doesn't have, so the item isn't saved with them.
 */
export async function multiwardenOwnInitialValues<T extends OptionalInitialValues>(
  combined: MultiwardenCombinedService,
  config: Pick<CipherFormConfig, "folders" | "organizations" | "collections">,
  values: T,
): Promise<T> {
  if (!(await firstValueFrom(combined.enabled$))) {
    return values;
  }
  const own = { ...values };
  if (own.folderId && !config.folders.some((folder) => folder.id === own.folderId)) {
    delete own.folderId;
  }
  if (
    own.organizationId &&
    !config.organizations?.some((organization) => organization.id === own.organizationId)
  ) {
    delete own.organizationId;
    delete own.collectionIds;
  }
  if (own.collectionIds) {
    own.collectionIds = own.collectionIds.filter((id) =>
      config.collections.some((collection) => collection.id === id),
    );
  }
  return own;
}
