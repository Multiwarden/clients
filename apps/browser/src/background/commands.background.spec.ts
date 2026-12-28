import { mock, MockProxy } from "jest-mock-extended";
import { of, Subject } from "rxjs";

import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { ExtensionCommand, ExtensionCommandType } from "@bitwarden/common/autofill/constants";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import {
  IntraprocessMessageSender,
  Message,
  MessageListener,
} from "@bitwarden/common/platform/messaging";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherType } from "@bitwarden/common/vault/enums";
import { LockService, LockSource } from "@bitwarden/unlock";

import {
  LockedVaultPendingNotificationsData,
  RETRY_SENDER,
  RETRY_WHEN_UNLOCK_COMPLETED,
} from "../autofill/background/abstractions/notification.background";
import { AutofillOrchestrator } from "../autofill/orchestration";
import { createChromeTabMock } from "../autofill/spec/autofill-mocks";
import { crossContextBoundary, flushPromises } from "../autofill/spec/testing-utils";
import {
  DEFAULT_MULTIWARDEN_SETTINGS,
  getMultiwardenSettings,
} from "../multiwarden/multiwarden-settings";
import { BrowserApi } from "../platform/browser/browser-api";

import CommandsBackground from "./commands.background";
import MainBackground from "./main.background";

jest.mock("../multiwarden/multiwarden-settings", () => ({
  ...jest.requireActual("../multiwarden/multiwarden-settings"),
  getMultiwardenSettings: jest.fn(),
}));

