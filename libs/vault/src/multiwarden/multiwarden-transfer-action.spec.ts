import { TestBed } from "@angular/core/testing";
import { BehaviorSubject, of } from "rxjs";

import {
  MultiwardenAccount,
  MultiwardenCombinedService,
  MultiwardenTransferService,
} from "@bitwarden/angular/multiwarden";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CipherAuthorizationService } from "@bitwarden/common/vault/services/cipher-authorization.service";
import { DialogService, ToastService } from "@bitwarden/components";

import { PasswordRepromptService } from "../services/password-reprompt.service";

import { MultiwardenTransferAction } from "./multiwarden-transfer-action";

describe("MultiwardenTransferAction", () => {
  const account = (id: string, changes: Partial<MultiwardenAccount> = {}) =>
    ({ userId: id as UserId, unlocked: true, active: false, ...changes }) as MultiwardenAccount;
  const mine = account("mine", { active: true });
  const work = account("work");
  const locked = account("locked", { unlocked: false });

  let accounts$: BehaviorSubject<MultiwardenAccount[]>;
  let combined: { accounts$: typeof accounts$; prepareFor: jest.Mock };
  let transferService: { allowedTargets: jest.Mock };
  let reprompt: { passwordRepromptCheck: jest.Mock };
  let authorization: { canCloneCipher$: jest.Mock };
  let dialogService: { open: jest.Mock };
  let toastService: { showToast: jest.Mock };
  let action: MultiwardenTransferAction;
  let cipher: CipherView;

  beforeEach(() => {
    accounts$ = new BehaviorSubject([mine, work, locked]);
    combined = { accounts$, prepareFor: jest.fn() };
    transferService = { allowedTargets: jest.fn(async (_cipher, targets) => targets) };
    reprompt = { passwordRepromptCheck: jest.fn().mockResolvedValue(true) };
    authorization = { canCloneCipher$: jest.fn(() => of(true)) };
    dialogService = { open: jest.fn() };
    toastService = { showToast: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: MultiwardenCombinedService, useValue: combined },
        { provide: MultiwardenTransferService, useValue: transferService },
        { provide: CipherAuthorizationService, useValue: authorization },
        { provide: PasswordRepromptService, useValue: reprompt },
        { provide: DialogService, useValue: dialogService },
        { provide: ToastService, useValue: toastService },
        { provide: I18nService, useValue: { t: (key: string) => key } },
      ],
    });
    action = TestBed.inject(MultiwardenTransferAction);
    cipher = new CipherView();
    cipher.id = "cipher";
    cipher.name = "Example";
  });

  it("is offered only while another account is unlocked", () => {
    expect(action.rowAction.show?.(cipher)).toBe(true);
    accounts$.next([mine, locked]);
    expect(action.rowAction.show?.(cipher)).toBe(false);
  });

  it("is not offered for items in the trash", () => {
    cipher.deletedDate = new Date();
    expect(action.rowAction.show?.(cipher)).toBe(false);
  });

  it("offers the other unlocked accounts, from the item's own account", async () => {
    await action.rowAction.run(cipher);

    expect(combined.prepareFor).toHaveBeenCalledWith("cipher");
    expect(dialogService.open.mock.calls[0][1].data).toEqual({
      cipherId: "cipher",
      name: "Example",
      source: "mine",
      targets: [work],
      canMove: true,
    });
  });

  it("only copies an organization's item", async () => {
    cipher.organizationId = "organization";
    await action.rowAction.run(cipher);
    expect(dialogService.open.mock.calls[0][1].data.canMove).toBe(false);
  });

  it("stops when the master password is not confirmed", async () => {
    reprompt.passwordRepromptCheck.mockResolvedValue(false);
    await action.rowAction.run(cipher);
    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it.each([
    ["the item may not be cloned", () => authorization.canCloneCipher$.mockReturnValue(of(false))],
    ["no account may take it", () => transferService.allowedTargets.mockResolvedValue([])],
  ])("says so when %s", async (_reason, arrange) => {
    arrange();
    await action.rowAction.run(cipher);
    expect(dialogService.open).not.toHaveBeenCalled();
    expect(toastService.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: "multiwardenTransferNotAllowed" }),
    );
  });
});
