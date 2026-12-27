import { of } from "rxjs";

import { MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";

import { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";

import { multiwardenOwnInitialValues } from "./own-initial-values";

const combined = (on: boolean) => ({ enabled$: of(on) }) as MultiwardenCombinedService;
const config = {
  folders: [{ id: "own-folder" }],
  organizations: [{ id: "own-org" }],
  collections: [{ id: "own-collection" }],
} as unknown as CipherFormConfig;

const values = (owner: string) => ({
  folderId: `${owner}-folder`,
  organizationId: `${owner}-org` as OrganizationId,
  collectionIds: [`${owner}-collection` as CollectionId],
  name: "Example",
});

describe("multiwardenOwnInitialValues", () => {
  it("leaves out what belongs to another account", async () => {
    expect(await multiwardenOwnInitialValues(combined(true), config, values("other"))).toEqual({
      name: "Example",
    });
  });

  it("keeps what the chosen account has", async () => {
    expect(await multiwardenOwnInitialValues(combined(true), config, values("own"))).toEqual(
      values("own"),
    );
  });

  it("changes nothing outside combined mode", async () => {
    expect(await multiwardenOwnInitialValues(combined(false), config, values("other"))).toEqual(
      values("other"),
    );
  });
});
