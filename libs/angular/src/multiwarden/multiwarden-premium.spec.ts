import { TestBed } from "@angular/core/testing";
import { ActivatedRouteSnapshot, convertToParamMap, RouterStateSnapshot } from "@angular/router";
import { mock } from "jest-mock-extended";
import { BehaviorSubject, firstValueFrom, map, of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { registerMultiAccountScope } from "@bitwarden/common/multiwarden/multi-account-scope";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { DialogService } from "@bitwarden/components";

import { MultiwardenArchiveService } from "./multiwarden-archive.service";
import { MultiwardenCombinedService } from "./multiwarden-combined.service";
import { multiwardenNewItemTargetGuard } from "./multiwarden-guards";
import { MultiwardenPlatform } from "./multiwarden-platform";

const userA = "user-a" as UserId;
const userB = "user-b" as UserId;

describe("Multiwarden: one account with Premium and one without", () => {
  const combinedMode$ = new BehaviorSubject(true);
  /** The accounts with Premium. */
  const premium$ = new BehaviorSubject<UserId[]>([]);
  const hasPremium$ = (userId: UserId) => premium$.pipe(map((ids) => ids.includes(userId)));
  const dialogService = mock<DialogService>();
  let activeAccount$: BehaviorSubject<{ id: UserId; email: string }>;

  beforeEach(() => {
    registerMultiAccountScope(undefined);
    combinedMode$.next(true);
    premium$.next([userB]);
    activeAccount$ = new BehaviorSubject({ id: userA, email: "a@example.com" });
    dialogService.open.mockReset();
    dialogService.open.mockReturnValue({ closed: of(userB) } as never);

    const accountService = mock<AccountService>();
    accountService.accounts$ = of({
      [userA]: { email: "a@example.com", name: "A" },
      [userB]: { email: "b@example.com", name: "B" },
    }) as unknown as AccountService["accounts$"];
    accountService.activeAccount$ = activeAccount$ as unknown as AccountService["activeAccount$"];
    const authService = mock<AuthService>();
    authService.authStatuses$ = of({
      [userA]: AuthenticationStatus.Unlocked,
      [userB]: AuthenticationStatus.Unlocked,
    }) as unknown as AuthService["authStatuses$"];
    const avatarService = mock<AvatarService>();
    avatarService.getUserAvatarColor$.mockReturnValue(of(null));
    // Only A has an archived item.
    const archived$ = (userId: UserId) =>
      of((userId === userA ? [{ id: "archived-a" }] : []) as CipherViewLike[]);
    const archiveService = mock<CipherArchiveService>();
    archiveService.userCanArchive$.mockImplementation(hasPremium$);
    archiveService.archivedCiphers$.mockImplementation(archived$);
    archiveService.showSubscriptionEndedMessaging$.mockImplementation((userId) =>
      hasPremium$(userId).pipe(map((hasPremium) => userId === userA && !hasPremium)),
    );

    TestBed.configureTestingModule({
      providers: [
        { provide: AccountService, useValue: accountService },
        { provide: AuthService, useValue: authService },
        { provide: AvatarService, useValue: avatarService },
        { provide: CipherArchiveService, useValue: archiveService },
        { provide: DialogService, useValue: dialogService },
        {
          provide: BillingAccountProfileStateService,
          useValue: { hasPremiumFromAnySource$: hasPremium$ },
        },
        {
          provide: MultiwardenPlatform,
          useValue: {
            combinedMode$,
            setCombinedMode: jest.fn(),
            requestActivation: (id: UserId) => activeAccount$.next({ id, email: "" }),
          },
        },
      ],
    });
  });

  afterEach(() => registerMultiAccountScope(undefined));

  describe("the archive", () => {
    it("is open to every account shown when any of them has Premium", async () => {
      const archive = TestBed.inject(MultiwardenArchiveService);

      expect(await firstValueFrom(archive.canArchive$)).toBe(true);
      expect(await firstValueFrom(archive.subscriptionEnded$)).toBe(false);

      premium$.next([]);
      expect(await firstValueFrom(archive.canArchive$)).toBe(false);
      expect(await firstValueFrom(archive.subscriptionEnded$)).toBe(true);
    });

    it("is the active account's alone outside combined mode", async () => {
      combinedMode$.next(false);
      const archive = TestBed.inject(MultiwardenArchiveService);

      expect(await firstValueFrom(archive.canArchive$)).toBe(false);
      expect(await firstValueFrom(archive.subscriptionEnded$)).toBe(true);

      activeAccount$.next({ id: userB, email: "" });
      expect(await firstValueFrom(archive.canArchive$)).toBe(true);
      expect(await firstValueFrom(archive.hasItems$)).toBe(false);
    });

    it("only leads to an upgrade without Premium and without archived items", async () => {
      combinedMode$.next(false);
      const archive = TestBed.inject(MultiwardenArchiveService);
      const needsUpgrade = () => firstValueFrom(archive.needsUpgrade$);

      // A has no Premium, but still has an archived item.
      expect(await needsUpgrade()).toBe(false);

      activeAccount$.next({ id: userB, email: "" });
      expect(await needsUpgrade()).toBe(false);
      premium$.next([]);
      expect(await needsUpgrade()).toBe(true);

      combinedMode$.next(true);
      expect(await needsUpgrade()).toBe(false);
    });

    it("holds the items of accounts that aren't active", async () => {
      activeAccount$.next({ id: userB, email: "" });
      const archive = TestBed.inject(MultiwardenArchiveService);

      expect((await firstValueFrom(archive.items$)).map((c) => c.id)).toEqual(["archived-a"]);
      expect(await firstValueFrom(archive.hasItems$)).toBe(true);
    });
  });

  it("checks each item's own account", async () => {
    const combined = TestBed.inject(MultiwardenCombinedService);
    combined.scope?.remember("a", userA);
    combined.scope?.remember("b", userB);

    const canArchive = await firstValueFrom(combined.everyOwner$(hasPremium$));

    expect(canArchive(["b"])).toBe(true);
    expect(canArchive(["a"])).toBe(false);
    expect(canArchive(["a", "b"])).toBe(false);
    // The active account (A) has no Premium.
    expect(canArchive(["unknown"])).toBe(false);
  });

  describe("a new Send", () => {
    const open = (type: SendType) =>
      TestBed.runInInjectionContext(() =>
        multiwardenNewItemTargetGuard(
          {
            routeConfig: { path: "add-send" },
            queryParamMap: convertToParamMap({ type: String(type) }),
          } as unknown as ActivatedRouteSnapshot,
          {} as RouterStateSnapshot,
        ),
      );
    const offered = () =>
      (
        dialogService.open.mock.calls[0][1] as { data: { accounts: { userId: UserId }[] } }
      ).data.accounts.map((a) => a.userId);

    it("with a file only goes into an account with Premium", async () => {
      expect(await open(SendType.File)).toBe(true);

      expect(offered()).toEqual([userB]);
      expect(activeAccount$.value.id).toBe(userB);
    });

    it("with text goes into any account", async () => {
      await open(SendType.Text);

      expect(offered()).toEqual([userA, userB]);
    });
  });
});