describe("CommandsBackground", () => {
  const senderTab = createChromeTabMock({ id: 4, windowId: 2 });

  let main: MockProxy<MainBackground>;
  let autofillOrchestrator: MockProxy<AutofillOrchestrator>;
  let authService: MockProxy<AuthService>;
  let logService: MockProxy<LogService>;
  let accountService: MockProxy<AccountService>;
  let lockService: MockProxy<LockService>;
  // A real channel rather than a mock: what is under test is that the class reads the
  // channel's own messages, which no mocked listener would demonstrate.
  let intraprocessMessageSender: IntraprocessMessageSender;
  let externalMessages: Subject<Message<Record<string, unknown>>>;
  let commandsBackground: CommandsBackground;
  let getTabFromCurrentWindowIdSpy: jest.SpyInstance;

  const retainedRetry = ({
    command = ExtensionCommand.AutofillLogin,
    ...overrides
  }: Partial<LockedVaultPendingNotificationsData> & {
    command?: ExtensionCommandType;
  } = {}): LockedVaultPendingNotificationsData => ({
    commandToRetry: {
      message: { command },
      [RETRY_SENDER]: { tab: senderTab },
    },
    target: "commands.background",
    ...overrides,
  });

  beforeEach(() => {
    (chrome as any).commands = { onCommand: { addListener: jest.fn() } };

    logService = mock<LogService>();
    main = mock<MainBackground>();
    Object.defineProperty(main, "logService", { value: logService, configurable: true });
    autofillOrchestrator = mock<AutofillOrchestrator>();
    Object.defineProperty(main, "autofillOrchestrator", {
      value: autofillOrchestrator,
      configurable: true,
    });
    accountService = mock<AccountService>();
    lockService = mock<LockService>();
    authService = mock<AuthService>();
    authService.getAuthStatus.mockResolvedValue(AuthenticationStatus.Unlocked);
    intraprocessMessageSender = new IntraprocessMessageSender();
    externalMessages = new Subject<Message<Record<string, unknown>>>();

    commandsBackground = new CommandsBackground(
      main,
      mock<PlatformUtilsService>(),
      authService,
      () => of("generated-password"),
      accountService,
      lockService,
      intraprocessMessageSender,
      // Wired as `MainBackground` wires it, so ingest tagging is exercised rather than faked.
      new MessageListener(intraprocessMessageSender.messages$({ external$: externalMessages })),
    );
    commandsBackground.init();

    // The fallback a sender-less retry would reach. Spied so a test can assert it stays unused.
    getTabFromCurrentWindowIdSpy = jest
      .spyOn(BrowserApi, "getTabFromCurrentWindowId")
      .mockResolvedValue(createChromeTabMock({ id: 99, windowId: 9 }));
  });

  afterEach(() => {
    getTabFromCurrentWindowIdSpy.mockRestore();
    jest.clearAllMocks();
  });

  // Multiwarden
  describe("lock shortcut", () => {
    const lock = async (combinedMode: boolean) => {
      jest
        .mocked(getMultiwardenSettings)
        .mockResolvedValue({ ...DEFAULT_MULTIWARDEN_SETTINGS, combinedMode });
      accountService.activeAccount$ = of({ id: "user-1" as UserId } as Account);
      const [onCommand] = jest.mocked(chrome.commands.onCommand.addListener).mock.lastCall!;
      await (onCommand as (command: string) => Promise<void>)(ExtensionCommand.LockVault);
    };

    it("locks every account in combined mode", async () => {
      await lock(true);

      expect(lockService.lockAll).toHaveBeenCalledWith(LockSource.Manual);
      expect(lockService.lock).not.toHaveBeenCalled();
    });

    it("locks only the active account otherwise", async () => {
      await lock(false);

      expect(lockService.lock).toHaveBeenCalledWith("user-1", LockSource.Manual);
      expect(lockService.lockAll).not.toHaveBeenCalled();
    });
  });

  describe("unlockCompleted", () => {
    it("replays the retained command against the retained tab", async () => {
      intraprocessMessageSender.send(RETRY_WHEN_UNLOCK_COMPLETED, { data: retainedRetry() });
      await flushPromises();

      expect(autofillOrchestrator.autofillActiveTabFromCommand).toHaveBeenCalledWith(senderTab);
    });

    // The retained command selects the fill by *which* orchestrator method it reaches, not by an
    // argument, so each command is a separate arm of `triggerAutofillCommand` and needs its own case.
    it.each([
      [ExtensionCommand.AutofillCard, CipherType.Card],
      [ExtensionCommand.AutofillIdentity, CipherType.Identity],
    ])("replays a retained %s against the retained tab", async (command, cipherType) => {
      intraprocessMessageSender.send(RETRY_WHEN_UNLOCK_COMPLETED, {
        data: retainedRetry({ command }),
      });
      await flushPromises();

      expect(autofillOrchestrator.autofillActiveTabForCipherType).toHaveBeenCalledWith(
        senderTab,
        cipherType,
      );
      expect(autofillOrchestrator.autofillActiveTabFromCommand).not.toHaveBeenCalled();
    });

    it("does nothing when another target owns the retry", async () => {
      intraprocessMessageSender.send(RETRY_WHEN_UNLOCK_COMPLETED, {
        data: retainedRetry({ target: "contextmenus.background" }),
      });
      await flushPromises();

      expect(autofillOrchestrator.autofillActiveTabFromCommand).not.toHaveBeenCalled();
    });

    it("security: drops a retry whose sender did not survive leaving this context", async () => {
      // The target and command both make the trip, so the sender is the only thing missing.
      // Without it `processCommand` would fall back to the active tab, filling a tab the user
      // never asked about.
      const data = crossContextBoundary(retainedRetry());

      intraprocessMessageSender.send(RETRY_WHEN_UNLOCK_COMPLETED, { data });
      await flushPromises();

      expect(getTabFromCurrentWindowIdSpy).not.toHaveBeenCalled();
      expect(autofillOrchestrator.autofillActiveTabFromCommand).not.toHaveBeenCalled();
    });

    it("security: drops a retry whose sender names no tab", async () => {
      // The fallback is keyed on the tab, not the sender, so a sender without one reaches it.
      const data = retainedRetry();
      data.commandToRetry[RETRY_SENDER] = { frameId: 0 };

      intraprocessMessageSender.send(RETRY_WHEN_UNLOCK_COMPLETED, { data });
      await flushPromises();

      expect(getTabFromCurrentWindowIdSpy).not.toHaveBeenCalled();
      expect(autofillOrchestrator.autofillActiveTabFromCommand).not.toHaveBeenCalled();
    });

    it("security: ignores a retry that arrived from another context", async () => {
      // The application listener blends chrome runtime messages in and tags them at ingest. The
      // retry names the tab to fill, so only the background may author one.
      externalMessages.next({
        command: RETRY_WHEN_UNLOCK_COMPLETED.command,
        data: retainedRetry(),
      } as unknown as Message<Record<string, unknown>>);
      await flushPromises();

      expect(autofillOrchestrator.autofillActiveTabFromCommand).not.toHaveBeenCalled();
    });

    it("survives a malformed payload without logging an error or dropping the subscription", async () => {
      intraprocessMessageSender.send(RETRY_WHEN_UNLOCK_COMPLETED, {
        data: { target: "commands.background" } as LockedVaultPendingNotificationsData,
      });
      await flushPromises();

      expect(logService.error).not.toHaveBeenCalled();

      // The subscription must still be live for the next, well-formed retry.
      intraprocessMessageSender.send(RETRY_WHEN_UNLOCK_COMPLETED, { data: retainedRetry() });
      await flushPromises();

      expect(autofillOrchestrator.autofillActiveTabFromCommand).toHaveBeenCalledWith(senderTab);
    });
  });
});
