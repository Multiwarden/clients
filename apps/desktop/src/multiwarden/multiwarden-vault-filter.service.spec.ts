import { TestBed } from "@angular/core/testing";
import { mock } from "jest-mock-extended";
import { BehaviorSubject, firstValueFrom, of } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { MultiwardenPlatform } from "@bitwarden/angular/multiwarden";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { registerMultiAccountScope } from "@bitwarden/common/multiwarden/multi-account-scope";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { StateProvider } from "@bitwarden/common/platform/state";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { Vfo1TerminologyService } from "@bitwarden/vault";

import { MultiwardenVaultFilterService } from "./multiwarden-vault-filter.service";

const alice = "alice" as UserId;
const bob = "bob" as UserId;

const organization = (id: string) => ({ id, name: id, enabled: true }) as unknown as Organization;
const folder = (id: string) => Object.assign(new FolderView(), { id, name: id });

describe("MultiwardenVaultFilterService", () => {
  const combinedMode$ = new BehaviorSubject(true);
  const organizations: Record<string, Organization[]> = {};
  /** The accounts each policy applies to. */
  const policies = new Map<PolicyType, UserId[]>();
  let service: MultiwardenVaultFilterService;

  beforeEach(() => {
    registerMultiAccountScope(undefined);
    combinedMode$.next(true);
    policies.clear();
    organizations[alice] = [organization("work"), organization("shared")];
    organizations[bob] = [organization("family"), organization("shared")];

    const accountService = mock<AccountService>();
    accountService.accounts$ = of({
      [alice]: { email: "alice@example.com", name: "Alice" },
      [bob]: { email: "bob@example.com", name: "Bob" },
    }) as unknown as AccountService["accounts$"];
    accountService.activeAccount$ = of({
      id: alice,
      email: "alice@example.com",
    }) as unknown as AccountService["activeAccount$"];
    const authService = mock<AuthService>();
    authService.authStatuses$ = of({
      [alice]: AuthenticationStatus.Unlocked,
      [bob]: AuthenticationStatus.Unlocked,
    }) as unknown as AuthService["authStatuses$"];
    const avatarService = mock<AvatarService>();
    avatarService.getUserAvatarColor$.mockReturnValue(of(null));

    const organizationService = mock<OrganizationService>();
    organizationService.memberOrganizations$.mockImplementation((id) => of(organizations[id]));
    const policyService = mock<PolicyService>();
    policyService.policyAppliesToUser$.mockImplementation((type, id) =>
      of(policies.get(type)?.includes(id) ?? false),
    );
    const folderService = mock<FolderService>();
    folderService.folderViews$.mockImplementation((id) => of([folder(`${id}-folder`)]));
    const cipherService = mock<CipherService>();
    cipherService.cipherListViews$.mockReturnValue(of([]));
    const collectionService = mock<CollectionService>();
    collectionService.decryptedCollections$.mockImplementation((id) =>
      of([{ id: `${id}-collection`, organizationId: "shared" } as never]),
    );
    const configService = mock<ConfigService>();
    configService.getFeatureFlag$.mockReturnValue(of(false));

    TestBed.configureTestingModule({
      providers: [
        { provide: AccountService, useValue: accountService },
        { provide: AuthService, useValue: authService },
        { provide: AvatarService, useValue: avatarService },
        {
          provide: MultiwardenPlatform,
          useValue: { combinedMode$, setCombinedMode: jest.fn(), requestActivation: jest.fn() },
        },
        {
          provide: MultiwardenVaultFilterService,
          useFactory: () =>
            new MultiwardenVaultFilterService(
              organizationService,
              folderService,
              cipherService,
              policyService,
              mock<I18nService>({ t: (key: string) => key }),
              mock<StateProvider>(),
              collectionService,
              accountService,
              configService,
              mock<Vfo1TerminologyService>(),
            ),
        },
      ],
    });
    service = TestBed.inject(MultiwardenVaultFilterService);
  });

  const organizationIds = async () =>
    (await firstValueFrom(service.organizationTree$)).children.map((child) => child.node.id);

  it("lists every account's organizations, folders and collections in combined mode", async () => {
    expect(await organizationIds()).toEqual(["MyVault", "family", "shared", "work"]);
    expect((await firstValueFrom(service.filteredFolders$)).map((f) => f.name)).toEqual([
      "alice · alice-folder",
      "bob · bob-folder",
    ]);
    expect((await firstValueFrom(service.filteredCollections$)).map((c) => c.id)).toEqual([
      "alice-collection",
      "bob-collection",
    ]);
  });

  it("lists only the active account's outside combined mode", async () => {
    combinedMode$.next(false);

    expect(await organizationIds()).toEqual(["MyVault", "shared", "work"]);
    expect((await firstValueFrom(service.filteredFolders$)).map((f) => f.name)).toEqual([
      "alice-folder",
    ]);
    expect((await firstValueFrom(service.filteredCollections$)).map((c) => c.id)).toEqual([
      "alice-collection",
    ]);
  });

  it("applies an organization's policies to its own account only", async () => {
    policies.set(PolicyType.OrganizationDataOwnership, [alice]);
    expect(await organizationIds()).toContain("MyVault");

    policies.set(PolicyType.OrganizationDataOwnership, [alice, bob]);
    expect(await organizationIds()).not.toContain("MyVault");
  });
});
