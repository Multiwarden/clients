import { UserId } from "@bitwarden/common/types/guid";

import {
  VaultNavItemType,
  VaultNavItemViewModel,
  VaultsNavViewModel,
} from "../models/vault-nav-view-model";

import { mergeVaults } from "./combined-vaults";

const vault = (id: string, type: VaultNavItemType): VaultNavItemViewModel => ({
  id,
  label: id,
  type,
  icon: "bwi-user",
  enabled: true,
});
const personal = (id: string) => vault(id, VaultNavItemType.Personal);
const organization = (id: string) => vault(id, VaultNavItemType.Organization);
const model = (...vaults: VaultNavItemViewModel[]): VaultsNavViewModel => ({
  vaults,
  organizationDataOwnership: !vaults.some((v) => v.type === VaultNavItemType.Personal),
});

describe("mergeVaults", () => {
  const bob = "bob" as UserId;

  it("lists one My vault, the active account's, and every organization once", () => {
    const merged = mergeVaults(
      [
        model(personal("alice"), organization("shared"), organization("work")),
        model(personal("bob"), organization("family"), organization("shared")),
      ],
      bob,
    );

    expect(merged.vaults.map((v) => v.id)).toEqual(["bob", "family", "shared", "work"]);
    expect(merged.organizationDataOwnership).toBe(false);
  });

  it("keeps My vault while one account may own items", () => {
    const merged = mergeVaults([model(personal("alice")), model(organization("work"))], bob);

    expect(merged.vaults.map((v) => v.id)).toEqual(["alice", "work"]);
    expect(merged.organizationDataOwnership).toBe(false);
  });

  it("has no My vault when no account may own items", () => {
    const merged = mergeVaults([model(organization("work"))], bob);

    expect(merged.vaults.map((v) => v.id)).toEqual(["work"]);
    expect(merged.organizationDataOwnership).toBe(true);
  });
});
