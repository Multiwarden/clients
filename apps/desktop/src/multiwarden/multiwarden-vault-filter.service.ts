import { inject, Injectable } from "@angular/core";
import { combineLatest, filter, map, Observable, of, switchMap } from "rxjs";

import { MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";
import { singleOrganizationPolicyApplies$ } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherListView } from "@bitwarden/sdk-internal";
import { VaultFilterService } from "@bitwarden/vault";

/**
 * Multiwarden: the filters in the desktop app's side navigation. In combined mode they list the
 * folders, organizations and collections of every unlocked account; otherwise those of the active
 * account, as Bitwarden's own service does.
 */
@Injectable()
export class MultiwardenVaultFilterService extends VaultFilterService {
  private readonly combined = inject(MultiwardenCombinedService);

  override memberOrganizations$ = this.combined.mergeForUsers((userId) =>
    this.organizationService.memberOrganizations$(userId),
  );

  /** Organization policies count for the accounts they apply to, not for the others. */
  override organizationTree$ = this.combined.userIds$.pipe(
    switchMap((userIds) =>
      combineLatest([
        this.combined.mergeForUsers((userId) => this.selectableOrganizations$(userId)),
        userIds.length === 0
          ? of([])
          : combineLatest(
              userIds.map((userId) =>
                this.policyService.policyAppliesToUser$(
                  PolicyType.OrganizationDataOwnership,
                  userId,
                ),
              ),
            ),
      ]),
    ),
    map(([organizations, dataOwnership]) =>
      this.buildOrganizationTree(
        organizations,
        false,
        dataOwnership.length > 0 && dataOwnership.every((applies) => applies),
      ),
    ),
  );

  override filteredFolders$ = combineLatest([
    this.activeUserId$.pipe(
      switchMap((userId) =>
        this.combined.folders$(userId, (id) => this.folderService.folderViews$(id)),
      ),
    ),
    this.combined.mergeForUsers<CipherView | CipherListView>((userId) =>
      this.cipherService.cipherListViews$(userId).pipe(
        // null while the items are being decrypted
        filter((ciphers) => ciphers != null),
      ),
    ),
    this._organizationFilter,
  ]).pipe(
    switchMap(([folders, ciphers, organization]) =>
      this.filterFolders(folders, ciphers as CipherView[], organization),
    ),
  );

  override folderTree$ = this.filteredFolders$.pipe(
    map((folders) => this.buildFolderTree(folders)),
  );

  override filteredCollections$ = combineLatest([
    this.combined.mergeForUsers((userId) => this.collectionService.decryptedCollections$(userId)),
    this._organizationFilter,
  ]).pipe(
    switchMap(([collections, organization]) => this.filterCollections(collections, organization)),
  );

  override collectionTree$ = combineLatest([
    this.filteredCollections$,
    this.memberOrganizations$,
  ]).pipe(
    map(([collections, organizations]) => this.buildCollectionTree(collections, organizations)),
  );

  private selectableOrganizations$(userId: UserId): Observable<Organization[]> {
    return combineLatest([
      this.organizationService.memberOrganizations$(userId),
      singleOrganizationPolicyApplies$(userId, this.policyService),
    ]).pipe(
      map(([organizations, singleOrganization]) =>
        singleOrganization ? organizations.slice(0, 1) : organizations,
      ),
    );
  }
}
