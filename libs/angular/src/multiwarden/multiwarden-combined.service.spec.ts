import { TestBed } from "@angular/core/testing";
import { mock } from "jest-mock-extended";
import { BehaviorSubject, firstValueFrom, of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { AccountOptionsMap } from "@bitwarden/common/multiwarden/account-options";
import { registerMultiAccountScope } from "@bitwarden/common/multiwarden/multi-account-scope";
import { UserId } from "@bitwarden/common/types/guid";

import { MultiwardenCombinedService } from "./multiwarden-combined.service";
import { MultiwardenPlatform } from "./multiwarden-platform";

const combinedMode$ = new BehaviorSubject(true);
const accountOptions$ = new BehaviorSubject<AccountOptionsMap>({});

const userA = "user-a" as UserId;
const userB = "user-b" as UserId;

describe("MultiwardenCombinedService", () => {
  let service: MultiwardenCombinedService;
  let activeAccount$: BehaviorSubject<{ id: UserId; email: string } | null>;
  let requestActivation: jest.Mock;

  beforeEach(() => {
    registerMultiAccountScope(undefined);
    combinedMode$.next(true);
    accountOptions$.next({});
    activeAccount$ = new BehaviorSubject<{ id: UserId; email: string } | null>({
      id: userA,
      email: "a@example.com",
    });
    const accountService = mock<AccountService>();
    accountService.accounts$ = of({
      [userA]: { email: "a@example.com", name: "A" },
      [userB]: { email: "b@example.com", name: "B" },
    }) as unknown as AccountService["accounts$"];
    accountService.activeAccount$ =
      activeAccount$.asObservable() as unknown as AccountService["activeAccount$"];
    const authService = mock<AuthService>();
    authService.authStatuses$ = of({
      [userA]: AuthenticationStatus.Unlocked,
      [userB]: AuthenticationStatus.Unlocked,
    }) as unknown as AuthService["authStatuses$"];
    const avatarService = mock<AvatarService>();
    avatarService.getUserAvatarColor$.mockReturnValue(of(null));
    requestActivation = jest.fn((userId: UserId) =>
      activeAccount$.next({ id: userId, email: `${userId}@example.com` }),
    );
    const platform: MultiwardenPlatform = {
      combinedMode$,
      accountOptions$,
      setCombinedMode: async (on: boolean) => combinedMode$.next(on),
      requestActivation,
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: AccountService, useValue: accountService },
        { provide: AuthService, useValue: authService },
        { provide: AvatarService, useValue: avatarService },
        { provide: MultiwardenPlatform, useValue: platform },
      ],
    });
    service = TestBed.inject(MultiwardenCombinedService);
  });

  it("merges every unlocked account's items and keeps one copy of shared items", async () => {
    const items = await firstValueFrom(
      service.mergeForUsers((userId) =>
        of(userId === userA ? [{ id: "a1" }, { id: "shared" }] : [{ id: "b1" }, { id: "shared" }]),
      ),
    );

    expect(items.map((i) => i.id)).toEqual(["a1", "shared", "b1"]);
    expect(service.scope?.ownerOf("b1")).toBe(userB);
    expect(service.scope?.ownerOf("shared")).toBe(userA);
  });

  it("only uses the active account when combined mode is off", async () => {
    combinedMode$.next(false);

    const items = await firstValueFrom(
      service.mergeForUsers((userId) => of([{ id: `${userId}-item` }])),
    );

    expect(items.map((i) => i.id)).toEqual(["user-a-item"]);
  });

  it("activates the owning account before acting on an item", async () => {
    await firstValueFrom(service.mergeForUsers((userId) => of([{ id: `${userId}-item` }])));

    await service.prepareFor("user-b-item");

    expect(requestActivation).toHaveBeenCalledWith(userB);
    expect(activeAccount$.value?.id).toBe(userB);
  });

  it("gives a shared item to an account that is still unlocked", async () => {
    service.scope!.remember("shared", "locked-user" as UserId);

    await firstValueFrom(service.mergeForUsers(() => of([{ id: "shared" }])));

    expect(service.scope?.ownerOf("shared")).toBe(userA);
  });

  it("activates the account an autofill window names, also when combined mode is off", async () => {
    combinedMode$.next(false);

    await service.prepareForOwner("b1", userB);

    expect(activeAccount$.value?.id).toBe(userB);
  });

  it("doesn't activate a locked account an autofill window names", async () => {
    await service.prepareForOwner("c1", "locked-user" as UserId);

    expect(requestActivation).not.toHaveBeenCalled();
  });

  it("does not switch accounts for an item of the active account", async () => {
    await firstValueFrom(service.mergeForUsers((userId) => of([{ id: `${userId}-item` }])));

    await service.prepareFor("user-a-item");

    expect(requestActivation).not.toHaveBeenCalled();
  });

  it("shows an account by the user's own name for it, and by its email address without one", async () => {
    accountOptions$.next({ [userB]: { name: "Work", autofill: false } });

    const accounts = await firstValueFrom(service.accounts$);

    expect(
      accounts.map(({ label, email, name, autofill }) => [label, email, name, autofill]),
    ).toEqual([
      ["a@example.com", "a@example.com", "A", true],
      ["Work", "b@example.com", "Work", false],
    ]);
  });

  it("names folders after the account's own name", async () => {
    accountOptions$.next({ [userB]: { name: "Work" } });

    const folders = await firstValueFrom(
      service.folders$(userA, (userId) => of([{ id: `f-${userId}`, name: "Bank" }])),
    );

    expect(folders.map((folder) => folder.name)).toEqual(["a · Bank", "Work · Bank"]);
  });

  describe("folders$", () => {
    const load = (userId: UserId) =>
      of(
        userId === userA
          ? [
              { id: "fa", name: "Work" },
              { id: null, name: "No folder" },
            ]
          : [
              { id: "fb", name: "Work" },
              { id: null, name: "No folder" },
            ],
      );

    it("names every unlocked account's folders after their account, with one no-folder entry", async () => {
      const folders = await firstValueFrom(service.folders$(userA, load));

      expect(folders.map((f) => [f.id, f.name])).toEqual([
        ["fa", "a · Work"],
        ["fb", "b · Work"],
        [null, "No folder"],
      ]);
      expect(service.scope?.ownerOf("fb")).toBe(userB);
    });

    it("returns the active account's folders unchanged when combined mode is off", async () => {
      combinedMode$.next(false);

      const folders = await firstValueFrom(service.folders$(userA, load));

      expect(folders.map((f) => [f.id, f.name])).toEqual([
        ["fa", "Work"],
        [null, "No folder"],
      ]);
    });

    it("activates a folder's account before acting on it", async () => {
      await firstValueFrom(service.folders$(userA, load));

      await service.prepareFor("fb");

      expect(activeAccount$.value?.id).toBe(userB);
    });
  });

  describe("forEachOwner", () => {
    it("acts on each account's ids with that account active", async () => {
      await firstValueFrom(service.mergeForUsers((userId) => of([{ id: `${userId}-1` }])));
      const calls: [UserId | undefined, string[]][] = [];

      const ok = await service.forEachOwner(["user-a-1", "user-b-1", "unknown"], async (ids) => {
        calls.push([activeAccount$.value?.id, ids]);
        return true;
      });

      expect(ok).toBe(true);
      expect(calls).toEqual([
        [userA, ["unknown"]],
        [userA, ["user-a-1"]],
        [userB, ["user-b-1"]],
      ]);
    });

    it("reports a failure in any account", async () => {
      await firstValueFrom(service.mergeForUsers((userId) => of([{ id: `${userId}-1` }])));

      const ok = await service.forEachOwner(["user-a-1", "user-b-1"], async (ids) =>
        ids.includes("user-a-1"),
      );

      expect(ok).toBe(false);
    });

    it("makes one call with every id when combined mode is off", async () => {
      combinedMode$.next(false);
      const act = jest.fn(async () => true);

      await service.forEachOwner(["x", "y"], act);

      expect(act).toHaveBeenCalledTimes(1);
      expect(act).toHaveBeenCalledWith(["x", "y"]);
    });
  });

  describe("what the vault shows", () => {
    const items = (userId: UserId) => of([{ id: `${userId}-1` }]);
    const isA = (userId: UserId) => of(userId === userA);

    it("covers every unlocked account in combined mode", async () => {
      expect(await firstValueFrom(service.shown$(userA, items))).toHaveLength(2);
      expect(await firstValueFrom(service.everyAccount$(userA, isA))).toBe(false);
      expect(await firstValueFrom(service.everyAccount$(userA, () => of(true)))).toBe(true);
      expect(await service.ownersOf(["user-a-1", "user-b-1", "unknown"])).toEqual([
        userA,
        userB,
        undefined,
      ]);
    });

    it("covers the active account otherwise", async () => {
      await firstValueFrom(service.shown$(userA, items));
      combinedMode$.next(false);

      expect(await firstValueFrom(service.shown$(userA, items))).toEqual([{ id: "user-a-1" }]);
      expect(await firstValueFrom(service.everyAccount$(userA, isA))).toBe(true);
      expect(await service.ownersOf(["user-a-1", "user-b-1"])).toEqual([undefined]);
    });
  });
});
