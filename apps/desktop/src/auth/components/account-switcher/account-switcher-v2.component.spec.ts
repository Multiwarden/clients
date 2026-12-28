import { ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { Router } from "@angular/router";
import { mock, MockProxy } from "jest-mock-extended";
import { BehaviorSubject, of, Subject } from "rxjs";

import {
  MultiwardenAccount,
  MultiwardenCombinedService,
  MultiwardenPlatform,
} from "@bitwarden/angular/multiwarden";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import {
  AccountSwitcherEntries,
  AccountSwitcherEntry,
  AccountSwitcherService,
} from "@bitwarden/common/auth/account-switcher";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { AccountOptionsMap } from "@bitwarden/common/multiwarden/account-options";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import { MessageListener } from "@bitwarden/common/platform/messaging";
import { UserId } from "@bitwarden/common/types/guid";

import { DesktopBiometricsService } from "../../../key-management/biometrics/desktop.biometrics.service";

import { AccountSwitcherV2Component } from "./account-switcher-v2.component";

describe("AccountSwitcherV2Component", () => {
  let fixture: ComponentFixture<AccountSwitcherV2Component>;
  let entries$: BehaviorSubject<AccountSwitcherEntries>;
  let accountOptions$: BehaviorSubject<AccountOptionsMap>;
  let combinedAccounts$: BehaviorSubject<MultiwardenAccount[]>;
  let combinedEnabled$: BehaviorSubject<boolean>;
  let setCombined: jest.Mock;
  let messagingService: MockProxy<MessagingService>;
  let accountService: MockProxy<AccountService>;
  let biometricsService: MockProxy<DesktopBiometricsService>;
  let router: MockProxy<Router>;
  let finishSwitchAccount$: Subject<unknown>;

  const entry = (
    id: string,
    status: AuthenticationStatus = AuthenticationStatus.Locked,
  ): AccountSwitcherEntry => ({
    id: id as UserId,
    name: `name-${id}`,
    email: `${id}@example.com`,
    status,
    avatarColor: null,
    serverHostname: `server-${id}`,
  });

  const render = (entries: AccountSwitcherEntries) => {
    entries$.next(entries);
    fixture.detectChanges();
  };

  const trigger = () => fixture.debugElement.query(By.css("[aria-haspopup='menu']"));

  /** The menu's items, which only exist once the trigger is open. */
  const openMenu = (): HTMLElement[] => {
    trigger().nativeElement.click();
    fixture.detectChanges();
    return Array.from(document.querySelectorAll<HTMLElement>("[bitMenuItem], button[bitmenuitem]"));
  };

  const menuText = () =>
    Array.from(document.querySelectorAll(".cdk-overlay-container"))
      .map((element) => element.textContent)
      .join(" ");

  beforeEach(async () => {
    entries$ = new BehaviorSubject<AccountSwitcherEntries>({
      active: null,
      inactive: [],
      canAddAccount: true,
    });
    accountOptions$ = new BehaviorSubject<AccountOptionsMap>({});
    combinedAccounts$ = new BehaviorSubject<MultiwardenAccount[]>([]);
    combinedEnabled$ = new BehaviorSubject(false);
    setCombined = jest.fn();
    messagingService = mock<MessagingService>();
    accountService = mock<AccountService>();
    biometricsService = mock<DesktopBiometricsService>();
    router = mock<Router>();
    finishSwitchAccount$ = new Subject();

    const messageListener = mock<MessageListener>();
    messageListener.messages$.mockReturnValue(finishSwitchAccount$ as any);

    await TestBed.configureTestingModule({
      imports: [AccountSwitcherV2Component],
      providers: [
        { provide: AccountSwitcherService, useValue: { entries$ } },
        { provide: MessagingService, useValue: messagingService },
        {
          provide: MultiwardenPlatform,
          useValue: { combinedMode$: of(false), accountOptions$, setCombinedMode: jest.fn() },
        },
        {
          provide: MultiwardenCombinedService,
          useValue: { accounts$: combinedAccounts$, enabled$: combinedEnabled$, setCombined },
        },
        { provide: MessageListener, useValue: messageListener },
        { provide: Router, useValue: router },
        { provide: AccountService, useValue: accountService },
        { provide: DesktopBiometricsService, useValue: biometricsService },
        {
          provide: I18nService,
          useValue: { t: (key: string) => key, translate: (key: string) => key },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AccountSwitcherV2Component);
    fixture.detectChanges();
  });

  it("shows the user's own names, with the email address below", () => {
    accountOptions$.next({ ["a" as UserId]: { name: "Home" }, ["b" as UserId]: { name: "Work" } });
    fixture.componentRef.setInput("expanded", true);
    render({ active: entry("a"), inactive: [entry("b"), entry("c")], canAddAccount: true });

    expect(fixture.nativeElement.textContent).toContain("Home");
    expect(fixture.nativeElement.textContent).not.toContain("name-a");
    openMenu();
    expect(menuText()).toContain("Work");
    expect(menuText()).toContain("b@example.com");
    expect(menuText()).toContain("c@example.com");
  });

  describe("combined mode", () => {
    const account = (id: string, unlocked = true): MultiwardenAccount => ({
      userId: id as UserId,
      email: `${id}@example.com`,
      name: `name-${id}`,
      label: `${id}@example.com`,
      autofill: true,
      avatarColor: null,
      unlocked,
      active: id === "b",
    });
    const unlocked = (id: string) => entry(id, AuthenticationStatus.Unlocked);
    const entries = {
      active: unlocked("b"),
      inactive: [entry("c"), unlocked("a")],
      canAddAccount: true,
    };

    beforeEach(() => {
      combinedAccounts$.next([account("a"), account("b"), account("c", false)]);
      combinedEnabled$.next(true);
      fixture.componentRef.setInput("expanded", true);
    });

    it("lists every account in a fixed order with its lock state", () => {
      render(entries);

      const items = openMenu().map((item) => item.textContent);

      expect(items).toHaveLength(5);
      expect(document.querySelectorAll("app-multiwarden-selected-icon")).toHaveLength(1);
      expect(items[1]).toContain("a@example.com");
      expect(items[1]).toContain("unlocked");
      expect(items[2]).toContain("b@example.com");
      expect(items[2]).toContain("unlocked");
      expect(items[3]).toContain("c@example.com");
      expect(items[3]).not.toContain("unlocked");
    });

    it("shows Combined on the trigger instead of the active account", () => {
      render(entries);

      expect(fixture.nativeElement.textContent).toContain("multiwardenCombined");
      expect(fixture.nativeElement.textContent).not.toContain("b@example.com");
      expect(trigger().queryAll(By.css("bit-avatar"))).toHaveLength(2);
    });

    it("leaves combined mode when the account used last is picked", async () => {
      render(entries);

      openMenu()[2].click();
      await fixture.whenStable();

      expect(setCombined).toHaveBeenCalledWith(false);
      expect(messagingService.send).toHaveBeenCalledWith("switchAccount", { userId: "b" });
    });

    it("shows the active account again with only one unlocked account", () => {
      combinedAccounts$.next([account("a", false), account("b"), account("c", false)]);
      render({ ...entries, inactive: [entry("c"), entry("a")] });

      expect(fixture.nativeElement.textContent).toContain("name-b");
      expect(openMenu()).toHaveLength(4);
    });
  });

  it("renders nothing when there are no accounts", () => {
    expect(trigger()).toBeNull();
  });

  it("shows the active account's avatar on the trigger", () => {
    render({ active: entry("a"), inactive: [], canAddAccount: true });

    const avatar = trigger().query(By.css("bit-avatar"));
    expect(avatar.nativeElement.getAttribute("aria-label")).toBe("name-a");
  });

  it("shows the active account's name and email when expanded", () => {
    fixture.componentRef.setInput("expanded", true);
    render({ active: entry("a"), inactive: [], canAddAccount: true });

    expect(fixture.nativeElement.textContent).toContain("name-a");
    expect(fixture.nativeElement.textContent).toContain("a@example.com");
  });

  it("shows a trigger without an avatar when only inactive accounts exist", () => {
    render({ active: null, inactive: [entry("b")], canAddAccount: true });

    expect(trigger()).not.toBeNull();
    expect(trigger().query(By.css("bit-avatar"))).toBeNull();
  });

  it("lists every account in the same order, and marks only the current one", () => {
    const listed = (["a", "b", "c"] as UserId[]).map(
      (userId) => ({ userId }) as MultiwardenAccount,
    );
    combinedAccounts$.next(listed);
    render({
      active: entry("b", AuthenticationStatus.Unlocked),
      inactive: [entry("c", AuthenticationStatus.Unlocked), entry("a")],
      canAddAccount: true,
    });

    const items = openMenu().slice(0, 3);

    expect(items.map((item) => item.querySelector("[title]")?.textContent)).toEqual([
      "a@example.com",
      "b@example.com",
      "c@example.com",
    ]);
    expect(
      items.map((item) => item.querySelector("app-multiwarden-selected-icon") != null),
    ).toEqual([false, true, false]);
    expect(items[0].textContent).toContain("server-a");
    expect(items[0].textContent).toContain("locked");
    expect(items[0].textContent).not.toContain("unlocked");
    expect(items[1].textContent).toContain("unlocked");
  });

  it("does nothing when the current account is picked", async () => {
    render({ active: entry("a"), inactive: [entry("b")], canAddAccount: true });

    openMenu()[0].click();
    await fixture.whenStable();

    expect(messagingService.send).not.toHaveBeenCalled();
  });

  it("offers Add account when another account can be added", () => {
    render({ active: entry("a"), inactive: [entry("b")], canAddAccount: true });

    const items = openMenu();

    expect(items.at(-1)?.textContent).toContain("addAccount");
    expect(menuText()).not.toContain("accountSwitcherLimitReached");
  });

  it("shows a divider above Add account", () => {
    render({ active: entry("a"), inactive: [entry("b")], canAddAccount: true });

    openMenu();

    expect(document.querySelector("bit-menu-divider")).not.toBeNull();
  });

  it("shows the limit message in place of Add account at the account limit", () => {
    render({ active: entry("a"), inactive: [entry("b")], canAddAccount: false });

    const items = openMenu();

    expect(items.some((item) => item.textContent?.includes("addAccount"))).toBe(false);
    expect(menuText()).toContain("accountSwitcherLimitReached");
  });

  it("switches to an account when its menu item is clicked", async () => {
    render({ active: entry("a"), inactive: [entry("b")], canAddAccount: true });

    openMenu()[1].click();
    await fixture.whenStable();

    expect(biometricsService.setShouldAutopromptNow).toHaveBeenCalledWith(true);
    expect(messagingService.send).toHaveBeenCalledWith("switchAccount", { userId: "b" });
  });

  it("clears the active account and opens login when Add account is clicked", async () => {
    render({ active: entry("a"), inactive: [], canAddAccount: true });

    const items = openMenu();
    items.at(-1)!.click();
    await fixture.whenStable();

    expect(accountService.switchAccount).toHaveBeenCalledWith(null);
    expect(router.navigate).toHaveBeenCalledWith(["/login"]);
  });
});
