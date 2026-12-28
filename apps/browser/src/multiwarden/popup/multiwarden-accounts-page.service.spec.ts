import { TestBed } from "@angular/core/testing";
import { BehaviorSubject, firstValueFrom, of } from "rxjs";

import { MultiwardenAccount, MultiwardenCombinedService } from "@bitwarden/angular/multiwarden";
import { UserId } from "@bitwarden/common/types/guid";
import { DialogService } from "@bitwarden/components";

import { AccountSwitcherService } from "../../auth/popup/account-switching/services/account-switcher.service";

import { MultiwardenAccountsPageService } from "./multiwarden-accounts-page.service";

const userA = "user-a" as UserId;
const userB = "user-b" as UserId;
const userC = "user-c" as UserId;

function account(userId: UserId, unlocked: boolean, active = false): MultiwardenAccount {
  return {
    userId,
    email: `${userId}@example.com`,
    name: userId,
    label: `${userId}@example.com`,
    autofill: true,
    avatarColor: null,
    unlocked,
    active,
  };
}

describe("MultiwardenAccountsPageService", () => {
  let service: MultiwardenAccountsPageService;
  let enabled$: BehaviorSubject<boolean>;
  let accounts$: BehaviorSubject<MultiwardenAccount[]>;
  let activate: jest.Mock;
  let open: jest.Mock;

  beforeEach(() => {
    enabled$ = new BehaviorSubject(true);
    accounts$ = new BehaviorSubject([
      account(userA, true),
      account(userB, true, true),
      account(userC, false),
    ]);
    activate = jest.fn();
    open = jest.fn(() => ({ closed: of(userA) }));
    TestBed.configureTestingModule({
      providers: [
        { provide: MultiwardenCombinedService, useValue: { enabled$, accounts$, activate } },
        { provide: DialogService, useValue: { open } },
        {
          provide: AccountSwitcherService,
          useValue: {
            // Bitwarden puts the active account first.
            availableAccounts$: of([
              { id: userB, name: "B", isActive: true },
              { id: userA, name: "A", isActive: false },
              { id: userC, name: "C", isActive: false },
              { id: "addAccount", name: "addAccount", isActive: false },
            ]),
          },
        },
      ],
    });
    service = TestBed.inject(MultiwardenAccountsPageService);
  });

  it("shows no active account and keeps a fixed order in combined mode", async () => {
    const shown = await firstValueFrom(service.accounts$);
    expect(shown.map((a) => a.id)).toEqual([userA, userB, userC, "addAccount"]);
    expect(shown.some((a) => a.isActive)).toBe(false);
  });

  it("shows an account's own name, with the email address below it", async () => {
    accounts$.next([account(userA, true), { ...account(userB, true, true), label: "Work" }]);
    const shown = await firstValueFrom(service.accounts$);
    expect(shown.find((a) => a.id === userB)).toMatchObject({
      email: "Work",
      server: `${userB}@example.com`,
    });
  });

  it("keeps the same order outside combined mode, with the active account marked in its place", async () => {
    enabled$.next(false);
    const shown = await firstValueFrom(service.accounts$);
    expect(shown.map((a) => a.id)).toEqual([userA, userB, userC, "addAccount"]);
    expect(shown.map((a) => a.isActive)).toEqual([false, true, false, false]);
  });

  it("is off when only one account is still signed in", async () => {
    accounts$.next([account(userB, true, true)]);
    expect(await firstValueFrom(service.combinedOn$)).toBe(false);
  });

  it("asks which account to log out of in combined mode", async () => {
    expect((await service.chooseLogOutAccount(userB))?.userId).toBe(userA);
    expect(open.mock.calls[0][1].data).toEqual({ accounts: accounts$.value, purpose: "logOut" });
  });

  it("logs out of nothing when the choice is cancelled", async () => {
    open.mockReturnValue({ closed: of(undefined) });
    expect(await service.chooseLogOutAccount(userB)).toBeUndefined();
  });

  it("uses the current account without asking outside combined mode", async () => {
    enabled$.next(false);
    expect((await service.chooseLogOutAccount(userB))?.userId).toBe(userB);
    expect(open).not.toHaveBeenCalled();
  });

  it("activates another unlocked account before logging out of the active one", async () => {
    await service.prepareLogOut(userB);
    expect(activate).toHaveBeenCalledWith(userA);
  });

  it("keeps the active account when logging out of another one", async () => {
    await service.prepareLogOut(userA);
    expect(activate).not.toHaveBeenCalled();
  });
});
