import { combineLatest, map, Observable, shareReplay, switchMap } from "rxjs";

import { MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";
import { UserId } from "@bitwarden/common/types/guid";

import {
  VaultNavItemType,
  VaultNavItemViewModel,
  VaultsNavViewModel,
} from "../models/vault-nav-view-model";

/**
 * Multiwarden: the vaults the side navigation lists. In combined mode those of every unlocked
 * account: one "My vault", which shows the personal items of all of them, and every organization
 * once. Otherwise `load(activeUserId)`, unchanged.
 */
export function multiwardenVaults$(
  combined: MultiwardenCombinedService,
  activeUserId: UserId,
  load: (userId: UserId) => Observable<VaultsNavViewModel>,
): Observable<VaultsNavViewModel> {
  return combineLatest([combined.enabled$, combined.userIds$]).pipe(
    switchMap(([enabled, userIds]) =>
      enabled && userIds.length > 0
        ? combineLatest(userIds.map(load)).pipe(map((models) => mergeVaults(models, activeUserId)))
        : load(activeUserId),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );
}

export function mergeVaults(
  models: readonly VaultsNavViewModel[],
  activeUserId: UserId,
): VaultsNavViewModel {
  const personal: VaultNavItemViewModel[] = [];
  const organizations = new Map<string, VaultNavItemViewModel>();
  for (const vault of models.flatMap((model) => model.vaults)) {
    if (vault.type === VaultNavItemType.Personal) {
      personal.push(vault);
    } else if (!organizations.has(vault.id)) {
      organizations.set(vault.id, vault);
    }
  }
  const myVault = personal.find((vault) => vault.id === activeUserId) ?? personal[0];
  return {
    vaults: [
      ...(myVault ? [myVault] : []),
      ...[...organizations.values()].sort((a, b) => a.label.localeCompare(b.label)),
    ],
    organizationDataOwnership: myVault == null && organizations.size > 0,
  };
}
