import { computed, inject, Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute } from "@angular/router";

import { MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { OrganizationId } from "@bitwarden/common/types/guid";

import { parseVaultScope, VaultScopeType } from "../../models/vault-scope";

/**
 * The organization the route's `:vaultId` segment names, or `undefined` for a segment that names
 * no organization vault. `organizationVaultGuard` has already turned away any other segment, so
 * `undefined` means the guard was bypassed — a caller then shows nothing rather than falling back
 * to a vault the URL did not ask for.
 *
 * Must be called in an injection context.
 */
export function injectVaultOrganizationId(): Signal<OrganizationId | undefined> {
  const routeParams = toSignal(inject(ActivatedRoute).paramMap);

  return computed(() => {
    const scope = parseVaultScope(routeParams()?.get("vaultId"));
    return scope?.type === VaultScopeType.Organization ? scope.organizationId : undefined;
  });
}

/**
 * {@link injectVaultOrganizationId}, resolved against the account's organizations. `undefined`
 * until the organization list loads, and for a `:vaultId` that names none of them.
 *
 * Must be called in an injection context.
 */
export function injectVaultOrganization(): Signal<Organization | undefined> {
  // Multiwarden: in combined mode, the organizations of every unlocked account.
  const multiwardenCombined = inject(MultiwardenCombinedService);
  const organizationService = inject(OrganizationService);
  const organizationId = injectVaultOrganizationId();

  const organizations = toSignal(
    multiwardenCombined.mergeForUsers((userId) => organizationService.organizations$(userId)),
  );

  return computed(() =>
    organizations()?.find((organization) => organization.id === organizationId()),
  );
}
