import { TestBed } from "@angular/core/testing";
import { mock } from "jest-mock-extended";
import { BehaviorSubject, of } from "rxjs";

// eslint-disable-next-line no-restricted-imports
import { CollectionService } from "@bitwarden/admin-console/common";
import { MultiwardenPlatform } from "@bitwarden/angular/multiwarden";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import {
  MultiAccountScope,
  registerMultiAccountScope,
} from "@bitwarden/common/multiwarden/multi-account-scope";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherAuthorizationService } from "@bitwarden/common/vault/services/cipher-authorization.service";
import { DialogService, ToastService } from "@bitwarden/components";

import { BulkDeleteService } from "../services/bulk-delete.service";
import { PasswordRepromptService } from "../services/password-reprompt.service";
import { VaultBatchBarService } from "../services/vault-batch-bar.service";
import { ASSIGN_COLLECTIONS_DIALOG } from "../tokens/assign-collections-dialog.token";
import { BULK_DELETE_DIALOG } from "../tokens/bulk-delete-dialog.token";

const alice = "alice" as UserId;
const bob = "bob" as UserId;

const cipher = (id: string) => Object.assign(new CipherView(), { id, edit: true });

describe("Multiwarden bulk actions in combined mode", () => {
  const cipherService = mock<CipherService>();
  const archiveService = mock<CipherArchiveService>();
  const organizationService = mock<OrganizationService>();
  const dialogService = mock<DialogService>();
  /** Which account was active for each request. */
  let requests: [string, string[], UserId][];
  let activeAccount$: BehaviorSubject<{ id: UserId; email: string }>;

  beforeEach(() => {
    requests = [];
    activeAccount$ = new BehaviorSubject({ id: alice, email: "alice@example.com" });
    const accountService = mock<AccountService>();
    accountService.accounts$ = of({
      [alice]: { email: "alice@example.com", name: "Alice" },
      [bob]: { email: "bob@example.com", name: "Bob" },
    }) as unknown as AccountService["accounts$"];
    accountService.activeAccount$ = activeAccount$ as unknown as AccountService["activeAccount$"];
    const authService = mock<AuthService>();
    authService.authStatuses$ = of({
      [alice]: AuthenticationStatus.Unlocked,
      [bob]: AuthenticationStatus.Unlocked,
    }) as unknown as AuthService["authStatuses$"];
    const avatarService = mock<AvatarService>();
    avatarService.getUserAvatarColor$.mockReturnValue(of(null));
    const scope = new MultiAccountScope(accountService, authService);
    scope.remember("a", alice);
    scope.remember("b", bob);
    registerMultiAccountScope(scope);

    const record = (name: string) => async (ids: string | string[], userId: UserId) => {
      // Archiving uses the active account's session, so it has to be the right one.
      expect(activeAccount$.value.id).toBe(userId);
      requests.push([name, [ids].flat(), userId]);
    };
    cipherService.softDeleteManyWithServer.mockImplementation(record("delete"));
    archiveService.archiveWithServer.mockImplementation(record("archive") as never);
    archiveService.userCanArchive$.mockReturnValue(of(true));
    organizationService.organizations$.mockReturnValue(
      of([{ id: "organization" } as unknown as Organization]),
    );
    dialogService.openSimpleDialog.mockResolvedValue(true);

    TestBed.configureTestingModule({
      providers: [
        VaultBatchBarService,
        { provide: AccountService, useValue: accountService },
        { provide: AuthService, useValue: authService },
        { provide: AvatarService, useValue: avatarService },
        {
          provide: MultiwardenPlatform,
          useValue: {
            combinedMode$: of(true),
            setCombinedMode: jest.fn(),
            requestActivation: (id: UserId) => activeAccount$.next({ id, email: "" }),
          },
        },
        { provide: CipherService, useValue: cipherService },
        { provide: CipherArchiveService, useValue: archiveService },
        {
          provide: CipherAuthorizationService,
          useValue: { canDeleteCipher$: () => of(true), canRestoreCipher$: () => of(true) },
        },
        { provide: OrganizationService, useValue: organizationService },
        { provide: PasswordRepromptService, useValue: mock<PasswordRepromptService>() },
        { provide: DialogService, useValue: dialogService },
        { provide: ToastService, useValue: mock<ToastService>() },
        { provide: I18nService, useValue: { t: (key: string) => key } },
        { provide: LogService, useValue: mock<LogService>() },
        { provide: ApiService, useValue: mock<ApiService>() },
        { provide: CollectionService, useValue: mock<CollectionService>() },
        { provide: SyncService, useValue: mock<SyncService>() },
        { provide: ASSIGN_COLLECTIONS_DIALOG, useValue: { open: jest.fn() } },
        { provide: BULK_DELETE_DIALOG, useValue: { open: jest.fn() } },
      ],
    });
  });

  afterEach(() => registerMultiAccountScope(undefined));

  it("deletes each item in its own account", async () => {
    await TestBed.inject(BulkDeleteService).deleteCiphers({
      cipherIds: ["a", "b"],
      unassignedCiphers: [],
      permanent: false,
    });

    expect(requests).toEqual([
      ["delete", ["a"], alice],
      ["delete", ["b"], bob],
    ]);
  });

  it("archives each item in its own account", async () => {
    const service = TestBed.inject(VaultBatchBarService) as VaultBatchBarService<CipherView>;
    service.selection.select({ cipher: cipher("a") }, { cipher: cipher("b") });

    await service.bulkArchive();

    expect(requests).toEqual([
      ["archive", ["a"], alice],
      ["archive", ["b"], bob],
    ]);
  });

  it.each([
    ["b", bob],
    ["a", alice],
  ])("offers to archive only items whose own account has Premium (%s)", async (id, premium) => {
    archiveService.userCanArchive$.mockImplementation((userId) => of(userId === premium));
    const service = TestBed.inject(VaultBatchBarService) as VaultBatchBarService<CipherView>;

    // Whichever account is active.
    for (const active of [alice, bob]) {
      activeAccount$.next({ id: active, email: "" });
      await new Promise((resolve) => setTimeout(resolve));
      service.selection.setSelection({ cipher: cipher(id) });
      expect(service.canArchive()).toBe(true);

      service.selection.setSelection({ cipher: cipher("a") }, { cipher: cipher("b") });
      expect(service.canArchive()).toBe(false);
    }
  });

  it("offers folders only for items of one account", () => {
    const service = TestBed.inject(VaultBatchBarService) as VaultBatchBarService<CipherView>;

    service.selection.select({ cipher: cipher("b") });
    expect(service.canAddToFolder()).toBe(true);

    service.selection.select({ cipher: cipher("a") });
    expect(service.canAddToFolder()).toBe(false);
  });
});
