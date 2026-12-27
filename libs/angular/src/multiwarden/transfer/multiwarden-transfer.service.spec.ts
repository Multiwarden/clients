import { TestBed } from "@angular/core/testing";
import { mock, MockProxy } from "jest-mock-extended";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import { CipherSdkService } from "@bitwarden/common/vault/abstractions/cipher-sdk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { Cipher } from "@bitwarden/common/vault/models/domain/cipher";
import { AttachmentView } from "@bitwarden/common/vault/models/view/attachment.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { Fido2CredentialView } from "@bitwarden/common/vault/models/view/fido2-credential.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { PasswordHistoryView } from "@bitwarden/common/vault/models/view/password-history.view";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";

import { MultiwardenAccount } from "../multiwarden-combined.service";

import { MultiwardenTransferService, TransferResult } from "./multiwarden-transfer.service";

const source = "source" as UserId;
const target = "target" as UserId;
const originalId = "11111111-1111-4111-8111-111111111111" as CipherId;
const copyId = "22222222-2222-4222-8222-222222222222" as CipherId;
const REVISION = "2026-01-02T03:04:05.000Z";

function login(changes: (view: CipherView) => void = () => {}): CipherView {
  const view = new CipherView();
  view.type = CipherType.Login;
  view.name = "Example";
  view.login = new LoginView();
  view.login.username = "anna";
  view.login.password = "secret";
  view.login.fido2Credentials = [
    new Fido2CredentialView({
      credentialId: "credential",
      keyType: "public-key",
      keyAlgorithm: "ECDSA",
      keyCurve: "P-256",
      keyValue: "private-key",
      rpId: "example.com",
      counter: 0,
      discoverable: true,
      creationDate: new Date(REVISION),
    }),
  ];
  const earlier = new PasswordHistoryView();
  earlier.password = "older";
  earlier.lastUsedDate = new Date(REVISION);
  view.passwordHistory = [earlier];
  changes(view);
  return view;
}

function withFile(view: CipherView) {
  const file = new AttachmentView();
  file.id = "file";
  file.fileName = "scan.pdf";
  view.attachments = [file];
}

describe("MultiwardenTransferService", () => {
  let service: MultiwardenTransferService;
  let apiService: MockProxy<ApiService>;
  let cipherService: MockProxy<CipherService>;
  let policyService: MockProxy<PolicyService>;
  /** What each account's item decrypts to. */
  let views: { original: () => CipherView; copy: () => CipherView };
  let revisions: string[];
  let organizationId: string | null;

  beforeEach(() => {
    apiService = mock<ApiService>();
    cipherService = mock<CipherService>();
    policyService = mock<PolicyService>();
    views = { original: () => login(), copy: () => login() };
    revisions = [REVISION, REVISION];
    organizationId = null;

    apiService.send.mockImplementation(async (method, path, _body, userId) => {
      if (method === "POST" && path === "/ciphers" && userId === target) {
        return { Id: copyId, Type: CipherType.Login, RevisionDate: REVISION };
      }
      if (method === "GET" && path === `/ciphers/${originalId}` && userId === source) {
        return {
          Id: originalId,
          OrganizationId: organizationId,
          Type: CipherType.Login,
          RevisionDate: revisions.shift(),
        };
      }
      if (method === "GET" && path === `/ciphers/${copyId}` && userId === target) {
        return { Id: copyId, Type: CipherType.Login, RevisionDate: REVISION };
      }
      throw new Error(`Unexpected ${method} ${path} as ${String(userId)}`);
    });
    cipherService.decrypt.mockImplementation(async (cipher) =>
      cipher.id === originalId ? views.original() : views.copy(),
    );
    cipherService.encrypt.mockImplementation(async (_view, userId) => ({
      cipher: new Cipher(),
      encryptedFor: userId,
    }));
    cipherService.saveAttachmentRawWithServer.mockResolvedValue(new Cipher());
    cipherService.getDecryptedAttachmentBuffer.mockResolvedValue(new Uint8Array([1, 2, 3]));
    const cipherSdkService = mock<CipherSdkService>();
    cipherSdkService.getAttachmentDownloadUrl.mockResolvedValue("https://files.example.com/1");
    global.fetch = jest.fn().mockResolvedValue({ status: 200 });
    global.Request = jest.fn() as unknown as typeof Request;

    const restrictedItemTypesService = mock<RestrictedItemTypesService>();
    restrictedItemTypesService.restrictedFor$.mockReturnValue(of([]));
    restrictedItemTypesService.isCipherRestricted.mockReturnValue(false);

    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: apiService },
        { provide: CipherService, useValue: cipherService },
        { provide: CipherSdkService, useValue: cipherSdkService },
        { provide: PolicyService, useValue: policyService },
        { provide: RestrictedItemTypesService, useValue: restrictedItemTypesService },
        { provide: LogService, useValue: mock<LogService>() },
      ],
    });
    service = TestBed.inject(MultiwardenTransferService);
  });

  const expectNothingTrashed = () =>
    expect(cipherService.softDeleteWithServer).not.toHaveBeenCalled();

  it("copies the item for the other account without its place in the old vault", async () => {
    views.original = () =>
      login((view) => {
        view.id = originalId;
        view.folderId = "44444444-4444-4444-8444-444444444444";
      });

    expect(await service.transfer(originalId, source, target, false)).toBe(TransferResult.Copied);

    const [view, userId] = cipherService.encrypt.mock.calls[0];
    expect(userId).toBe(target);
    expect(view.id).toBeFalsy();
    expect(view.folderId).toBeUndefined();
    expect(view.key).toBeUndefined();
    expect(view.login.fido2Credentials).toHaveLength(1);
    expect(view.passwordHistory).toHaveLength(1);
    expectNothingTrashed();
  });

  it("trashes the original once the copy is complete", async () => {
    expect(await service.transfer(originalId, source, target, true)).toBe(TransferResult.Moved);

    expect(cipherService.softDeleteWithServer).toHaveBeenCalledWith(originalId, source);
    expect(cipherService.deleteWithServer).not.toHaveBeenCalled();
  });

  it.each<[string, (view: CipherView) => unknown]>([
    ["a passkey", (view) => (view.login.fido2Credentials = [])],
    ["the password history", (view) => (view.passwordHistory = [])],
    ["the password", (view) => (view.login.password = "other")],
  ])("removes the copy and keeps the original when %s did not arrive", async (_, change) => {
    views.copy = () => login((view) => void change(view));

    expect(await service.transfer(originalId, source, target, true)).toBe(TransferResult.Failed);

    expect(cipherService.deleteWithServer).toHaveBeenCalledWith(copyId, target);
    expectNothingTrashed();
  });

  it("copies attachments and compares their contents", async () => {
    views.original = () => login(withFile);
    views.copy = () => login(withFile);

    expect(await service.transfer(originalId, source, target, true)).toBe(TransferResult.Moved);

    expect(cipherService.saveAttachmentRawWithServer).toHaveBeenCalledWith(
      undefined,
      "scan.pdf",
      new Uint8Array([1, 2, 3]),
      target,
    );
  });

  it("keeps the original when an attachment arrived damaged", async () => {
    views.original = () => login(withFile);
    views.copy = () => login(withFile);
    cipherService.getDecryptedAttachmentBuffer.mockImplementation(
      async (cipherId) => new Uint8Array(cipherId === originalId ? [1, 2, 3] : [1, 2, 4]),
    );

    expect(await service.transfer(originalId, source, target, true)).toBe(TransferResult.Failed);
    expectNothingTrashed();
  });

  it("writes nothing when an attachment can't be downloaded", async () => {
    views.original = () => login(withFile);
    global.fetch = jest.fn().mockResolvedValue({ status: 404 });

    expect(await service.transfer(originalId, source, target, true)).toBe(TransferResult.Failed);

    expect(cipherService.encrypt).not.toHaveBeenCalled();
    expect(cipherService.deleteWithServer).not.toHaveBeenCalled();
    expectNothingTrashed();
  });

  it("says so when an incomplete copy could not be removed", async () => {
    views.copy = () => login((view) => (view.name = "Other"));
    cipherService.deleteWithServer.mockRejectedValue(new Error("offline"));

    expect(await service.transfer(originalId, source, target, true)).toBe(
      TransferResult.FailedWithLeftover,
    );
    expectNothingTrashed();
  });

  it("keeps an original that changed while it was being copied", async () => {
    revisions = [REVISION, "2026-02-02T00:00:00.000Z"];

    expect(await service.transfer(originalId, source, target, true)).toBe(
      TransferResult.OriginalKept,
    );
    expectNothingTrashed();
  });

  it("never moves an organization's item", async () => {
    organizationId = "33333333-3333-4333-8333-333333333333";

    expect(await service.transfer(originalId, source, target, true)).toBe(TransferResult.Failed);
    expect(cipherService.encrypt).not.toHaveBeenCalled();
    expectNothingTrashed();
  });

  it("leaves out accounts whose organization forbids personal items", async () => {
    policyService.policyAppliesToUser$.mockImplementation((_, userId) => of(userId === target));
    const accounts = [{ userId: source }, { userId: target }] as MultiwardenAccount[];

    const targets = await service.allowedTargets(login(), accounts);

    expect(targets.map(({ userId }) => userId)).toEqual([source]);
  });
});
